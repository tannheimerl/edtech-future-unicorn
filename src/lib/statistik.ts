import type { Lernkontrolle, Lernziel, LernzielKategorie, Pruefung, Schueler, Status } from '@/types/domain'
import { weightedPct } from '@/lib/utils'
import { isLZSkipped } from '@/lib/student-kpis'
import { pruefungStatus } from '@/lib/versuche'
import { pruefungLernziele } from '@/lib/pruefungen'

// Basis des Statistik-Tabs: eine Zelle = Prüfung × teilnehmende*r Schüler*in
// × Lernziel, mit dem Status dieser Prüfung (wie im Bewertungs-Grid).
// Es zählen nur abgeschlossene Prüfungen. Ein leeres Feld (`status`
// undefined) bleibt auch nach dem Abschluss "Beurteilung ausstehend durch LP"
// (`offen`): Es zählt in keinem Prozentwert, bis die LP es nachträgt.
// "Nicht bearbeitet" (`not_attempted`) zählt in der Erreichung wie "nicht
// erreicht" (0), wird aber separat gezählt und bestimmt die Bearbeitungsquote.

/** Inhalts-Dimension: wie tief Fach → Prüfung → Lernziel aufgeschlüsselt wird. */
export type StatistikEbene = 'fach' | 'pruefung' | 'lernziel'
/** Personen-Dimension: Klasse aggregiert oder jede*r Schüler*in einzeln. */
export type StatistikPersonen = 'klasse' | 'schueler'
export type StatistikKat = 'all' | LernzielKategorie
/** Dashboard (Grafiken) oder Details (Balkenliste / Tabelle). */
export type StatistikAnsicht = 'dashboard' | 'details'

export type StatCell = {
  pruefungId: string
  fachId: string
  lernzielId: string
  schuelerId: string
  kategorie: LernzielKategorie
  status?: Status
}

export type StatCounts = {
  reached: number
  partial: number
  notReached: number
  /** «Nicht bearbeitet» (Schüler*in) — zählt in `pct` wie nicht erreicht (0). */
  nichtBearbeitet: number
  /** «Beurteilung ausstehend durch LP» (leeres Feld) — in keinem `pct`. */
  offen: number
  /** Anzahl bewerteter Zellen inkl. nicht bearbeitet (Nenner für `pct`). */
  bewertet: number
  /** Erreichung 0–100 über bewertete Zellen; teilweise zählt halb. */
  pct: number
  /** Beurteilte anspruchsvolle Zellen (Nenner der Bearbeitungsquote; ohne ausstehend). */
  aFelder: number
  /** Davon bearbeitet (alles ausser «nicht bearbeitet»). */
  aBearbeitet: number
  /** Bearbeitungsquote 0–100 der A-Lernziele; `null` ohne A-Felder. */
  bearbeitetPct: number | null
}

export type StatFilter = {
  pruefungen: Pruefung[]
  students: Schueler[]
  lernziele: Lernziel[]
  lernkontrollen: Lernkontrolle[]
  fachId: string
  schuelerId: string
  pruefungId: string
  kat: StatistikKat
  /**
   * Nur Felder, die in Klassenwerte eingehen (siehe `zaehltFuerKlasse`): für
   * alles, was die Klasse zusammenfasst — Klassen-Dashboard, Klassen-Listen,
   * Benchmark im Schüler*innen-Dashboard und im Elterngespräch.
   */
  klassenwerte?: boolean
}

/**
 * RILZ-Kinder laufen in ihrem RILZ-Fach parallel zur Klasse (eigene
 * RILZ-Prüfungen, eigene Lernziele) und sind dort nicht mit ihr vergleichbar.
 * In Klassenwerten zählen darum weder RILZ-Prüfungen noch Felder von Kindern in
 * ihrem RILZ-Fach. In anderen Fächern zählen sie normal; einzeln betrachtet
 * (Schüler*in gewählt) bleibt alles sichtbar.
 */
export const zaehltFuerKlasse = (
  p: Pick<Pruefung, 'nurRilz' | 'fachId'>, s: Pick<Schueler, 'rilzFachIds'>,
): boolean => !p.nurRilz && !s.rilzFachIds?.includes(p.fachId)

/**
 * Ob ein Kind für diese Zellen nicht mit der Klasse verglichen werden kann:
 * sobald RILZ-Prüfungen oder sein RILZ-Fach dabei sind. Elterngespräch und
 * Schüler*innen-Dashboard zeigen dann nur die Werte des Kindes.
 */
