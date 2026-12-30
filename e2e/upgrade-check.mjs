// Upgrade-Check: Öffnet eine Datenbank aus Lezio 0.2.9 (oder früher) mit dem
// aktuellen Build und prüft, dass jede Lehrperson danach exakt dasselbe sieht.
//
//   node e2e/upgrade-check.mjs --source=<kopie.db>   echte DB (nur eine KOPIE angeben!)
//   node e2e/upgrade-check.mjs --fixture             künstliche 0.2.9-DB (e2e/fixtures)
//
// Die Quelle wird nie geöffnet ausser zum Lesen/Kopieren; ihr Hash wird vorher
// und nachher verglichen. Gearbeitet wird auf e2e/.out/upgrade/lezio.db.
// Wie run.mjs: db-settings.json wird gesichert und immer wiederhergestellt.
//
// Verglichen wird pro Prüfung × Teilnehmende*r × Lernziel die Folge der
// Versuchs-Status, wie das Bewertungs-Grid sie zeigt:
//   vorher (0.2.9): alle Versuche des Lernziels (geteilt zwischen Prüfungen
//                   derselben Vorlage); ohne Versuche der offizielle Status
//   nachher:        die Versuche dieser Prüfung auf ihrer eigenen Kopie
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { EXE, OUT, SETTINGS, launch, closeApp, isLezioRunning, qAt, orphanReport, sleep, app } from './lib.mjs'
import { makeV029Db } from './fixtures/v029-db.mjs'

const DIR = path.join(OUT, 'upgrade')
const DB = path.join(DIR, 'lezio.db')
const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}`))?.split('=').slice(1).join('=')

const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const parse = (v, fallback) => {
  try { return v == null ? fallback : JSON.parse(v) } catch { return fallback }
}

// ── Lesen ────────────────────────────────────────────────────────────────────

const tabellen = (db) =>
  qAt(db, "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").map((r) => r.name)

const zaehlen = (db) => Object.fromEntries(tabellen(db).map((t) => [t, qAt(db, `SELECT COUNT(*) n FROM "${t}"`)[0].n]))

// Inhalt aller Tabellen als Hash — erkennt jeden Write zwischen zwei Starts.
const inhaltHash = (db) => {
  const h = crypto.createHash('sha256')
  for (const t of tabellen(db)) {
    h.update(`#${t}\n`)
    for (const row of qAt(db, `SELECT * FROM "${t}"`).map((r) => JSON.stringify(r)).sort()) h.update(row + '\n')
  }
  return h.digest('hex')
}

const lesen = (db) => {
  const lk = new Map(qAt(db, 'SELECT id, name, autor FROM dim_lernkontrollen').map((r) => [r.id, r]))
  const lz = new Map(qAt(db, 'SELECT id, label, kategorie, lernkontrolle_id FROM dim_lernziele').map((r) => [r.id, r]))
  const klassen = new Map(qAt(db, 'SELECT id, name FROM dim_klassen').map((r) => [r.id, r.name]))
  const schueler = new Map(qAt(db, 'SELECT id, vorname, nachname, lernziel_versuche FROM dim_schueler').map((r) => [r.id, {
    name: `${r.vorname} ${r.nachname}`,
    versuche: parse(r.lernziel_versuche, {}),
    status: {},
  }]))
  for (const r of qAt(db, 'SELECT schueler_id, lernziel_id, status FROM fact_lernziel_status')) {
    const s = schueler.get(r.schueler_id)
    if (s) s.status[r.lernziel_id] = r.status
  }
  const pruefungen = qAt(db, 'SELECT id, klasse_id, name, datum, status, nur_rilz, lernziel_ids, schueler_ids FROM fact_pruefungen')
    .map((p) => ({ ...p, lernzielIds: parse(p.lernziel_ids, []), schuelerIds: parse(p.schueler_ids, []) }))
  const kommentare = Object.fromEntries(
    qAt(db, 'SELECT pruefung_id, schueler_id, kommentar FROM fact_pruefung_ergebnisse WHERE kommentar IS NOT NULL AND kommentar <> \'\'')
      .map((r) => [`${r.pruefung_id}|${r.schueler_id}`, r.kommentar]),
  )
  return { lk, lz, klassen, schueler, pruefungen, kommentare }
}

