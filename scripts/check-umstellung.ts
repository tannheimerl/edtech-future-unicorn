// Selbsttest der Upgrade-Logik (0.2.9 → eigene Vorlagen-Kopien je Prüfung):
// assignLegacyVersuche + planVorlagenUmstellung auf einem nachgebauten
// 0.2.9-Datenstand, einschliesslich Abbruch nach jedem einzelnen Write.
//
//   npx tsx scripts/check-umstellung.ts
//
// Erwartung: Jede Prüfung zeigt nach der Umstellung pro Teilnehmende*r und
// Lernziel dieselbe Versuchsfolge wie in 0.2.9 — auch Test + Nachprüfung aus
// derselben Vorlage, die sich in 0.2.9 die Versuche geteilt haben.
import type { Lernkontrolle, Lernziel, Pruefung, Schueler, Status, Versuch } from '../src/types/domain'
import { assignLegacyVersuche, versucheForPruefung } from '../src/lib/versuche'
import { hasUmstellungsWrites, kopieFuerPruefung, planVorlagenUmstellung } from '../src/lib/vorlagen'

// ── Mini-Datenbank: so wie fetchAllData liest und vorlagen-umstellung schreibt ──

type Row = Omit<Schueler, 'lernzielStatus'>
type Db = {
  lks: Map<string, Lernkontrolle>
  lzs: Map<string, Lernziel>
  status: Map<string, Map<string, Status>>
  schueler: Map<string, Row>
  pruefungen: Map<string, Pruefung>
}

const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x))

const laden = (db: Db) => {
  const students: Schueler[] = [...db.schueler.values()].map((r) => ({
    ...clone(r),
    lernzielStatus: Object.fromEntries(db.status.get(r.id) ?? []),
  }))
  const pruefungen = [...db.pruefungen.values()].map(clone)
  return {
    lernkontrollen: [...db.lks.values()].map(clone),
    lernziele: [...db.lzs.values()].map(clone),
    pruefungen,
    students: assignLegacyVersuche(students, pruefungen),
  }
}

type Write = () => void
const writesFuer = (db: Db, plan: ReturnType<typeof planVorlagenUmstellung>['writes']): Write[] => [
  // Reihenfolge wie actions/vorlagen-umstellung.ts
  ...plan.lernkontrollen.map((lk) => () => { db.lks.set(lk.id, clone(lk)) }),
  ...plan.lernziele.map((lz) => () => { db.lzs.set(lz.id, clone(lz)) }),
  ...plan.students.map((s) => () => {
    const { lernzielStatus: _, ...row } = clone(s) // eslint-disable-line @typescript-eslint/no-unused-vars
    db.schueler.set(s.id, row)
  }),
  ...plan.status.map(({ schuelerId, lernzielId, status }) => () => {
    const m = db.status.get(schuelerId) ?? new Map<string, Status>()
    if (status) m.set(lernzielId, status)
    else m.delete(lernzielId)
    db.status.set(schuelerId, m)
  }),
  ...plan.pruefungen.map((p) => () => { db.pruefungen.set(p.id, clone(p)) }),
]

// Ein App-Start: laden, planen, schreiben — bricht optional nach `abbruchNach` Writes ab.
const start = (db: Db, abbruchNach = Infinity): number => {
  const plan = planVorlagenUmstellung(laden(db))
  const writes = writesFuer(db, plan.writes)
  writes.slice(0, abbruchNach).forEach((w) => w())
  return writes.length
}

// ── Was das Grid zeigt ───────────────────────────────────────────────────────

const lzKey = (lzs: Map<string, Lernziel>, lks: Map<string, Lernkontrolle>, id: string) => {
  const lz = lzs.get(id)!
  return `${lks.get(lz.lernkontrolleId)!.name}|${lz.kategorie}|${lz.label}`
}

// 0.2.9: geteilte Versuchsliste des Lernziels, ohne Versuche der offizielle Status.
// Neu: nur die Versuche dieser Prüfung auf ihrer eigenen Kopie.
const anzeige = (db: Db) => {
  const out: Record<string, (Status | null)[]> = {}
  for (const p of db.pruefungen.values()) {
    for (const sId of p.schuelerIds) {
      const row = db.schueler.get(sId)!
      const status = db.status.get(sId) ?? new Map()
      for (const lzId of p.lernzielIds) {
        const lz = db.lzs.get(lzId)
        if (!lz) continue
        const alle: Versuch[] = row.lernzielVersuche?.[lzId] ?? []
        const kopie = kopieFuerPruefung(db.lks.get(lz.lernkontrolleId)!) === p.id
        const liste = kopie
          ? versucheForPruefung(alle, p.id)
          : alle.filter((v) => !v.pruefungId || v.pruefungId === p.id)
        const folge = liste.length > 0 || kopie
          ? liste.map((v) => v.status ?? null)
          : status.get(lzId) ? [status.get(lzId)!] : []
        out[`${p.name} · ${row.vorname} · ${lzKey(db.lzs, db.lks, lzId)}`] = folge
      }
    }
  }
  return out
}