export const ohneKlassenvergleich = (
  kindCells: StatCell[], student: Pick<Schueler, 'rilzFachIds'>, pruefungen: Pick<Pruefung, 'id' | 'nurRilz' | 'fachId'>[],
): boolean => {
  const byId = new Map(pruefungen.map((p) => [p.id, p]))
  return kindCells.some((c) => {
    const p = byId.get(c.pruefungId)
    return !!p && !zaehltFuerKlasse(p, student)
  })
}

/** Alle Felder (abgeschlossene Prüfung × Teilnehmende × Lernziel) nach Filter und RILZ-Regel. */
const forEachFeld = (
  { pruefungen, students, lernziele, lernkontrollen, fachId, schuelerId, pruefungId, kat, klassenwerte }: StatFilter,
  visit: (p: Pruefung, sId: string, lz: Lernziel, status: Status | undefined) => void,
): void => {
  const studentById = new Map(students.map((s) => [s.id, s]))
  for (const p of pruefungen) {
    if (p.status !== 'abgeschlossen') continue
    if (fachId && p.fachId !== fachId) continue
    if (pruefungId && p.id !== pruefungId) continue
    // Reihenfolge wie in der Vorlage → Zeilen/Spalten folgen ihr automatisch
    const pLernziele = pruefungLernziele(p, lernziele)
    for (const sId of p.schuelerIds) {
      if (schuelerId && sId !== schuelerId) continue
      const student = studentById.get(sId)
      if (!student) continue
      if (klassenwerte && !zaehltFuerKlasse(p, student)) continue
      for (const lz of pLernziele) {
        const lzId = lz.id
        if (kat !== 'all' && lz.kategorie !== kat) continue
        // RILZ-Regel wie in isPruefungStudentBewertet
        if (!p.nurRilz && isLZSkipped(lz, student, lernkontrollen)) continue
        visit(p, sId, lz, pruefungStatus(student, p.id, lzId))
      }
    }
  }
}

export const collectStatCells = (filter: StatFilter): StatCell[] => {
  const cells: StatCell[] = []
  forEachFeld(filter, (p, sId, lz, status) => {
    cells.push({
      pruefungId: p.id,
      fachId: p.fachId,
      lernzielId: lz.id,
      schuelerId: sId,
      kategorie: lz.kategorie,
      status,
    })
  })
  return cells
}

export const countCells = (cells: StatCell[]): StatCounts => {
  let reached = 0
  let partial = 0
  let notReached = 0
  let nichtBearbeitet = 0
  let offen = 0
  let aFelder = 0
  let aNichtBearbeitet = 0
  for (const c of cells) {
    if (c.status === 'reached') reached++
    else if (c.status === 'partially_reached') partial++
    else if (c.status === 'not_reached') notReached++
    else if (c.status === 'not_attempted') nichtBearbeitet++
    else offen++
    // Bearbeitungsquote nur über beurteilte A-Felder — ausstehend ist unbekannt.
    if (c.kategorie === 'anspruchsvoll' && c.status !== undefined) {
      aFelder++
      if (c.status === 'not_attempted') aNichtBearbeitet++
    }
  }
  // «Nicht bearbeitet» zählt wie «nicht erreicht»: im Nenner, 0 Punkte.
  const bewertet = reached + partial + notReached + nichtBearbeitet
  const aBearbeitet = aFelder - aNichtBearbeitet
  return {
    reached, partial, notReached, nichtBearbeitet, offen, bewertet,
    pct: weightedPct(reached, partial, bewertet),
    aFelder, aBearbeitet,
    bearbeitetPct: aFelder > 0 ? Math.round((aBearbeitet / aFelder) * 100) : null,
  }
}

/** Gruppiert Zellen nach einem Schlüssel; die Reihenfolge folgt dem ersten Auftreten. */
export const groupCells = (
  cells: StatCell[],
  key: 'fachId' | 'pruefungId' | 'lernzielId' | 'schuelerId',
): Map<string, StatCell[]> => {
  const groups = new Map<string, StatCell[]>()
  for (const c of cells) {
    const list = groups.get(c[key])
    if (list) list.push(c)
    else groups.set(c[key], [c])
  }
  return groups
}

/** Spalte der Schüler*innen-Tabelle; Felder je nach Ebene gesetzt. */
export type StatColumn = {
  key: string
  fachId: string
  pruefungId?: string
  lernzielId?: string
}

/** Schlüssel einer Zelle auf der gewählten Ebene (Lernziele pro Prüfung). */
export const columnKeyOf = (cell: StatCell, ebene: StatistikEbene): string =>
  ebene === 'fach' ? cell.fachId : ebene === 'pruefung' ? cell.pruefungId : `${cell.pruefungId}:${cell.lernzielId}`