// Lernziel über Prüfungen/Kopien hinweg wiedererkennen: Lernkontrolle + Kategorie + Text.
const lzSchluessel = (d, lzId) => {
  const l = d.lz.get(lzId)
  if (!l) return null
  return `${d.lk.get(l.lernkontrolle_id)?.name ?? '?'} · ${l.kategorie === 'anspruchsvoll' ? 'A' : 'G'} · ${l.label}`
}

const istKopieVon = (d, lzId, pruefungId) => d.lk.get(d.lz.get(lzId)?.lernkontrolle_id)?.autor === `pruefung:${pruefungId}`

// Was das Grid für diese Zelle zeigt (Liste der Versuchs-Status, null = ausstehend).
const gridZelle = (d, p, s, lzId) => {
  const alle = s.versuche[lzId] ?? []
  if (istKopieVon(d, lzId, p.id)) return alle.filter((x) => x.pruefungId === p.id).map((x) => x.status ?? null)
  // 0.2.9-Semantik: geteilte Liste, ohne Versuche der offizielle Status
  const sichtbar = alle.filter((x) => !x.pruefungId || x.pruefungId === p.id)
  if (sichtbar.length > 0) return sichtbar.map((x) => x.status ?? null)
  return s.status[lzId] ? [s.status[lzId]] : []
}

const bild = (db) => {
  const d = lesen(db)
  const out = {}
  for (const p of d.pruefungen) {
    const zaehler = new Map()
    const lernziele = []
    for (const lzId of p.lernzielIds) {
      const basis = lzSchluessel(d, lzId)
      if (!basis) continue
      const n = (zaehler.get(basis) ?? 0) + 1
      zaehler.set(basis, n)
      lernziele.push({ lzId, key: n > 1 ? `${basis} #${n}` : basis })
    }
    const zellen = {}
    for (const sId of p.schuelerIds) {
      const s = d.schueler.get(sId)
      if (!s) continue
      for (const { lzId, key } of lernziele) zellen[`${s.name} | ${key}`] = gridZelle(d, p, s, lzId)
    }
    // Verwaiste IDs (Lernziel früher gelöscht) bleiben unverändert stehen — sie
    // zählen nicht gegen die Umstellung, werden aber gemeldet.
    const vorhanden = p.lernzielIds.filter((id) => d.lz.has(id))
    out[p.id] = {
      titel: `${d.klassen.get(p.klasse_id) ?? '?'} · ${p.name} (${p.datum})`,
      lernziele: lernziele.map((l) => l.key).sort(),
      teilnehmende: p.schuelerIds.filter((id) => d.schueler.has(id)).map((id) => d.schueler.get(id).name).sort(),
      verwaisteLernzielIds: p.lernzielIds.length - vorhanden.length,
      umgestellt: vorhanden.length > 0 && vorhanden.every((id) => istKopieVon(d, id, p.id)),
      zellen,
      kommentare: Object.fromEntries(
        Object.entries(d.kommentare).filter(([k]) => k.startsWith(`${p.id}|`))
          .map(([k, v]) => [d.schueler.get(k.split('|')[1])?.name ?? k, v]),
      ),
    }
  }
  return {
    pruefungen: out,
    zahlen: zaehlen(db),
    vorlagen: qAt(db, "SELECT COUNT(*) n FROM dim_lernkontrollen WHERE autor IS NULL OR autor NOT LIKE 'pruefung:%'")[0].n,
    ergebnisseMitStatus: qAt(db, 'SELECT COUNT(*) n FROM fact_pruefung_ergebnisse WHERE status IS NOT NULL')[0].n,
    statusSchemaNeu: (qAt(db, "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'fact_lernziel_status'")[0]?.sql ?? '').includes("'not_attempted'"),
  }
}

// ── App starten ──────────────────────────────────────────────────────────────