// ── 0.2.9-Datenstand (wie e2e/fixtures/v029-db.mjs) ──────────────────────────

const v = (date: string, status: Status): Versuch => ({ date, status })

const altdaten = (): Db => {
  const lks: Lernkontrolle[] = [
    { id: 'lk-br', fachId: 'f-ma', name: 'Brüche', typ: 'standard', stufe: [5] },
    { id: 'lk-le', fachId: 'f-de', name: 'Lesen', typ: 'standard', stufe: [5] },
    { id: 'lk-brr', fachId: 'f-ma', name: 'Brüche RILZ', typ: 'rilz', stufe: [5], standardLernkontrolleId: 'lk-br' },
  ]
  const lzs: Lernziel[] = [
    { id: 'g1', lernkontrolleId: 'lk-br', kategorie: 'grundlegend', label: 'Brüche kürzen' },
    { id: 'g2', lernkontrolleId: 'lk-br', kategorie: 'grundlegend', label: 'Brüche addieren' },
    { id: 'a1', lernkontrolleId: 'lk-br', kategorie: 'anspruchsvoll', label: 'Textaufgaben mit Brüchen' },
    { id: 'g3', lernkontrolleId: 'lk-le', kategorie: 'grundlegend', label: 'Text verstehen' },
    { id: 'a2', lernkontrolleId: 'lk-le', kategorie: 'anspruchsvoll', label: 'Text zusammenfassen' },
    { id: 'r1', lernkontrolleId: 'lk-brr', kategorie: 'grundlegend', label: 'Halbe und Viertel erkennen' },
  ]
  const kind = (id: string, klassId: string, vorname: string, rilzFachIds: string[], lernzielVersuche: Record<string, Versuch[]>): Row => ({
    id, klassId, vorname, nachname: 'Test', note: '', competencyStatus: {}, rilzFachIds, lernzielVersuche,
  })
  const kinder: Row[] = [
    kind('s-anna', 'k1', 'Anna', [], { g1: [v('2026-09-10', 'reached')], g2: [v('2026-09-10', 'partially_reached')], a1: [v('2026-09-10', 'not_reached')], g3: [v('2026-10-01', 'reached')] }),
    kind('s-ben', 'k1', 'Ben', [], { g1: [v('2026-09-10', 'not_reached'), v('2026-09-24', 'reached')], g2: [v('2026-09-10', 'partially_reached'), v('2026-09-24', 'reached')] }),
    kind('s-chiara', 'k1', 'Chiara', [], { g1: [v('2026-09-10', 'reached')] }),
    kind('s-lea', 'k1', 'Lea', ['f-ma'], { r1: [v('2026-09-12', 'reached')], g3: [v('2026-10-01', 'partially_reached')] }),
    kind('s-noah', 'k1', 'Noah', [], { g1: [v('2026-09-24', 'reached')] }),
    kind('s-mia', 'k2', 'Mia', [], { g1: [v('2026-09-15', 'reached')] }),
    kind('s-tim', 'k2', 'Tim', [], { g2: [v('2026-09-15', 'not_reached')] }),
  ]
  const status = new Map<string, Map<string, Status>>()
  for (const k of kinder) {
    status.set(k.id, new Map(Object.entries(k.lernzielVersuche!).map(([lz, l]) => [lz, l[l.length - 1].status!])))
  }
  status.get('s-ben')!.set('a1', 'partially_reached') // Status ohne Versuche
  const pr = (id: string, klasseId: string, fachId: string, name: string, datum: string, lernzielIds: string[], schuelerIds: string[], createdAt: string, nurRilz = false): Pruefung => ({
    id, klasseId, fachId, name, datum, lernzielIds, schuelerIds, createdAt, nurRilz,
    typ: 'pruefung_schriftlich', status: 'abgeschlossen',
  })
  const pruefungen = [
    pr('p1', 'k1', 'f-ma', 'Brüche Test', '2026-09-10', ['g1', 'g2', 'a1'], ['s-anna', 's-ben', 's-chiara'], '2026-09-01 10:00:00'),
    pr('p2', 'k1', 'f-ma', 'Brüche Nachprüfung', '2026-09-24', ['g1', 'g2', 'a1'], ['s-ben', 's-noah'], '2026-09-20 10:00:00'),
    pr('p3', 'k1', 'f-de', 'Lesen', '2026-10-01', ['g3', 'a2'], ['s-anna', 's-ben', 's-chiara', 's-lea', 's-noah'], '2026-09-25 10:00:00'),
    pr('p4', 'k1', 'f-ma', 'Brüche RILZ', '2026-09-12', ['r1'], ['s-lea'], '2026-09-02 10:00:00', true),
    pr('p5', 'k2', 'f-ma', 'Brüche 6b', '2026-09-15', ['g1', 'g2'], ['s-mia', 's-tim'], '2026-09-03 10:00:00'),
  ]
  return {
    lks: new Map(lks.map((x) => [x.id, x])),
    lzs: new Map(lzs.map((x) => [x.id, x])),
    status,
    schueler: new Map(kinder.map((x) => [x.id, x])),
    pruefungen: new Map(pruefungen.map((x) => [x.id, x])),
  }
}