/**
 * Spalten in der Reihenfolge des ersten Auftretens, nach Fach gebündelt
 * (`fachOrder` = Reihenfolge der Fächer), damit Kopfzeilen per colSpan
 * zusammenhängen.
 */
export const statColumns = (cells: StatCell[], ebene: StatistikEbene, fachOrder: string[]): StatColumn[] => {
  const seen = new Map<string, StatColumn>()
  for (const c of cells) {
    const key = columnKeyOf(c, ebene)
    if (seen.has(key)) continue
    seen.set(key, {
      key,
      fachId: c.fachId,
      pruefungId: ebene === 'fach' ? undefined : c.pruefungId,
      lernzielId: ebene === 'lernziel' ? c.lernzielId : undefined,
    })
  }
  // stabile Sortierung: innerhalb eines Fachs bleibt die Auftretens-Reihenfolge
  return [...seen.values()].sort((a, b) => fachOrder.indexOf(a.fachId) - fachOrder.indexOf(b.fachId))
}

/** Rechenweg für das Erklär-Popover, z. B. "(18 + 4 × ½) / 24 = 83 %". */
export const pctFormel = (c: StatCounts): string =>
  c.bewertet === 0
    ? 'Noch nichts bewertet'
    : `(${c.reached}${c.partial > 0 ? ` + ${c.partial} × ½` : ''}) / ${c.bewertet} = ${c.pct} %` +
      (c.nichtBearbeitet > 0 ? ` (inkl. ${c.nichtBearbeitet} nicht bearbeitet)` : '')

// ── Dashboard ────────────────────────────────────────────────────────────────
// Klassenschnitt = Mittelwert der Schüler*innen-Prozente (jedes Kind zählt
// gleich, nur Kinder mit mindestens einer Bewertung) — nicht die gepoolten
// Zellen, damit Kinder mit vielen Lernzielen den Schnitt nicht dominieren.

const mean = (values: number[]): number | null =>
  values.length === 0 ? null : Math.round(values.reduce((a, b) => a + b, 0) / values.length)

/** Zählung pro Schüler*in. */
export const countsProSchueler = (cells: StatCell[]): Map<string, StatCounts> =>
  new Map([...groupCells(cells, 'schuelerId')].map(([id, c]) => [id, countCells(c)]))

/** Klassenschnitt in % oder `null`, wenn noch niemand bewertet ist. */
export const klassenSchnitt = (cells: StatCell[]): number | null =>
  mean([...countsProSchueler(cells).values()].filter((c) => c.bewertet > 0).map((c) => c.pct))

/**
 * Bearbeitungsquote der A-Lernziele als Klassenwert: Mittel der Quoten aller
 * Kinder mit A-Feldern (jedes Kind zählt gleich, wie beim Klassenschnitt).
 */
export const bearbeitungsSchnitt = (cells: StatCell[]): number | null =>
  mean([...countsProSchueler(cells).values()].flatMap((c) => (c.bearbeitetPct === null ? [] : [c.bearbeitetPct])))

/** Kinder mit A-Feldern, tiefste Bearbeitungsquote zuerst. */
export const schuelerNachBearbeitung = (cells: StatCell[]): { schuelerId: string; counts: StatCounts }[] =>
  [...countsProSchueler(cells)]
    .filter(([, c]) => c.aFelder > 0)
    .map(([schuelerId, counts]) => ({ schuelerId, counts }))
    .sort((a, b) => (a.counts.bearbeitetPct ?? 0) - (b.counts.bearbeitetPct ?? 0))

/** Klassenschnitt pro Fach / Prüfung / Lernziel, in der Reihenfolge des ersten Auftretens. */
export const schnittNach = (
  cells: StatCell[],
  key: 'fachId' | 'pruefungId' | 'lernzielId',
): { id: string; schnitt: number | null; counts: StatCounts }[] =>
  [...groupCells(cells, key)].map(([id, c]) => ({ id, schnitt: klassenSchnitt(c), counts: countCells(c) }))

export type VerteilungsBand = { label: string; min: number; count: number }

/** Anzahl Schüler*innen pro Erreichungs-Band (Bänder folgen den 25/75-Schwellen). */
export const verteilung = (cells: StatCell[]): VerteilungsBand[] => {
  const bands: VerteilungsBand[] = [
    { label: '0–24 %', min: 0, count: 0 },
    { label: '25–49 %', min: 25, count: 0 },
    { label: '50–74 %', min: 50, count: 0 },
    { label: '75–100 %', min: 75, count: 0 },
  ]
  for (const c of countsProSchueler(cells).values()) {
    if (c.bewertet === 0) continue
    const band = [...bands].reverse().find((b) => c.pct >= b.min)
    if (band) band.count++
  }
  return bands
}