const appLauf = async (label) => {
  await launch()
  // Umstellung läuft direkt nach dem Laden; danach Fehlertexte prüfen.
  await sleep(5000)
  const text = await app.page.locator('body').innerText().catch(() => '')
  await closeApp()
  const fehler = [
    'Daten konnten nicht geladen werden',
    'konnten nicht von den Vorlagen gelöst werden',
    'konnte nicht für «nicht bearbeitet» umgestellt werden',
    'Datenbank nicht gefunden',
  ].filter((t) => text.includes(t))
  console.log(`  ${label}: ${fehler.length ? 'Fehlermeldung sichtbar: ' + fehler.join(' / ') : 'ohne Fehlermeldung'}`)
  return fehler
}

// ── Ablauf ───────────────────────────────────────────────────────────────────

const ergebnisse = []
const pruefe = (name, ok, detail = '') => {
  ergebnisse.push({ name, ok: !!ok, detail })
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`)
}

const gleich = (a, b) => JSON.stringify(a) === JSON.stringify(b)

const main = async () => {
  if (process.platform !== 'win32') throw new Error('Läuft nur unter Windows (WebView2).')
  if (isLezioRunning()) throw new Error('Lezio läuft bereits — bitte schliessen, dann erneut starten.')
  if (!fs.existsSync(EXE)) throw new Error(`${EXE} fehlt — zuerst: npx tauri build --debug --no-bundle`)

  fs.rmSync(DIR, { recursive: true, force: true })
  fs.mkdirSync(DIR, { recursive: true })

  let source = arg('source')
  if (process.argv.includes('--fixture')) source = makeV029Db(path.join(DIR, 'quelle-fixture-v029.db'))
  if (!source || !fs.existsSync(source)) throw new Error('Quelle fehlt: --source=<kopie.db> oder --fixture')
  source = path.resolve(source)
  if (path.resolve(source) === path.resolve(DB)) throw new Error('Quelle und Arbeitskopie sind dieselbe Datei.')
  const quellHash = sha256(source)
  fs.copyFileSync(source, DB)
  console.log(`Quelle: ${source}\nArbeitskopie: ${DB}\n`)

  const vorher = bild(DB)
  fs.writeFileSync(path.join(DIR, 'vorher.json'), JSON.stringify(vorher, null, 2))
  console.log(`Vorher: ${Object.keys(vorher.pruefungen).length} Prüfungen, ${vorher.zahlen.dim_schueler ?? 0} Schüler*innen, ` +
    `${vorher.ergebnisseMitStatus} alte Ergebnisse mit Gesamt-Status\n`)

  const settingsBackup = fs.existsSync(SETTINGS) ? fs.readFileSync(SETTINGS) : null
  if (settingsBackup) fs.writeFileSync(path.join(DIR, 'db-settings.backup.json'), settingsBackup)
  let fehler1 = []
  let fehler2 = []
  let hash1 = ''
  try {
    fs.mkdirSync(path.dirname(SETTINGS), { recursive: true })
    fs.writeFileSync(SETTINGS, JSON.stringify({ db_path: DB }, null, 2))
    console.log('App-Starts:')
    fehler1 = await appLauf('1. Start (Umstellung)')
    hash1 = inhaltHash(DB)
    fehler2 = await appLauf('2. Start (darf nichts mehr ändern)')
  } finally {
    await closeApp().catch(() => {})
    if (settingsBackup) fs.writeFileSync(SETTINGS, settingsBackup)
    else fs.rmSync(SETTINGS, { force: true })
  }

  const nachher = bild(DB)
  fs.writeFileSync(path.join(DIR, 'nachher.json'), JSON.stringify(nachher, null, 2))

  console.log('\nPrüfungen:')
  const diffs = {}
  for (const [id, v] of Object.entries(vorher.pruefungen)) {
    const n = nachher.pruefungen[id]
    if (!n) { pruefe(`${v.titel}: noch vorhanden`, false); continue }
    const abweichungen = []
    if (!gleich(v.lernziele, n.lernziele)) abweichungen.push({ was: 'Lernziele', vorher: v.lernziele, nachher: n.lernziele })
    if (!gleich(v.teilnehmende, n.teilnehmende)) abweichungen.push({ was: 'Teilnehmende', vorher: v.teilnehmende, nachher: n.teilnehmende })
    for (const k of new Set([...Object.keys(v.zellen), ...Object.keys(n.zellen)])) {
      if (!gleich(v.zellen[k] ?? [], n.zellen[k] ?? [])) abweichungen.push({ was: k, vorher: v.zellen[k] ?? [], nachher: n.zellen[k] ?? [] })
    }
    if (!gleich(v.kommentare, n.kommentare)) abweichungen.push({ was: 'Kommentare', vorher: v.kommentare, nachher: n.kommentare })
    if (!n.umgestellt && n.lernziele.length > 0) abweichungen.push({ was: 'eigene Kopie', vorher: '-', nachher: 'Prüfung zeigt noch auf Vorlagen-Lernziele' })
    if (abweichungen.length) diffs[v.titel] = abweichungen
    const hinweis = v.verwaisteLernzielIds ? ` (Hinweis: ${v.verwaisteLernzielIds} verwaiste Lernziel-ID(s) aus Altdaten, unverändert)` : ''
    pruefe(v.titel, abweichungen.length === 0,
      abweichungen.length
        ? `${abweichungen.length} Abweichung(en), z. B. ${abweichungen[0].was}: ${JSON.stringify(abweichungen[0].vorher)} → ${JSON.stringify(abweichungen[0].nachher)}${hinweis}`
        : hinweis.trim())
  }
  fs.writeFileSync(path.join(DIR, 'abweichungen.json'), JSON.stringify(diffs, null, 2))

  console.log('\nDatenbank:')
  const z0 = vorher.zahlen
  const z1 = nachher.zahlen
  for (const t of ['dim_klassen', 'dim_schueler', 'dim_faecher', 'fact_pruefungen', 'fact_pruefung_ergebnisse', 'fact_kommentare', 'fact_lernkontrolle_kommentare']) {
    pruefe(`Anzahl ${t} unverändert`, z0[t] === z1[t], `${z0[t]} → ${z1[t]}`)
  }
  pruefe('Anzahl Vorlagen unverändert', vorher.vorlagen === nachher.vorlagen, `${vorher.vorlagen} → ${nachher.vorlagen}`)
  pruefe('Status «nicht bearbeitet» umgestellt', nachher.statusSchemaNeu)
  const integ = qAt(DB, 'PRAGMA integrity_check').map((r) => Object.values(r)[0])
  pruefe('integrity_check', gleich(integ, ['ok']), integ.join(', '))
  const waisen = orphanReport(DB)
  pruefe('keine Fremdschlüssel-Fehler', waisen.fremdschluessel === 0, JSON.stringify(waisen))
  pruefe('keine Vorlagen-Kopien ohne Prüfung', waisen.kopienOhnePruefung === 0)
  pruefe('keine Versuche zu fehlenden Prüfungen', waisen.versucheOhnePruefung === 0)
  pruefe('App ohne Fehlermeldung (1. und 2. Start)', fehler1.length === 0 && fehler2.length === 0, [...fehler1, ...fehler2].join(' / '))
  pruefe('2. Start schreibt nichts (idempotent)', hash1 === inhaltHash(DB))
  const backups = fs.readdirSync(DIR).filter((f) => /^lezio\.vor-.*\.db$/.test(f))
  pruefe('Sicherung(en) neben der DB angelegt', backups.length > 0, backups.join(', '))
  pruefe('Quelle unverändert (Hash)', sha256(source) === quellHash)

  const failed = ergebnisse.filter((e) => !e.ok)
  fs.writeFileSync(path.join(DIR, 'report.json'), JSON.stringify({ datum: new Date().toISOString(), source, ergebnisse }, null, 2))
  console.log(`\n== ${ergebnisse.length - failed.length}/${ergebnisse.length} Checks bestanden`)
  for (const f of failed) console.log(`   FAIL ${f.name}${f.detail ? '  — ' + f.detail : ''}`)
  console.log(`   Details: ${DIR} (vorher.json, nachher.json, abweichungen.json)`)
  process.exitCode = failed.length ? 1 : 0
}

main().catch((e) => {
  console.error('\nABBRUCH:', e.message)
  process.exitCode = 2
})
