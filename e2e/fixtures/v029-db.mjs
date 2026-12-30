// Künstliche Datenbank im Format von Lezio 0.2.9 (letzte veröffentlichte
// Version) mit den heiklen Fällen für den Upgrade-Check:
//   - Test + Nachprüfung derselben Klasse aus derselben Vorlage (teilen sich in
//     0.2.9 die Versuche, weil beide auf die Vorlagen-Lernziele zeigen)
//   - ein Kind nur in der Nachprüfung
//   - Status ohne Versuche (frühe Versionen)
//   - RILZ-Kind mit eigener RILZ-Prüfung
//   - dieselbe Vorlage in einer zweiten Klasse
//   - altes Prüfungs-Ergebnis mit Gesamt-Status (Altlast aus früheren Versionen)
//
// Das Schema kommt 1:1 aus dem Git-Tag v0.2.9.
//   node e2e/fixtures/v029-db.mjs <ziel.db>
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import fs from 'node:fs'
import path from 'node:path'

const require = createRequire(import.meta.url)
const Database = require('better-sqlite3')

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

const schemaV029 = () => {
  const src = execFileSync('git', ['show', 'v0.2.9:src/lib/schema.ts'], { cwd: REPO }).toString()
  const m = src.match(/export const SCHEMA_SQL = `([\s\S]*?)`/)
  if (!m) throw new Error('SCHEMA_SQL in v0.2.9 nicht gefunden')
  return m[1]
}

const v = (date, status) => ({ date, status })

