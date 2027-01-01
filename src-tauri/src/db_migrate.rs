//! Einmalige Schema-Umstellungen, die SQLite nur per Tabellen-Umbau kann.
//!
//! Läuft auf einer *eigenen* Verbindung, bevor das Frontend die Datenbank über
//! tauri-plugin-sql öffnet. Das Plugin arbeitet mit einem Connection-Pool, über
//! den sich `BEGIN`/`COMMIT` nicht zuverlässig auf dieselbe Verbindung legen
//! lassen — hier ist der ganze Umbau dagegen eine echte, atomare Transaktion.
//!
//! Sicherheitsnetz, in dieser Reihenfolge:
//! 1. Backup per `VACUUM INTO` (konsistenter Snapshot inkl. WAL), danach
//!    geprüft (`integrity_check`, Zeilenzahl). Ohne gültiges Backup kein Umbau.
//! 2. `integrity_check` auf dem Original. Ist die Datei beschädigt, kein Umbau.
//! 3. Umbau in einer Transaktion mit Zeilenzahl-Kontrolle; jeder Fehler → ROLLBACK,
//!    die Datei bleibt exakt wie vorher. Bricht der Prozess mittendrin ab, rollt
//!    SQLite beim nächsten Öffnen über das Journal zurück.
//!
//! Ein Fehlschlag ist für den Aufrufer nicht fatal (siehe `src/lib/db.ts`).

use serde::Serialize;
use sqlx::sqlite::SqliteConnectOptions;
use sqlx::{Connection, Row, SqliteConnection};
use std::path::{Path, PathBuf};
use std::time::Duration;

/// Marker, an dem eine bereits umgestellte Tabelle erkannt wird.
const MARKER: &str = "not_attempted";

/// Neue Definition — muss mit `SCHEMA_SQL` in `src/lib/schema.ts` übereinstimmen.
const CREATE_NEU: &str = "CREATE TABLE fact_lernziel_status_neu (
  schueler_id TEXT NOT NULL REFERENCES dim_schueler(id) ON DELETE CASCADE,
  lernziel_id TEXT NOT NULL REFERENCES dim_lernziele(id) ON DELETE CASCADE,
  status      TEXT NOT NULL DEFAULT 'not_reached'
              CHECK (status IN ('not_reached', 'partially_reached', 'reached', 'not_attempted')),
  updated_at  TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (schueler_id, lernziel_id)
)";

#[derive(Serialize, Debug, PartialEq)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum MigrationOutcome {
  /// Keine Datei oder (noch) keine Tabelle — das Schema legt sie neu an.
  NotNeeded,
  AlreadyDone,
  Migrated { backup: String },
  /// Datenbank unverändert.
  Failed { reason: String, backup: Option<String> },
}

/// Nur für Tests: an dieser Stelle einen Fehler auslösen.
#[derive(Clone, Copy, PartialEq)]
enum FailPoint {
  None,
  #[cfg(test)]
  AfterInsert,
}

fn backup_path(db: &Path, stamp: &str) -> PathBuf {
  let s = db.to_string_lossy();
  let lower = s.to_lowercase();
  let base = [".db", ".sqlite3", ".sqlite"]
    .iter()
    .find(|ext| lower.ends_with(*ext))
    .map(|ext| &s[..s.len() - ext.len()])
    .unwrap_or(&s);
  PathBuf::from(format!("{base}.vor-status-umstellung-{stamp}.db"))
}

async fn open(path: &Path, read_only: bool) -> Result<SqliteConnection, String> {
  let opts = SqliteConnectOptions::new()
    .filename(path)
    .create_if_missing(false)
    .read_only(read_only)
    // Ein DROP TABLE soll keine Fremdschlüssel-Aktionen auslösen; die Daten
    // werden 1:1 kopiert, auch Altlasten ohne gültigen Bezug.
    .foreign_keys(false)
    .busy_timeout(Duration::from_secs(10));
  SqliteConnection::connect_with(&opts).await.map_err(|e| format!("Öffnen fehlgeschlagen: {e}"))
}

async fn integrity_ok(conn: &mut SqliteConnection) -> Result<bool, String> {
  let rows = sqlx::query("PRAGMA integrity_check")
    .fetch_all(&mut *conn)
    .await
    .map_err(|e| format!("integrity_check fehlgeschlagen: {e}"))?;
  Ok(rows.len() == 1 && rows[0].get::<String, _>(0) == "ok")
}

