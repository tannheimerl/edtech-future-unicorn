use serde::{Deserialize, Serialize};
use sqlx::Connection;
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

use crate::db_migrate::{open_db_file, vacuum_into};

const CONFIG_FILE: &str = "db-settings.json";
const LEGACY_DB_FILE: &str = "lezio.db";

#[derive(Serialize, Deserialize, Default)]
struct DbSettings {
  db_path: Option<String>,
}

fn config_path(app: &AppHandle) -> Result<PathBuf, String> {
  let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
  fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
  Ok(dir.join(CONFIG_FILE))
}

fn read_settings(app: &AppHandle) -> Result<DbSettings, String> {
  let path = config_path(app)?;
  if !path.exists() {
    return Ok(DbSettings::default());
  }
  let raw = fs::read_to_string(&path).map_err(|e| e.to_string())?;
  serde_json::from_str(&raw).map_err(|e| e.to_string())
}

fn write_settings(app: &AppHandle, settings: &DbSettings) -> Result<(), String> {
  let path = config_path(app)?;
  let raw = serde_json::to_string_pretty(settings).map_err(|e| e.to_string())?;
  fs::write(&path, raw).map_err(|e| e.to_string())
}

/// Versions up to 0.2.x defaulted to `<app_data_dir>/lezio.db` when the user
/// had never picked a location explicitly. That default is gone, so an
/// upgrading user would be sent to the first-run setup with their existing
/// data left orphaned on disk. Adopt it instead.
fn legacy_db_path(app: &AppHandle) -> Option<PathBuf> {
  let path = app.path().app_data_dir().ok()?.join(LEGACY_DB_FILE);
  path.is_file().then_some(path)
}

/// Welcher Pfad gilt? Ein konfigurierter Pfad wird **nie** still ersetzt — auch
/// nicht, wenn die Datei gerade fehlt (Laufwerk getrennt, OneDrive noch nicht
/// synchronisiert). Das Frontend prüft die Datei (`db_file_exists`) und zeigt
/// dann „Datenbank nicht gefunden“, statt in einer anderen oder neuen leeren
/// Datenbank weiterzuarbeiten. Die alte Standard-Datei wird nur übernommen,
/// wenn noch gar nichts konfiguriert ist.
fn choose_db_path(configured: Option<String>, legacy: Option<PathBuf>) -> (Option<String>, bool) {
  match configured.filter(|p| !p.trim().is_empty()) {
    Some(path) => (Some(path), false),
    None => match legacy {
      Some(legacy) => (Some(legacy.to_string_lossy().to_string()), true),
      None => (None, false),
    },
  }
}

fn resolve_db_path(app: &AppHandle) -> Result<Option<String>, String> {
  let configured = read_settings(app)?.db_path;
  let legacy = if configured.as_deref().map_or(true, |p| p.trim().is_empty()) { legacy_db_path(app) } else { None };
  let (path, adopt) = choose_db_path(configured, legacy);
  if adopt {
    write_settings(app, &DbSettings { db_path: path.clone() })?;
  }
  Ok(path)
}

/// Returns the database path to open, or `None` if the user hasn't picked one
/// yet (first launch — no default location is assumed).
#[tauri::command]
pub fn get_db_path(app: AppHandle) -> Result<Option<String>, String> {
  resolve_db_path(&app)
}

fn require_db_path(app: &AppHandle) -> Result<String, String> {
  resolve_db_path(app)?.ok_or_else(|| "Kein Datenbankpfad konfiguriert.".to_string())
}

/// Ob die Datenbank-Datei existiert. Vor dem Öffnen aufgerufen: tauri-plugin-sql
/// würde eine fehlende Datei sonst kommentarlos als leere Datenbank anlegen.
#[tauri::command]
pub fn db_file_exists(path: String) -> bool {
  Path::new(&path).is_file()
}

