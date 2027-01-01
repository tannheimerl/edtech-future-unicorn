import { drizzle } from 'drizzle-orm/sqlite-proxy'
import { getDb } from '@/lib/db'
import * as schema from './schema'

type ProxyDb = ReturnType<typeof drizzle<typeof schema>>

let instance: ProxyDb | null = null

// tauri-plugin-sql returns SELECT rows as objects (column -> value); the
// sqlite-proxy driver needs each row as a plain array of values in the same
// order the query selected them, so it can map them back onto typed fields.
const toValueRows = (rows: Record<string, unknown>[]): unknown[][] =>
  rows.map((row) => Object.values(row))

// tauri-plugin-sql runs statements on a connection pool, so fire-and-forget
// writes can reach SQLite out of order (e.g. a Prüfung-Ergebnis before its
// Prüfung → FOREIGN KEY constraint failed). Chaining every write keeps them
// in call order; a failed write must not block the ones queued after it.
let writeChain: Promise<unknown> = Promise.resolve()
const enqueueWrite = <T>(fn: () => Promise<T>): Promise<T> => {
  const next = writeChain.then(fn, fn)
  writeChain = next.catch(() => {})
  return next
}

// Resolves once every write queued so far has settled. Reads bypass the
// queue, so a resync (reloadData) must wait here first — otherwise it can
// read the DB before pending inserts land and drop them from the UI.
export const waitForPendingWrites = (): Promise<void> => writeChain.then(() => {})

export const getDrizzle = (): ProxyDb => {
  if (!instance) {
    instance = drizzle<typeof schema>(
      async (sqlText, params, method) => {
        const conn = await getDb()
        if (method === 'run') {
          await enqueueWrite(() => conn.execute(sqlText, params))
          return { rows: [] }
        }
        const rows = toValueRows(await conn.select<Record<string, unknown>[]>(sqlText, params))
        if (method === 'get') return { rows: (rows[0] ?? []) as unknown[] }
        return { rows }
      },
      { schema },
    )
  }
  return instance
}
