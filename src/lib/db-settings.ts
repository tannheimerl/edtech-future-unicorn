import { invoke } from '@tauri-apps/api/core'
import { open, save } from '@tauri-apps/plugin-dialog'
import { getDb, resetDbConnection } from '@/lib/db'
import { waitForPendingWrites } from '@/lib/drizzle/client'
import { nowStamp } from '@/lib/dates'

const DB_FILTERS = [{ name: 'SQLite-Datenbank', extensions: ['db', 'sqlite', 'sqlite3'] }]

// Null until the user has picked a database location (first launch).
export const getDbPath = (): Promise<string | null> => invoke<string | null>('get_db_path')

export const isDbConfigured = async (): Promise<boolean> => (await getDbPath()) !== null

// Die Rust-Commands melden Fehler als deutschen Klartext (z. B. „keine
// Lezio-Datenbank“); alles andere bekommt die allgemeine Meldung.
export const dbErrorMessage = (err: unknown, fallback: string): string =>
  typeof err === 'string' && err.trim() ? err : fallback

// Points the app at a new file location and switches the live connection over
// to it. "Neue Datenbank anlegen": the empty file is created here (an existing
// file picked in the save dialog is opened, never overwritten).
export const createNewDb = async (): Promise<string | null> => {
  const target = await save({ filters: DB_FILTERS, defaultPath: 'lezio.db' })
  if (!target) return null
  await waitForPendingWrites()
  await resetDbConnection()
  await invoke('set_db_path', { path: target, createIfMissing: true })
  await getDb()
  return target
}

// Points the app directly at an existing database file (no copy) and
// switches the live connection over to it. "Bestehende Datenbank laden".
// The file is checked first, so a wrong pick never disconnects the current DB.
export const loadExistingDb = async (): Promise<string | null> => {
  const source = await open({ filters: DB_FILTERS, multiple: false, directory: false })
  if (!source || Array.isArray(source)) return null
  await invoke('validate_db', { path: source })
  await waitForPendingWrites()
  await resetDbConnection()
  await invoke('set_db_path', { path: source })
  await getDb()
  return source
}

// Replaces the current database with a copy of the picked file. The Rust side
// checks the file, backs up the current database next to itself and only then
// swaps the files (see import_file in db_settings.rs). `null` = cancelled.
export const importDb = async (): Promise<{ backup: string | null } | null> => {
  const source = await open({ filters: DB_FILTERS, multiple: false, directory: false })
  if (!source || Array.isArray(source)) return null
  await waitForPendingWrites()
  await resetDbConnection()
  const backup = await invoke<string | null>('import_db', { source, stamp: nowStamp() })
  await getDb()
  return { backup }
}

// Copies the current database file next to itself (e.g. before a data
// migration). The timestamp keeps an earlier backup from being overwritten.
export const backupDbBeside = async (label: string): Promise<string> => {
  const path = await getDbPath()
  if (!path) throw new Error('Kein Datenbankpfad konfiguriert.')
  const dest = `${path.replace(/\.(db|sqlite3?)$/i, '')}.${label}-${nowStamp()}.db`
  await waitForPendingWrites()
  await (await getDb()).execute('PRAGMA wal_checkpoint(TRUNCATE)')
  await invoke('export_db', { dest })
  return dest
}

// Copies the current database file to a location the user picks. Recent
// writes may still sit in the WAL side file (`-wal`), which a plain file copy
// leaves behind — checkpoint them into the main file first.
export const exportDb = async (): Promise<string | null> => {
  const dest = await save({ filters: DB_FILTERS, defaultPath: 'lezio-export.db' })
  if (!dest) return null
  await waitForPendingWrites()
  await (await getDb()).execute('PRAGMA wal_checkpoint(TRUNCATE)')
  await invoke('export_db', { dest })
  return dest
}
