import Database from '@tauri-apps/plugin-sql'
import { invoke } from '@tauri-apps/api/core'
import { MIGRATION_STATEMENTS, SCHEMA_STATEMENTS } from '@/lib/schema'
import { nowStamp } from '@/lib/dates'
import { toast } from '@/lib/toast'

/**
 * Die konfigurierte Datenbank-Datei fehlt (Laufwerk getrennt, OneDrive noch
 * nicht synchronisiert, verschoben). Lezio legt dann bewusst keine neue leere
 * Datei an, sondern meldet den Pfad — siehe `db_file_exists` in db_settings.rs.
 */
export type DbFileMissingError = Error & { code: 'DB_FILE_MISSING'; path: string }

// Findet den Fehler auch, wenn Drizzle ihn als `cause` in einen eigenen
// Abfrage-Fehler verpackt hat (so kommt er beim Laden in reloadData an).
export const findDbFileMissing = (err: unknown): DbFileMissingError | null => {
  for (let e = err, depth = 0; e instanceof Error && depth < 5; e = e.cause, depth++) {
    if ((e as Partial<DbFileMissingError>).code === 'DB_FILE_MISSING') return e as DbFileMissingError
  }
  return null
}

const dbFileMissing = (path: string): DbFileMissingError =>
  Object.assign(new Error(`Datenbank nicht gefunden: ${path}`), { code: 'DB_FILE_MISSING' as const, path })

let dbPromise: Promise<Database> | null = null

type MigrationOutcome =
  | { kind: 'notNeeded' }
  | { kind: 'alreadyDone' }
  | { kind: 'migrated'; backup: string }
  | { kind: 'failed'; reason: string; backup: string | null }

// Ob fact_lernziel_status den Status «nicht bearbeitet» annimmt. Wird bei
// jedem Öffnen aus dem tatsächlichen Schema gelesen, nicht aus dem Ergebnis
// der Umstellung — so kann die UI den Wert nie anbieten, wenn die Datenbank
// ihn ablehnen würde.
let notAttemptedSupported = false
export const isNotAttemptedSupported = (): boolean => notAttemptedSupported

// Tabellen-Umbau für den vierten Status (src-tauri/src/db_migrate.rs): läuft
// auf einer eigenen Verbindung in einer Transaktion, legt vorher ein Backup
// neben der Datenbank an und lässt sie bei jedem Fehler unverändert. Ein
// Fehlschlag sperrt niemanden aus — die App öffnet normal, nur ohne den
// neuen Status, und versucht es beim nächsten Start erneut.
const runStatusMigration = async (): Promise<void> => {
  try {
    const outcome = await invoke<MigrationOutcome>('migrate_db', { stamp: nowStamp() })
    if (outcome.kind === 'failed') console.error('Status-Umstellung fehlgeschlagen:', outcome.reason)
  } catch (err) {
    console.error('Status-Umstellung nicht ausführbar:', err)
  }
}

const readNotAttemptedSupport = async (db: Database): Promise<boolean> => {
  try {
    const rows = await db.select<{ sql: string }[]>(
      "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'fact_lernziel_status'"
    )
    return rows[0]?.sql.includes("'not_attempted'") ?? false
  } catch {
    return false
  }
}

const openDb = async (): Promise<Database> => {
  const path = await invoke<string | null>('get_db_path')
  if (!path) throw new Error('Kein Datenbankpfad konfiguriert.')
  // tauri-plugin-sql würde eine fehlende Datei still als leere Datenbank
  // anlegen — dann arbeitete die Lehrperson ohne Hinweis in einer leeren DB.
  if (!(await invoke<boolean>('db_file_exists', { path }))) throw dbFileMissing(path)
  await runStatusMigration()
  const db = await Database.load(`sqlite:${path}`)
  for (const statement of SCHEMA_STATEMENTS) await db.execute(statement)
  // Column-level migrations are best-effort by design: SQLite can't express
  // "ADD/DROP COLUMN IF (NOT) EXISTS", so on an up-to-date database each one
  // simply errors out and is skipped. Order matters — see MIGRATION_STATEMENTS.
  for (const statement of MIGRATION_STATEMENTS) {
    try {
      await db.execute(statement)
    } catch {
      // Already applied (or never applicable) — nothing to do.
    }
  }
  notAttemptedSupported = await readNotAttemptedSupport(db)
  if (!notAttemptedSupported) {
    toast.error('Die Datenbank konnte nicht für «nicht bearbeitet» umgestellt werden. Deine Daten sind unverändert; beim nächsten Start wird es erneut versucht.')
  }
  return db
}

export const getDb = (): Promise<Database> => {
  if (!dbPromise) {
    // Drop a *failed* attempt from the cache. A rejected promise is still
    // truthy, so caching it would make every later call — retries, and the
    // "andere Datenbank wählen" recovery flows — fail with the original
    // error forever, locking the user out with no way back.
    const attempt = openDb()
    attempt.catch(() => {
      if (dbPromise === attempt) dbPromise = null
    })
    dbPromise = attempt
  }
  return dbPromise
}

// Closes the active connection and drops the cache so the next getDb() call
// reopens against whatever path is now configured (see lib/db-settings.ts).
export const resetDbConnection = async (): Promise<void> => {
  const pending = dbPromise
  // Clear first: the cache must end up empty even if the pending attempt
  // rejected, otherwise switching away from a broken database is impossible.
  dbPromise = null
  if (!pending) return
  try {
    await (await pending).close()
  } catch {
    // Never opened, or already closed — nothing left to release.
  }
}

export const toInt = (b: boolean): number => (b ? 1 : 0)