/// Legt eine leere Datei an (0 Byte = gültige leere SQLite-Datenbank), ohne
/// eine bestehende anzutasten: Wählt jemand bei „Neue Datenbank anlegen“ eine
/// vorhandene Datei, wird diese geöffnet, nicht überschrieben.
fn create_db_file(path: &Path) -> Result<(), String> {
  if let Some(parent) = path.parent() {
    if !parent.as_os_str().is_empty() {
      fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
  }
  match fs::OpenOptions::new().write(true).create_new(true).open(path) {
    Ok(_) => Ok(()),
    Err(e) if e.kind() == ErrorKind::AlreadyExists => Ok(()),
    Err(e) => Err(format!("Datei konnte nicht angelegt werden: {e}")),
  }
}

/// Points the app at an existing or new database file. With
/// `create_if_missing` ("Neue Datenbank anlegen") an empty file is created if
/// none exists yet. The caller is responsible for closing any open connection
/// to the previous database before switching.
#[tauri::command]
pub fn set_db_path(app: AppHandle, path: String, create_if_missing: Option<bool>) -> Result<(), String> {
  let target = PathBuf::from(&path);
  if create_if_missing.unwrap_or(false) {
    create_db_file(&target)?;
  } else if let Some(parent) = target.parent() {
    fs::create_dir_all(parent).map_err(|e| e.to_string())?;
  }
  write_settings(&app, &DbSettings { db_path: Some(path) })
}

const NOT_LEZIO: &str = "Die gewählte Datei ist keine Lezio-Datenbank.";

/// Prüft, ob eine Datei eine öffnbare Lezio-Datenbank (ab 0.2.6) ist — nur
/// lesend. Für „Importieren“ und „Bestehende Datenbank laden“.
pub async fn validate_db_file(path: &Path) -> Result<(), String> {
  if !path.is_file() {
    return Err("Die gewählte Datei wurde nicht gefunden.".to_string());
  }
  let mut conn = open_db_file(path, true).await.map_err(|_| NOT_LEZIO.to_string())?;
  let result = async {
    let integrity: Vec<String> = sqlx::query_scalar("PRAGMA integrity_check")
      .fetch_all(&mut conn)
      .await
      .map_err(|_| NOT_LEZIO.to_string())?;
    if integrity != ["ok"] {
      return Err("Die gewählte Datenbank ist beschädigt und kann nicht verwendet werden.".to_string());
    }
    let tables: Vec<String> = sqlx::query_scalar("SELECT name FROM sqlite_master WHERE type = 'table'")
      .fetch_all(&mut conn)
      .await
      .map_err(|_| NOT_LEZIO.to_string())?;
    let lz_cols: Vec<String> = sqlx::query_scalar("SELECT name FROM pragma_table_info('dim_lernziele')")
      .fetch_all(&mut conn)
      .await
      .map_err(|_| NOT_LEZIO.to_string())?;
    let has = |t: &str| tables.iter().any(|x| x == t);
    let neu = lz_cols.iter().any(|c| c == "lernkontrolle_id");
    if has("dim_themen") && !neu {
      return Err(
        "Diese Datenbank stammt aus einer alten Lezio-Version (bis 0.2.5) und kann nicht mehr geöffnet werden."
          .to_string(),
      );
    }
    let ok = neu && ["dim_klassen", "dim_schueler", "dim_lernkontrollen", "fact_lernziel_status"].iter().all(|t| has(t));
    if ok { Ok(()) } else { Err(NOT_LEZIO.to_string()) }
  }
  .await;
  conn.close().await.ok();
  result
}

#[tauri::command]
pub async fn validate_db(path: String) -> Result<(), String> {
  validate_db_file(Path::new(&path)).await
}

fn side_file(db: &Path, suffix: &str) -> PathBuf {
  PathBuf::from(format!("{}{suffix}", db.to_string_lossy()))
}

/// `<name>.<label>-<stamp>.db` neben der Datenbank (wie die anderen Sicherungen).
fn backup_path(db: &Path, label: &str, stamp: &str) -> PathBuf {
  let s = db.to_string_lossy();
  let lower = s.to_lowercase();
  let base = [".db", ".sqlite3", ".sqlite"]
    .iter()
    .find(|ext| lower.ends_with(*ext))
    .map(|ext| &s[..s.len() - ext.len()])
    .unwrap_or(&s);
  PathBuf::from(format!("{base}.{label}-{stamp}.db"))
}

/// Ersetzt `current` durch `source`, ohne Daten zu verlieren:
/// 1. Quelle prüfen (nur lesend)
/// 2. aktuelle Datenbank per `VACUUM INTO` daneben sichern (geprüft)
/// 3. Quelle per `VACUUM INTO` in eine Temp-Datei neben `current` schreiben
///    (konsistent, auch mit `-wal` der Quelle) und die Temp-Datei prüfen
/// 4. Nebendateien der alten Datenbank entfernen, Temp-Datei umbenennen
/// Jeder Fehler vor Schritt 4 lässt `current` unverändert.
/// Gibt den Pfad der Sicherung zurück (`None`, wenn `current` gar nicht existierte).
pub async fn import_file(current: &Path, source: &Path, stamp: &str) -> Result<Option<String>, String> {
  if let (Ok(a), Ok(b)) = (fs::canonicalize(current), fs::canonicalize(source)) {
    if a == b {
      return Err("Die gewählte Datei ist bereits die aktuelle Datenbank.".to_string());
    }
  }
  validate_db_file(source).await?;

  let backup = if current.is_file() {
    let dest = backup_path(current, "vor-import", stamp);
    let mut conn = open_db_file(current, false).await?;
    let r = vacuum_into(&mut conn, &dest).await;
    conn.close().await.ok();
    r.map_err(|e| format!("Sicherung der aktuellen Datenbank fehlgeschlagen – nichts wurde ersetzt. ({e})"))?;
    Some(dest.to_string_lossy().to_string())
  } else {
    None
  };

  let tmp = side_file(current, ".import-tmp");
  let _ = fs::remove_file(&tmp);
  let staged = async {
    let mut conn = open_db_file(source, true).await?;
    let r = vacuum_into(&mut conn, &tmp).await;
    conn.close().await.ok();
    r?;
    validate_db_file(&tmp).await
  }
  .await;
  if let Err(e) = staged {
    let _ = fs::remove_file(&tmp);
    return Err(format!("Import fehlgeschlagen – die aktuelle Datenbank ist unverändert. ({e})"));
  }

  // Eine alte -wal/-shm/-journal würde sonst auf die neue Datei angewendet.
  for suffix in ["-wal", "-shm", "-journal"] {
    let side = side_file(current, suffix);
    if side.exists() {
      if let Err(e) = fs::remove_file(&side) {
        let _ = fs::remove_file(&tmp);
        return Err(format!("Import fehlgeschlagen – die aktuelle Datenbank ist unverändert. ({e})"));
      }
    }
  }
  if let Err(e) = fs::rename(&tmp, current) {
    let _ = fs::remove_file(&tmp);
    return Err(format!("Import fehlgeschlagen – die aktuelle Datenbank ist unverändert. ({e})"));
  }
  Ok(backup)
}

/// Ersetzt die aktuelle Datenbank durch `source` (siehe `import_file`).
/// The caller must close the active connection first.
#[tauri::command]
pub async fn import_db(app: AppHandle, source: String, stamp: String) -> Result<Option<String>, String> {
  if stamp.is_empty() || !stamp.chars().all(|c| c.is_ascii_digit() || c == '-') {
    return Err("Ungültiger Zeitstempel".to_string());
  }
  let current = require_db_path(&app)?;
  import_file(Path::new(&current), Path::new(&source), &stamp).await
}

/// Copies the currently configured database file to the given destination.
#[tauri::command]
pub fn export_db(app: AppHandle, dest: String) -> Result<(), String> {
  let current = require_db_path(&app)?;
  fs::copy(&current, &dest).map_err(|e| e.to_string())?;
  Ok(())
}

#[cfg(test)]
mod tests {
  use super::*;
  use sqlx::sqlite::SqliteConnectOptions;
  use sqlx::{Connection, Executor, SqliteConnection};

  fn block<F: std::future::Future>(f: F) -> F::Output {
    tauri::async_runtime::block_on(f)
  }

  fn tmp_dir(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("lezio-dbsettings-test-{name}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    dir
  }

  async fn make_db(path: &Path, sql: &str) {
    let opts = SqliteConnectOptions::new().filename(path).create_if_missing(true).foreign_keys(false);
    let mut c = SqliteConnection::connect_with(&opts).await.unwrap();
    c.execute(sql).await.unwrap();
    c.close().await.unwrap();
  }

  const AKTUELL: &str = "
    CREATE TABLE dim_klassen (id TEXT PRIMARY KEY, name TEXT);
    CREATE TABLE dim_schueler (id TEXT PRIMARY KEY, vorname TEXT);
    CREATE TABLE dim_lernkontrollen (id TEXT PRIMARY KEY);
    CREATE TABLE dim_lernziele (id TEXT PRIMARY KEY, lernkontrolle_id TEXT);
    CREATE TABLE fact_lernziel_status (schueler_id TEXT, lernziel_id TEXT, status TEXT);";
  const ALT_025: &str = "
    CREATE TABLE dim_klassen (id TEXT PRIMARY KEY, name TEXT);
    CREATE TABLE dim_schueler (id TEXT PRIMARY KEY, vorname TEXT);
    CREATE TABLE dim_themen (id TEXT PRIMARY KEY);
    CREATE TABLE dim_lernkontrollen (id TEXT PRIMARY KEY);
    CREATE TABLE dim_lernziele (id TEXT PRIMARY KEY, thema_id TEXT);
    CREATE TABLE fact_lernziel_status (schueler_id TEXT, lernziel_id TEXT, status TEXT);";

  async fn namen(path: &Path) -> Vec<String> {
    let mut c = open_db_file(path, true).await.unwrap();
    let v: Vec<String> = sqlx::query_scalar("SELECT name FROM dim_klassen ORDER BY name").fetch_all(&mut c).await.unwrap();
    c.close().await.unwrap();
    v
  }

  #[test]
  fn konfigurierter_pfad_wird_nie_ersetzt() {
    let legacy = Some(PathBuf::from("C:/legacy/lezio.db"));
    assert_eq!(choose_db_path(Some("Z:/weg/lezio.db".into()), legacy.clone()), (Some("Z:/weg/lezio.db".into()), false));
    assert_eq!(choose_db_path(None, legacy.clone()), (Some("C:/legacy/lezio.db".into()), true));
    assert_eq!(choose_db_path(Some("  ".into()), legacy), (Some("C:/legacy/lezio.db".into()), true));
    assert_eq!(choose_db_path(None, None), (None, false));
  }

  #[test]
  fn neue_datei_ueberschreibt_nichts() {
    let dir = tmp_dir("create");
    let neu = dir.join("unter").join("neu.db");
    create_db_file(&neu).unwrap();
    assert_eq!(fs::metadata(&neu).unwrap().len(), 0);
    let alt = dir.join("alt.db");
    fs::write(&alt, b"inhalt").unwrap();
    create_db_file(&alt).unwrap();
    assert_eq!(fs::read(&alt).unwrap(), b"inhalt");
  }

  #[test]
  fn validierung() {
    block(async {
      let dir = tmp_dir("validate");
      let gut = dir.join("gut.db");
      make_db(&gut, AKTUELL).await;
      assert!(validate_db_file(&gut).await.is_ok());

      let alt = dir.join("alt.db");
      make_db(&alt, ALT_025).await;
      assert!(validate_db_file(&alt).await.unwrap_err().contains("alten Lezio-Version"));

      let fremd = dir.join("fremd.db");
      make_db(&fremd, "CREATE TABLE irgendwas (x INTEGER);").await;
      assert_eq!(validate_db_file(&fremd).await.unwrap_err(), NOT_LEZIO);

      let bild = dir.join("Thumbs.db");
      fs::write(&bild, vec![0xFFu8; 4096]).unwrap();
      assert_eq!(validate_db_file(&bild).await.unwrap_err(), NOT_LEZIO);

      let leer = dir.join("leer.db");
      fs::write(&leer, b"").unwrap();
      assert_eq!(validate_db_file(&leer).await.unwrap_err(), NOT_LEZIO);

      assert!(validate_db_file(&dir.join("gibts-nicht.db")).await.unwrap_err().contains("nicht gefunden"));
    });
  }

  #[test]
  fn import_sichert_und_ersetzt() {
    block(async {
      let dir = tmp_dir("import-ok");
      let current = dir.join("lezio (3).db");
      make_db(&current, &format!("{AKTUELL} INSERT INTO dim_klassen VALUES ('a', 'Alt');")).await;
      let source = dir.join("quelle.db");
      make_db(&source, &format!("{AKTUELL} INSERT INTO dim_klassen VALUES ('n', 'Neu');")).await;
      fs::write(side_file(&current, "-journal"), b"veraltet").unwrap();

      let backup = import_file(&current, &source, "2026-12-30-120000").await.unwrap().unwrap();
      assert_eq!(PathBuf::from(&backup), dir.join("lezio (3).vor-import-2026-12-30-120000.db"));
      assert_eq!(namen(&current).await, vec!["Neu"]);
      assert_eq!(namen(Path::new(&backup)).await, vec!["Alt"]);
      assert_eq!(namen(&source).await, vec!["Neu"], "Quelle unverändert");
      assert!(!side_file(&current, "-journal").exists());
      assert!(!side_file(&current, ".import-tmp").exists());
    });
  }

  #[test]
  fn ungueltiger_import_laesst_alles_wie_es_ist() {
    block(async {
      let dir = tmp_dir("import-bad");
      let current = dir.join("lezio.db");
      make_db(&current, &format!("{AKTUELL} INSERT INTO dim_klassen VALUES ('a', 'Alt');")).await;
      let vorher = fs::read(&current).unwrap();
      for (name, inhalt) in [("Thumbs.db", vec![0xFFu8; 4096]), ("leer.db", vec![])] {
        let source = dir.join(name);
        fs::write(&source, inhalt).unwrap();
        assert!(import_file(&current, &source, "1").await.is_err());
      }
      let alt = dir.join("alt.db");
      make_db(&alt, ALT_025).await;
      assert!(import_file(&current, &alt, "1").await.unwrap_err().contains("alten Lezio-Version"));
      assert!(import_file(&current, &current, "1").await.is_err(), "nicht auf sich selbst");
      assert_eq!(fs::read(&current).unwrap(), vorher, "aktuelle DB unverändert");
      assert!(!dir.join("lezio.vor-import-1.db").exists(), "keine Sicherung ohne Import");
    });
  }

  /// Echte Dateien nur lesend prüfen:
  /// `LEZIO_VALIDATE="a.db;b.db" cargo test --lib -- --ignored echte_dateien --nocapture`
  #[test]
  #[ignore]
  fn echte_dateien_validieren() {
    block(async {
      let liste = std::env::var("LEZIO_VALIDATE").expect("LEZIO_VALIDATE setzen");
      for f in liste.split(';').filter(|s| !s.is_empty()) {
        println!("{f}: {:?}", validate_db_file(Path::new(f)).await);
      }
    });
  }

  #[test]
  fn import_ohne_bestehende_datei() {
    block(async {
      let dir = tmp_dir("import-missing");
      let current = dir.join("fehlt.db");
      let source = dir.join("quelle.db");
      make_db(&source, &format!("{AKTUELL} INSERT INTO dim_klassen VALUES ('n', 'Neu');")).await;
      assert_eq!(import_file(&current, &source, "1").await.unwrap(), None);
      assert_eq!(namen(&current).await, vec!["Neu"]);
    });
  }
}