// ── Prüfen ───────────────────────────────────────────────────────────────────

let fehler = 0
const pruefe = (name: string, ok: boolean, detail = '') => {
  if (!ok) fehler++
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail ? '\n        ' + detail : ''}`)
}
const diff = (a: Record<string, unknown>, b: Record<string, unknown>) =>
  [...new Set([...Object.keys(a), ...Object.keys(b)])]
    .filter((k) => JSON.stringify(a[k] ?? []) !== JSON.stringify(b[k] ?? []))
    .map((k) => `${k}: ${JSON.stringify(a[k] ?? [])} → ${JSON.stringify(b[k] ?? [])}`)

const erwartet = anzeige(altdaten())
const umgestellt = (db: Db) =>
  [...db.pruefungen.values()].every((p) =>
    p.lernzielIds.every((id) => kopieFuerPruefung(db.lks.get(db.lzs.get(id)!.lernkontrolleId)!) === p.id))

console.log('Umstellung in einem Durchgang')
const db = altdaten()
const anzahlWrites = start(db)
const d = diff(erwartet, anzeige(db))
pruefe('jede Prüfung zeigt dieselben Versuche wie in 0.2.9', d.length === 0, d.join('\n        '))
pruefe('alle Prüfungen haben eigene Kopien', umgestellt(db))
pruefe('Test und Nachprüfung zeigen beide Bens Versuche',
  JSON.stringify(anzeige(db)['Brüche Nachprüfung · Ben · Brüche|grundlegend|Brüche kürzen']) === '["not_reached","reached"]')
pruefe('Status ohne Versuche bleibt sichtbar (Ben, A-Lernziel, in beiden Prüfungen)',
  ['Brüche Test', 'Brüche Nachprüfung'].every((p) =>
    JSON.stringify(anzeige(db)[`${p} · Ben · Brüche|anspruchsvoll|Textaufgaben mit Brüchen`]) === '["partially_reached"]'))
pruefe('Vorlagen bleiben ohne Versuche zurück',
  [...db.schueler.values()].every((s) => ['g1', 'g2', 'a1', 'g3', 'a2', 'r1'].every((lz) => !(s.lernzielVersuche?.[lz]?.length))))
pruefe('Vorlagen ohne Status zurück',
  [...db.status.values()].every((m) => ['g1', 'g2', 'a1', 'g3', 'a2', 'r1'].every((lz) => !m.has(lz))))
pruefe('2. Start plant keine Writes', !hasUmstellungsWrites(planVorlagenUmstellung(laden(db)).writes))

console.log(`Abbruch nach jedem der ${anzahlWrites} Writes, danach normaler Neustart`)
let abbruchFehler = 0
for (let k = 0; k < anzahlWrites; k++) {
  const teil = altdaten()
  start(teil, k)
  start(teil)
  const dk = diff(erwartet, anzeige(teil))
  if (dk.length > 0 || !umgestellt(teil) || hasUmstellungsWrites(planVorlagenUmstellung(laden(teil)).writes)) {
    abbruchFehler++
    if (abbruchFehler <= 3) console.log(`    Abbruch nach ${k} Writes: ${dk.slice(0, 3).join(' | ') || 'nicht vollständig umgestellt / nicht idempotent'}`)
  }
}
pruefe(`jeder Abbruchpunkt endet im selben Ergebnis`, abbruchFehler === 0, `${abbruchFehler} Abbruchpunkte weichen ab`)

console.log('Zwei Abbrüche hintereinander (jede Kombination), danach normaler Neustart')
let doppelFehler = 0
let kombinationen = 0
for (let k = 0; k < anzahlWrites; k++) {
  for (let j = 0; j < anzahlWrites; j++) {
    const teil = altdaten()
    start(teil, k)
    start(teil, j)
    start(teil)
    kombinationen++
    if (diff(erwartet, anzeige(teil)).length > 0 || !umgestellt(teil)
      || hasUmstellungsWrites(planVorlagenUmstellung(laden(teil)).writes)) doppelFehler++
  }
}
pruefe(`alle ${kombinationen} Kombinationen enden im selben Ergebnis`, doppelFehler === 0, `${doppelFehler} weichen ab`)

console.log(fehler === 0 ? '\nAlles grün.' : `\n${fehler} Check(s) fehlgeschlagen.`)
process.exitCode = fehler === 0 ? 0 : 1