async fn count(conn: &mut SqliteConnection, table: &str) -> Result<i64, String> {
  sqlx::query(&format!("SELECT COUNT(*) FROM {table}"))
    .fetch_one(&mut *conn)
    .await
    .map(|r| r.get::<i64, _>(0))
    .map_err(|e| format!("Zählen in {table} fehlgeschlagen: {e}"))
}

async fn table_sql(conn: &mut SqliteConnection) -> Result<Option<String>, String> {
  sqlx::query("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'fact_lernziel_status'")
    .fetch_optional(&mut *conn)
    .await
    .map(|r| r.map(|r| r.get::<String, _>(0)))
    .map_err(|e| format!("Schema lesen fehlgeschlagen: {e}"))
}

/// Eigene Verbindung ausserhalb des Plugin-Pools (auch für Import/Prüfung in
/// `db_settings.rs`). Legt nie eine Datei an.
pub(crate) async fn open_db_file(path: &Path, read_only: bool) -> Result<SqliteConnection, String> {
  open(path, read_only).await
}

/// Konsistente Kopie der Datenbank per `VACUUM INTO` (inkl. Inhalt einer
/// `-wal`), danach geprüft (`integrity_check`). Eine bestehende Zieldatei wird
/// nie überschrieben; bei Fehler wird eine halbe Kopie entfernt.
pub(crate) async fn vacuum_into(conn: &mut SqliteConnection, dest: &Path) -> Result<(), String> {
  if dest.exists() {
    return Err(format!("Zieldatei existiert bereits: {}", dest.display()));
  }
  let quoted = dest.to_string_lossy().replace('\'', "''");
  let result = async {
    sqlx::query(&format!("VACUUM INTO '{quoted}'"))
      .execute(&mut *conn)
      .await
      .map_err(|e| format!("Kopie fehlgeschlagen: {e}"))?;
    let mut b = open(dest, true).await?;
    let ok = integrity_ok(&mut b).await;
    b.close().await.ok();
    if ok? { Ok(()) } else { Err("Kopie ist unvollständig".to_string()) }
  }
  .await;
  if result.is_err() {
    let _ = std::fs::remove_file(dest);
  }
  result
}

/// Backup schreiben und prüfen (zusätzlich Zeilenzahl der umzubauenden
/// Tabelle). Bei Fehler wird eine halbe Datei entfernt.
async fn make_backup(conn: &mut SqliteConnection, dest: &Path, rows: i64) -> Result<(), String> {
  vacuum_into(conn, dest).await.map_err(|e| format!("Backup fehlgeschlagen: {e}"))?;
  let result = async {
    let mut b = open(dest, true).await?;
    let n = count(&mut b, "fact_lernziel_status").await;
    b.close().await.ok();
    if n? == rows { Ok(()) } else { Err("Backup ist unvollständig".to_string()) }
  }
  .await;
  if result.is_err() {
    let _ = std::fs::remove_file(dest);
  }
  result
}

async fn rebuild(conn: &mut SqliteConnection, rows: i64, fail: FailPoint) -> Result<(), String> {
  let step = |what: &'static str| move |e: sqlx::Error| format!("{what}: {e}");
  sqlx::query("DROP TABLE IF EXISTS fact_lernziel_status_neu")
    .execute(&mut *conn).await.map_err(step("Aufräumen"))?;
  sqlx::query(CREATE_NEU).execute(&mut *conn).await.map_err(step("Neue Tabelle"))?;
  sqlx::query(
    "INSERT INTO fact_lernziel_status_neu (schueler_id, lernziel_id, status, updated_at) \
     SELECT schueler_id, lernziel_id, status, updated_at FROM fact_lernziel_status",
  )
  .execute(&mut *conn).await.map_err(step("Kopieren"))?;
  if count(conn, "fact_lernziel_status_neu").await? != rows {
    return Err("Zeilenzahl nach dem Kopieren stimmt nicht".to_string());
  }
  #[cfg(test)]
  if fail == FailPoint::AfterInsert {
    return Err("Testfehler nach dem Kopieren".to_string());
  }
  let _ = fail;
  sqlx::query("DROP TABLE fact_lernziel_status").execute(&mut *conn).await.map_err(step("Alte Tabelle entfernen"))?;
  sqlx::query("ALTER TABLE fact_lernziel_status_neu RENAME TO fact_lernziel_status")
    .execute(&mut *conn).await.map_err(step("Umbenennen"))?;
  sqlx::query("CREATE INDEX IF NOT EXISTS idx_fact_lz_status_schueler ON fact_lernziel_status(schueler_id)")
    .execute(&mut *conn).await.map_err(step("Index"))?;
  if count(conn, "fact_lernziel_status").await? != rows {
    return Err("Zeilenzahl nach dem Umbau stimmt nicht".to_string());
  }
  match table_sql(conn).await? {
    Some(sql) if sql.contains(MARKER) => Ok(()),
    _ => Err("Neues Schema nicht gefunden".to_string()),
  }
}