/** Klassenzellen auf die Prüfungen einschränken, an denen das Kind teilgenommen hat. */
export const benchmarkCells = (klasseCells: StatCell[], kindCells: StatCell[]): StatCell[] => {
  const ids = new Set(kindCells.map((c) => c.pruefungId))
  return klasseCells.filter((c) => ids.has(c.pruefungId))
}

export type DashboardKpi = {
  key: 'gesamt' | 'grundlegend' | 'anspruchsvoll' | 'offen' | 'bearbeitet'
  label: string
  /** Wert des Kindes bzw. der Klasse; `null` = keine Daten. */
  wert: number | null
  /** Klassenschnitt als Benchmark (nur in der Schüler*innen-Ansicht). */
  schnitt?: number | null
  einheit: '%' | ''
  /** Für "offen" ist weniger besser. */
  hoeherBesser: boolean
  /** `neutral`: keine Erreichung → nicht nach 25/75 rot/grün einfärben. */
  skala?: 'erreichung' | 'neutral'
}

/** Bearbeitungsquote der A-Lernziele (gepoolt über die Zellen). */
const bearbeitetOrNull = (cells: StatCell[]): number | null => countCells(cells).bearbeitetPct

const pctOrNull = (cells: StatCell[]): number | null => {
  const c = countCells(cells)
  return c.bewertet > 0 ? c.pct : null
}

const byKat = (cells: StatCell[], kat: LernzielKategorie) => cells.filter((c) => c.kategorie === kat)

/** Bewertet, aber (noch) nicht vollständig erreicht. */
const nichtErreicht = (c: StatCounts) => c.partial + c.notReached

// Der Bewertungsstand (Arbeitsstand der Lehrperson) steht im Beurteilungs-Tab.
export const klassenKpis = (cells: StatCell[]): DashboardKpi[] => [
  { key: 'gesamt', label: 'Klassenschnitt', wert: klassenSchnitt(cells), einheit: '%', hoeherBesser: true },
  { key: 'grundlegend', label: 'Grundlegend Ø', wert: klassenSchnitt(byKat(cells, 'grundlegend')), einheit: '%', hoeherBesser: true },
  { key: 'anspruchsvoll', label: 'Anspruchsvoll Ø', wert: klassenSchnitt(byKat(cells, 'anspruchsvoll')), einheit: '%', hoeherBesser: true },
  { key: 'bearbeitet', label: 'A-Lernziele bearbeitet Ø', wert: bearbeitungsSchnitt(cells), einheit: '%', hoeherBesser: true, skala: 'neutral' },
]

/** `ohneVergleich`: ohne „Klasse Ø“ (siehe `ohneKlassenvergleich`) — `schnitt` bleibt undefined. */
export const schuelerKpis = (kindCells: StatCell[], klasseCells: StatCell[], ohneVergleich = false): DashboardKpi[] => {
  const kpis = schuelerKpisMitSchnitt(kindCells, klasseCells)
  return ohneVergleich ? kpis.map((k) => ({ ...k, schnitt: undefined })) : kpis
}

const schuelerKpisMitSchnitt = (kindCells: StatCell[], klasseCells: StatCell[]): DashboardKpi[] => {
  const bench = benchmarkCells(klasseCells, kindCells)
  const kind = countCells(kindCells)
  return [
    { key: 'gesamt', label: 'Gesamt', wert: pctOrNull(kindCells), schnitt: klassenSchnitt(bench), einheit: '%', hoeherBesser: true },
    {
      key: 'grundlegend',
      label: 'Grundlegend',
      wert: pctOrNull(byKat(kindCells, 'grundlegend')),
      schnitt: klassenSchnitt(byKat(bench, 'grundlegend')),
      einheit: '%',
      hoeherBesser: true,
    },
    {
      key: 'anspruchsvoll',
      label: 'Anspruchsvoll',
      wert: pctOrNull(byKat(kindCells, 'anspruchsvoll')),
      schnitt: klassenSchnitt(byKat(bench, 'anspruchsvoll')),
      einheit: '%',
      hoeherBesser: true,
    },
    {
      key: 'bearbeitet',
      label: 'A-Lernziele bearbeitet',
      wert: bearbeitetOrNull(kindCells),
      schnitt: bearbeitungsSchnitt(bench),
      einheit: '%',
      hoeherBesser: true,
      skala: 'neutral',
    },
    {
      key: 'offen',
      label: 'Noch nicht erreicht',
      wert: kind.bewertet > 0 ? nichtErreicht(kind) : null,
      schnitt: mean(
        [...countsProSchueler(bench).values()].filter((c) => c.bewertet > 0).map(nichtErreicht),
      ),
      einheit: '',
      hoeherBesser: false,
    },
  ]
}