export const makeV029Db = (target) => {
  for (const s of ['', '-wal', '-shm', '-journal']) fs.rmSync(target + s, { force: true })
  fs.mkdirSync(path.dirname(target), { recursive: true })
  const db = new Database(target)
  db.exec(schemaV029())
  const run = (sql, ...p) => db.prepare(sql).run(...p)

  run("INSERT INTO dim_faecher (id, name) VALUES ('f-ma', 'Mathematik'), ('f-de', 'Deutsch')")
  run(`INSERT INTO dim_lernkontrollen (id, fach_id, name, typ, standard_lernkontrolle_id, stufe) VALUES
    ('lk-br', 'f-ma', 'Brüche', 'standard', NULL, '[5]'),
    ('lk-le', 'f-de', 'Lesen', 'standard', NULL, '[5]'),
    ('lk-brr', 'f-ma', 'Brüche RILZ', 'rilz', 'lk-br', '[5]')`)
  run(`INSERT INTO dim_lernziele (id, lernkontrolle_id, kategorie, label) VALUES
    ('g1', 'lk-br', 'grundlegend', 'Brüche kürzen'),
    ('g2', 'lk-br', 'grundlegend', 'Brüche addieren'),
    ('a1', 'lk-br', 'anspruchsvoll', 'Textaufgaben mit Brüchen'),
    ('g3', 'lk-le', 'grundlegend', 'Text verstehen'),
    ('a2', 'lk-le', 'anspruchsvoll', 'Text zusammenfassen'),
    ('r1', 'lk-brr', 'grundlegend', 'Halbe und Viertel erkennen')`)
  run("INSERT INTO dim_klassen (id, name, schuljahr) VALUES ('k1', '5a', '2026/27'), ('k2', '6b', '2026/27')")

  const kinder = [
    // id, klasse, vorname, nachname, rilz, versuche
    ['s-anna', 'k1', 'Anna', 'Meier', [], { g1: [v('2026-09-10', 'reached')], g2: [v('2026-09-10', 'partially_reached')], a1: [v('2026-09-10', 'not_reached')], g3: [v('2026-10-01', 'reached')] }],
    ['s-ben', 'k1', 'Ben', 'Keller', [], { g1: [v('2026-09-10', 'not_reached'), v('2026-09-24', 'reached')], g2: [v('2026-09-10', 'partially_reached'), v('2026-09-24', 'reached')] }],
    ['s-chiara', 'k1', 'Chiara', 'Brunner', [], { g1: [v('2026-09-10', 'reached')] }],
    ['s-lea', 'k1', 'Lea', 'Frei', ['f-ma'], { r1: [v('2026-09-12', 'reached')], g3: [v('2026-10-01', 'partially_reached')] }],
    ['s-noah', 'k1', 'Noah', 'Huber', [], { g1: [v('2026-09-24', 'reached')] }],
    ['s-mia', 'k2', 'Mia', 'Graf', [], { g1: [v('2026-09-15', 'reached')] }],
    ['s-tim', 'k2', 'Tim', 'Roth', [], { g2: [v('2026-09-15', 'not_reached')] }],
  ]
  const insS = db.prepare(`INSERT INTO dim_schueler (id, klasse_id, vorname, nachname, rilz_fach_ids, lernziel_versuche)
    VALUES (?, ?, ?, ?, ?, ?)`)
  const insStatus = db.prepare('INSERT INTO fact_lernziel_status (schueler_id, lernziel_id, status) VALUES (?, ?, ?)')
  for (const [id, klasse, vn, nn, rilz, versuche] of kinder) {
    insS.run(id, klasse, vn, nn, JSON.stringify(rilz), JSON.stringify(versuche))
    // Offizieller Status = letzter Versuch (so hat 0.2.9 ihn gehalten)
    for (const [lz, list] of Object.entries(versuche)) insStatus.run(id, lz, list[list.length - 1].status)
  }
  // Status ohne Versuche (frühe Versionen): Ben, A-Lernziel
  insStatus.run('s-ben', 'a1', 'partially_reached')

  const insP = db.prepare(`INSERT INTO fact_pruefungen (id, klasse_id, fach_id, name, datum, lernziel_ids, status, typ, nur_rilz, schueler_ids, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'pruefung_schriftlich', ?, ?, ?)`)
  const j = JSON.stringify
  insP.run('p1', 'k1', 'f-ma', 'Brüche Test', '2026-09-10', j(['g1', 'g2', 'a1']), 'abgeschlossen', 0, j(['s-anna', 's-ben', 's-chiara']), '2026-09-01 10:00:00')
  insP.run('p2', 'k1', 'f-ma', 'Brüche Nachprüfung', '2026-09-24', j(['g1', 'g2', 'a1']), 'laufend', 0, j(['s-ben', 's-noah']), '2026-09-20 10:00:00')
  insP.run('p3', 'k1', 'f-de', 'Lesen', '2026-10-01', j(['g3', 'a2']), 'abgeschlossen', 0, j(['s-anna', 's-ben', 's-chiara', 's-lea', 's-noah']), '2026-09-25 10:00:00')
  insP.run('p4', 'k1', 'f-ma', 'Brüche RILZ', '2026-09-12', j(['r1']), 'abgeschlossen', 1, j(['s-lea']), '2026-09-02 10:00:00')
  insP.run('p5', 'k2', 'f-ma', 'Brüche 6b', '2026-09-15', j(['g1', 'g2']), 'abgeschlossen', 0, j(['s-mia', 's-tim']), '2026-09-03 10:00:00')

  const insE = db.prepare(`INSERT INTO fact_pruefung_ergebnisse (id, pruefung_id, schueler_id, kommentar, status)
    VALUES (?, ?, ?, ?, ?)`)
  insE.run('e1', 'p1', 's-anna', 'Gut gemacht', null)
  insE.run('e2', 'p2', 's-ben', 'Nachprüfung bestanden', null)
  // Altlast: Ergebnis mit Gesamt-Status (wurde früher auf alle Lernziele verteilt)
  insE.run('e3', 'p3', 's-chiara', 'alter Kommentar', 'reached')

  db.close()
  return target
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const target = process.argv[2]
  if (!target) {
    console.error('Aufruf: node e2e/fixtures/v029-db.mjs <ziel.db>')
    process.exit(1)
  }
  console.log('Angelegt:', makeV029Db(path.resolve(target)))
}