async fn run(path: &Path, stamp: &str, fail: FailPoint) -> MigrationOutcome {
  let failed = |reason: String, backup: Option<String>| MigrationOutcome::Failed { reason, backup };
  if !path.is_file() {
    return MigrationOutcome::NotNeeded;
  }
  let mut conn = match open(path, false).await {
    Ok(c) => c,
    Err(e) => return failed(e, None),
  };
  let outcome = async {
    match table_sql(&mut conn).await {
      Err(e) => return failed(e, None),
      Ok(None) => return MigrationOutcome::NotNeeded,
      Ok(Some(sql)) if sql.contains(MARKER) => return MigrationOutcome::AlreadyDone,
      Ok(Some(_)) => {}
    }
    let rows = match count(&mut conn, "fact_lernziel_status").await {
      Ok(n) => n,
      Err(e) => return failed(e, None),
    };
    let dest = backup_path(path, stamp);
    if let Err(e) = make_backup(&mut conn, &dest, rows).await {
      return failed(e, None);
    }
    let backup = dest.to_string_lossy().to_string();
    match integrity_ok(&mut conn).await {
      Ok(true) => {}
      Ok(false) => return failed("Datenbank meldet Integritätsfehler".to_string(), Some(backup)),
      Err(e) => return failed(e, Some(backup)),
    }
    // IMMEDIATE: Schreibsperre sofort holen (wartet bis busy_timeout), statt
    // mitten im Umbau an einer fremden Sperre zu scheitern.
    if let Err(e) = sqlx::query("BEGIN IMMEDIATE").execute(&mut conn).await {
      return failed(format!("Transaktion starten fehlgeschlagen: {e}"), Some(backup));
    }
    match rebuild(&mut conn, rows, fail).await {
      Ok(()) => match sqlx::query("COMMIT").execute(&mut conn).await {
        Ok(_) => MigrationOutcome::Migrated { backup },
        Err(e) => {
          let _ = sqlx::query("ROLLBACK").execute(&mut conn).await;
          failed(format!("COMMIT fehlgeschlagen: {e}"), Some(backup))
        }
      },
      Err(e) => {
        let _ = sqlx::query("ROLLBACK").execute(&mut conn).await;
        failed(e, Some(backup))
      }
    }
  }
  .await;
  conn.close().await.ok();
  outcome
}

pub async fn migrate_file(path: &Path, stamp: &str) -> MigrationOutcome {
  run(path, stamp, FailPoint::None).await
}

/// `stamp` = Datum/Zeit für den Backup-Namen (lokale Zeit kommt vom Frontend).
#[tauri::command]
pub async fn migrate_db(app: tauri::AppHandle, stamp: String) -> Result<MigrationOutcome, String> {
  if stamp.is_empty() || !stamp.chars().all(|c| c.is_ascii_digit() || c == '-') {
    return Err("Ungültiger Zeitstempel".to_string());
  }
  let Some(path) = crate::db_settings::get_db_path(app)? else {
    return Ok(MigrationOutcome::NotNeeded);
  };
  let outcome = migrate_file(Path::new(&path), &stamp).await;
  log::info!("Status-Umstellung {path}: {outcome:?}");
  Ok(outcome)
}

#[cfg(test)]
mod tests {
  use super::*;
  use sqlx::Executor;