export type VergleichsZeile = { id: string; kind: number | null; schnitt: number | null }

/** Kind vs. Klassenschnitt pro Fach bzw. Prüfung. */
export const vergleichNach = (
  kindCells: StatCell[],
  klasseCells: StatCell[],
  key: 'fachId' | 'pruefungId',
): VergleichsZeile[] => {
  const bench = groupCells(benchmarkCells(klasseCells, kindCells), key)
  return [...groupCells(kindCells, key)].map(([id, c]) => ({
    id,
    kind: pctOrNull(c),
    schnitt: klassenSchnitt(bench.get(id) ?? []),
  }))
}

export type LernzielVergleich = {
  pruefungId: string
  lernzielId: string
  kategorie: LernzielKategorie
  kind: number
  /** `null` nur ohne Klassenvergleich (`ohneVergleich`). */
  schnitt: number | null
  /** Vorsprung gegenüber der Klasse; ohne Klassenvergleich der Wert des Kindes. */
  diff: number
}

/**
 * Stärken (Kind ≥ 75 %, grösster Vorsprung zuerst) und Lücken (Kind < 75 %,
 * grösster Rückstand zuerst) pro Lernziel einer Prüfung, je max. `n`.
 * `ohneVergleich` (RILZ, siehe `ohneKlassenvergleich`): nur nach dem Wert des
 * Kindes sortiert, ohne Klassenschnitt.
 */
export const staerkenLuecken = (
  kindCells: StatCell[],
  klasseCells: StatCell[],
  n = 5,
  ohneVergleich = false,
): { staerken: LernzielVergleich[]; luecken: LernzielVergleich[] } => {
  const bench = groupCells(
    benchmarkCells(klasseCells, kindCells).map((c) => ({ ...c, lernzielId: columnKeyOf(c, 'lernziel') })),
    'lernzielId',
  )
  const rows: LernzielVergleich[] = []
  for (const c of kindCells) {
    const kind = pctOrNull([c])
    if (kind === null) continue
    const base = { pruefungId: c.pruefungId, lernzielId: c.lernzielId, kategorie: c.kategorie, kind }
    if (ohneVergleich) {
      rows.push({ ...base, schnitt: null, diff: kind })
      continue
    }
    const schnitt = klassenSchnitt(bench.get(columnKeyOf(c, 'lernziel')) ?? [])
    if (schnitt === null) continue
    rows.push({ ...base, schnitt, diff: kind - schnitt })
  }
  return {
    staerken: rows.filter((r) => r.kind >= 75).sort((a, b) => b.diff - a.diff).slice(0, n),
    luecken: rows.filter((r) => r.kind < 75).sort((a, b) => a.diff - b.diff).slice(0, n),
  }
}

export type LernzielSchwierigkeit = {
  /** `pruefungId:lernzielId` (Lernziel pro Prüfung, wie `columnKeyOf`). */
  key: string
  pruefungId: string
  lernzielId: string
  fachId: string
  kategorie: LernzielKategorie
  /** Eine bewertete Zelle = ein Kind; `notReached` = Kinder ohne Erfolg. */
  counts: StatCounts
}

/** Lernziele (pro Prüfung) mit der tiefsten Erreichung der Klasse zuerst. */
export const schwierigsteLernziele = (cells: StatCell[], n = 5): LernzielSchwierigkeit[] => {
  const groups = new Map<string, StatCell[]>()
  for (const c of cells) {
    const key = columnKeyOf(c, 'lernziel')
    const list = groups.get(key)
    if (list) list.push(c)
    else groups.set(key, [c])
  }
  return [...groups]
    .map(([key, list]) => ({
      key,
      pruefungId: list[0].pruefungId,
      lernzielId: list[0].lernzielId,
      fachId: list[0].fachId,
      kategorie: list[0].kategorie,
      counts: countCells(list),
    }))
    .filter((r) => r.counts.bewertet > 0)
    .sort((a, b) => a.counts.pct - b.counts.pct || b.counts.notReached - a.counts.notReached)
    .slice(0, n)
}

/** Bewertete Schüler*innen, tiefste Erreichung zuerst. */
export const schuelerNachErreichung = (cells: StatCell[]): { schuelerId: string; counts: StatCounts }[] =>
  [...countsProSchueler(cells)]
    .filter(([, c]) => c.bewertet > 0)
    .map(([schuelerId, counts]) => ({ schuelerId, counts }))
    .sort((a, b) => a.counts.pct - b.counts.pct)