  const OLD_TABLE: &str = "CREATE TABLE fact_lernziel_status (
  schueler_id TEXT NOT NULL REFERENCES dim_schueler(id) ON DELETE CASCADE,
  lernziel_id TEXT NOT NULL REFERENCES dim_lernziele(id) ON DELETE CASCADE,
  status      TEXT NOT NULL DEFAULT 'not_reached'
              CHECK (status IN ('not_reached', 'partially_reached', 'reached')),
  updated_at  TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (schueler_id, lernziel_id)
)";

  fn block<F: std::future::Future>(f: F) -> F::Output {
    tauri::async_runtime::block_on(f)
  }

  fn tmp_dir(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("lezio-migrate-test-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    dir
  }

  async fn rw(path: &Path) -> SqliteConnection {
    // FK aus wie bei den App-Verbindungen, auf denen kein PRAGMA lief — so
    // entstehen die Waisen, die echte Altdatenbanken enthalten können.
    let opts = SqliteConnectOptions::new().filename(path).create_if_missing(true).foreign_keys(false);
    SqliteConnection::connect_with(&opts).await.unwrap()
  }

  /// Alte Datenbank wie in der ausgelieferten Version, mit Daten + Waise.
  async fn make_old_db(path: &Path, wal: bool) -> SqliteConnection {
    let mut c = rw(path).await;
    if wal {
      c.execute("PRAGMA journal_mode = WAL").await.unwrap();
    }
    c.execute("CREATE TABLE dim_schueler (id TEXT PRIMARY KEY)").await.unwrap();
    c.execute("CREATE TABLE dim_lernziele (id TEXT PRIMARY KEY)").await.unwrap();
    c.execute(OLD_TABLE).await.unwrap();
    c.execute("CREATE INDEX idx_fact_lz_status_schueler ON fact_lernziel_status(schueler_id)").await.unwrap();
    c.execute("INSERT INTO dim_schueler VALUES ('s1'), ('s2')").await.unwrap();
    c.execute("INSERT INTO dim_lernziele VALUES ('l1'), ('l2'), ('l3')").await.unwrap();
    c.execute(
      "INSERT INTO fact_lernziel_status VALUES
         ('s1','l1','reached','2026-01-01T10:00:00Z'),
         ('s1','l2','partially_reached',NULL),
         ('s2','l3','not_reached','2026-02-03T08:00:00Z'),
         ('waise','l1','reached','2026-03-01T00:00:00Z')",
    )
    .await
    .unwrap();
    c
  }

  async fn dump(path: &Path) -> Vec<(String, String, String, Option<String>)> {
    let mut c = open(path, true).await.unwrap();
    let rows = sqlx::query("SELECT schueler_id, lernziel_id, status, updated_at FROM fact_lernziel_status ORDER BY 1, 2")
      .fetch_all(&mut c)
      .await
      .unwrap();
    rows.iter().map(|r| (r.get(0), r.get(1), r.get(2), r.get(3))).collect()
  }

  async fn schema(path: &Path) -> String {
    let mut c = open(path, true).await.unwrap();
    table_sql(&mut c).await.unwrap().unwrap()
  }

  #[test]
  fn migriert_alte_db_verlustfrei() {
    block(async {
      let dir = tmp_dir("ok");
      let db = dir.join("lezio.db");
      // WAL + offene Verbindung: die letzten Writes liegen noch im -wal.
      let mut writer = make_old_db(&db, true).await;
      writer.execute("INSERT INTO fact_lernziel_status VALUES ('s2','l1','reached','nur-im-wal')").await.unwrap();
      let before = dump(&db).await;
      assert_eq!(before.len(), 5);

      let out = migrate_file(&db, "2026-12-30-101500").await;
      let MigrationOutcome::Migrated { backup } = &out else { panic!("{out:?}") };
      writer.close().await.unwrap();

      assert_eq!(dump(&db).await, before, "Zeilen identisch");
      assert!(schema(&db).await.contains(MARKER));
      // Backup: gültig, altes Schema, gleiche Daten.
      let b = PathBuf::from(backup);
      assert_eq!(b, dir.join("lezio.vor-status-umstellung-2026-12-30-101500.db"));
      assert_eq!(dump(&b).await, before);
      assert!(!schema(&b).await.contains(MARKER));
      // Index ist wieder da, neuer Wert einfügbar, ungültiger weiterhin nicht.
      let mut c = rw(&db).await;
      let idx: i64 = sqlx::query("SELECT COUNT(*) FROM sqlite_master WHERE name = 'idx_fact_lz_status_schueler'")
        .fetch_one(&mut c).await.unwrap().get(0);
      assert_eq!(idx, 1);
      assert!(integrity_ok(&mut c).await.unwrap());
      c.execute("INSERT INTO fact_lernziel_status VALUES ('s2','l2','not_attempted',NULL)").await.unwrap();
      assert!(c.execute("INSERT INTO fact_lernziel_status VALUES ('s2','l3','quatsch',NULL)").await.is_err());
      let neu: i64 = sqlx::query("SELECT COUNT(*) FROM sqlite_master WHERE name = 'fact_lernziel_status_neu'")
        .fetch_one(&mut c).await.unwrap().get(0);
      assert_eq!(neu, 0);
    });
  }

  #[test]
  fn zweiter_lauf_ist_noop() {
    block(async {
      let dir = tmp_dir("twice");
      let db = dir.join("lezio.db");
      make_old_db(&db, false).await.close().await.unwrap();
      assert!(matches!(migrate_file(&db, "1").await, MigrationOutcome::Migrated { .. }));
      assert_eq!(migrate_file(&db, "2").await, MigrationOutcome::AlreadyDone);
      assert!(!dir.join("lezio.vor-status-umstellung-2.db").exists(), "kein zweites Backup");
    });
  }

  #[test]
  fn fehlende_datei_und_leere_db() {
    block(async {
      let dir = tmp_dir("empty");
      let missing = dir.join("gibts-nicht.db");
      assert_eq!(migrate_file(&missing, "1").await, MigrationOutcome::NotNeeded);
      assert!(!missing.exists(), "keine Datei angelegt");
      let empty = dir.join("leer.db");
      rw(&empty).await.close().await.unwrap();
      assert_eq!(migrate_file(&empty, "1").await, MigrationOutcome::NotNeeded);
    });
  }

  #[test]
  fn fehler_mitten_im_umbau_laesst_db_unveraendert() {
    block(async {
      let dir = tmp_dir("rollback");
      let db = dir.join("lezio.db");
      make_old_db(&db, true).await.close().await.unwrap();
      let before = dump(&db).await;
      let old_schema = schema(&db).await;

      let out = run(&db, "1", FailPoint::AfterInsert).await;
      assert!(matches!(out, MigrationOutcome::Failed { backup: Some(_), .. }), "{out:?}");
      assert_eq!(dump(&db).await, before);
      assert_eq!(schema(&db).await, old_schema);
      let mut c = open(&db, true).await.unwrap();
      let neu: i64 = sqlx::query("SELECT COUNT(*) FROM sqlite_master WHERE name = 'fact_lernziel_status_neu'")
        .fetch_one(&mut c).await.unwrap().get(0);
      assert_eq!(neu, 0, "kein Rest der neuen Tabelle");
      c.close().await.unwrap();

      // Nächster Start klappt.
      assert!(matches!(migrate_file(&db, "2").await, MigrationOutcome::Migrated { .. }));
      assert_eq!(dump(&db).await, before);
    });
  }

  #[test]
  fn fremde_schreibsperre_fuehrt_zu_failed_ohne_aenderung() {
    block(async {
      let dir = tmp_dir("locked");
      let db = dir.join("lezio.db");
      make_old_db(&db, false).await.close().await.unwrap();
      let before = dump(&db).await;
      // Rollback-Journal + EXCLUSIVE: nicht einmal Lesen ist möglich.
      let mut holder = rw(&db).await;
      holder.execute("BEGIN EXCLUSIVE").await.unwrap();
      holder.execute("UPDATE dim_schueler SET id = id").await.unwrap();
      // Wartet busy_timeout (10 s) ab, dann Failed.
      let out = migrate_file(&db, "1").await;
      assert!(matches!(out, MigrationOutcome::Failed { .. }), "{out:?}");
      holder.execute("ROLLBACK").await.unwrap();
      holder.close().await.unwrap();
      assert_eq!(dump(&db).await, before);
      assert!(!schema(&db).await.contains(MARKER));
    });
  }

  #[test]
  fn backup_nicht_moeglich_heisst_kein_umbau() {
    block(async {
      let dir = tmp_dir("nobackup");
      let db = dir.join("lezio.db");
      make_old_db(&db, false).await.close().await.unwrap();
      let before = dump(&db).await;
      // Zielname belegt (wie ein nicht beschreibbares Ziel): Backup scheitert.
      std::fs::write(dir.join("lezio.vor-status-umstellung-1.db"), b"x").unwrap();
      let out = migrate_file(&db, "1").await;
      assert!(matches!(out, MigrationOutcome::Failed { backup: None, .. }), "{out:?}");
      assert_eq!(dump(&db).await, before);
      assert!(!schema(&db).await.contains(MARKER));
    });
  }

  #[test]
  fn schreibgeschuetzte_datei_bleibt_unveraendert() {
    block(async {
      let dir = tmp_dir("readonly");
      let db = dir.join("lezio.db");
      make_old_db(&db, false).await.close().await.unwrap();
      let before = dump(&db).await;
      let mut perms = std::fs::metadata(&db).unwrap().permissions();
      perms.set_readonly(true);
      std::fs::set_permissions(&db, perms.clone()).unwrap();
      let out = migrate_file(&db, "1").await;
      #[allow(clippy::permissions_set_readonly_false)]
      perms.set_readonly(false);
      std::fs::set_permissions(&db, perms).unwrap();
      assert!(matches!(out, MigrationOutcome::Failed { .. }), "{out:?}");
      assert_eq!(dump(&db).await, before);
      assert!(!schema(&db).await.contains(MARKER));
    });
  }

  /// Alle Tabellen als Text (Zeilen sortiert) — für den Vorher/Nachher-Vergleich.
  async fn dump_all(path: &Path) -> Vec<(String, Vec<String>)> {
    let mut c = open(path, true).await.unwrap();
    let tables: Vec<String> = sqlx::query("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
      .fetch_all(&mut c).await.unwrap().iter().map(|r| r.get(0)).collect();
    let mut out = Vec::new();
    for t in tables {
      let cols: Vec<String> = sqlx::query(&format!("SELECT name FROM pragma_table_info('{t}') ORDER BY cid"))
        .fetch_all(&mut c).await.unwrap().iter().map(|r| r.get(0)).collect();
      let expr = cols.iter().map(|n| format!("quote(\"{n}\")")).collect::<Vec<_>>().join(" || '|' || ");
      let rows: Vec<String> = sqlx::query(&format!("SELECT {expr} FROM \"{t}\" ORDER BY 1"))
        .fetch_all(&mut c).await.unwrap().iter().map(|r| r.get(0)).collect();
      out.push((t, rows));
    }
    out
  }

  /// Echte Datenbank (Kopie!) umstellen: `LEZIO_REAL_DB_COPY=<pfad> cargo test -- --ignored echte_db`.
  /// Die Datei unter dem Pfad wird nicht verändert; gearbeitet wird an einer weiteren Kopie.
  #[test]
  #[ignore]
  fn echte_db_kopie() {
    block(async {
      let src = PathBuf::from(std::env::var("LEZIO_REAL_DB_COPY").expect("LEZIO_REAL_DB_COPY setzen"));
      let dir = tmp_dir("real");
      let db = dir.join("lezio.db");
      std::fs::copy(&src, &db).unwrap();
      let before = dump_all(&db).await;
      let out = migrate_file(&db, "1").await;
      assert!(matches!(out, MigrationOutcome::Migrated { .. }), "{out:?}");
      let after = dump_all(&db).await;
      assert_eq!(before.len(), after.len(), "gleiche Tabellen");
      for ((t1, r1), (t2, r2)) in before.iter().zip(after.iter()) {
        assert_eq!(t1, t2);
        assert_eq!(r1, r2, "Tabelle {t1} unverändert");
        println!("{t1}: {} Zeilen identisch", r1.len());
      }
      let mut c = rw(&db).await;
      assert!(integrity_ok(&mut c).await.unwrap());
      assert_eq!(migrate_file(&db, "2").await, MigrationOutcome::AlreadyDone);
    });
  }

  #[test]
  fn backup_name() {
    assert_eq!(
      backup_path(Path::new(r"C:\x\lezio (3).db"), "2026-12-30-101500"),
      PathBuf::from(r"C:\x\lezio (3).vor-status-umstellung-2026-12-30-101500.db")
    );
    assert_eq!(backup_path(Path::new("/a/daten"), "1"), PathBuf::from("/a/daten.vor-status-umstellung-1.db"));
  }
}
