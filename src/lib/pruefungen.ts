import type { Lernkontrolle, Lernziel, LernzielKategorie, Pruefung, PruefungErgebnis, PruefungTyp, Schueler } from '@/types/domain'
import { PRUEFUNG_TYP_GRUPPEN } from '@/types/domain'
import { isLZSkipped, isPruefungStudentBewertet } from '@/lib/student-kpis'
import { pruefungStatus } from '@/lib/versuche'

const TYP_LABELS = new Map<PruefungTyp, string>(
  PRUEFUNG_TYP_GRUPPEN.flatMap((g) => g.optionen.map((o) => [o.value, o.label] as const))
)

export const pruefungTypLabel = (typ: PruefungTyp): string => TYP_LABELS.get(typ) ?? typ

/** Stabil: grundlegende vor anspruchsvollen Lernzielen, sonst Eingabe-Reihenfolge. */
export const sortLernziele = <T extends Pick<Lernziel, 'kategorie'>>(lzs: T[]): T[] => [
  ...lzs.filter((lz) => lz.kategorie === 'grundlegend'),
  ...lzs.filter((lz) => lz.kategorie !== 'grundlegend'),
]

/**
 * Lernziele einer Prüfung in der Reihenfolge der Vorlage: nach Lernkontrolle
 * (erstes Auftreten), darin G vor A, jeweils in Anlage-Reihenfolge des
 * `lernziele`-Arrays. `pruefung.lernzielIds` bestimmt nur, *welche* dazugehören
 * — die gespeicherte Reihenfolge (Klick-Reihenfolge der Auswahl) zählt nicht.
 */
export const pruefungLernziele = (
  pruefung: Pick<Pruefung, 'lernzielIds'>,
  lernziele: Lernziel[],
): Lernziel[] => {
  const ids = new Set(pruefung.lernzielIds)
  const byLk = new Map<string, Lernziel[]>()
  for (const lz of lernziele) {
    if (!ids.has(lz.id)) continue
    const list = byLk.get(lz.lernkontrolleId)
    if (list) list.push(lz)
    else byLk.set(lz.lernkontrolleId, [lz])
  }
  return [...byLk.values()].flatMap(sortLernziele)
}

export type PruefungFortschritt = {
  /** Teilnehmende, die für diese Prüfung vollständig bewertet sind. */
  bewertet: number
  /** Anzahl Teilnehmende. */
  total: number
  /** Anteil vollständig bewerteter Teilnehmender (0–100, gerundet). */
  pct: number
}

export const pruefungFortschritt = (
  pruefung: Pruefung, students: Schueler[], lernziele: Lernziel[], lernkontrollen: Lernkontrolle[],
): PruefungFortschritt => {
  const teilnehmende = students.filter((s) => pruefung.schuelerIds.includes(s.id))
  const bewertet = teilnehmende.filter((s) =>
    isPruefungStudentBewertet(pruefung, s, lernziele, lernkontrollen)
  ).length

  return {
    bewertet,
    total: teilnehmende.length,
    pct: teilnehmende.length > 0 ? Math.round((bewertet / teilnehmende.length) * 100) : 0,
  }
}

export type BewertungsZellen = {
  /** Felder (Teilnehmende × Lernziele, RILZ-Regel wie in der Statistik). */
  total: number
  /** Felder mit Status in dieser Prüfung. */
  bewertet: number
  /** Leere anspruchsvolle Felder (Beurteilung ausstehend). */
  leerA: number
  /** Leere grundlegende Felder (Beurteilung ausstehend). */
  leerG: number
  /** Alle leeren Felder — bleiben auch nach dem Abschluss „Beurteilung ausstehend“. */
  leereFelder: { schuelerId: string; lernzielId: string; kategorie: LernzielKategorie }[]
}

/** Bewertungsstand einer Prüfung auf Feld-Ebene (für Abschliessen-Dialog und KPI). */
export const bewertungsZellen = (
  pruefung: Pruefung, students: Schueler[], lernziele: Lernziel[], lernkontrollen: Lernkontrolle[],
): BewertungsZellen => {
  const result: BewertungsZellen = { total: 0, bewertet: 0, leerA: 0, leerG: 0, leereFelder: [] }
  const pLernziele = pruefungLernziele(pruefung, lernziele)
  for (const s of students) {
    if (!pruefung.schuelerIds.includes(s.id)) continue
    for (const lz of pLernziele) {
      if (!pruefung.nurRilz && isLZSkipped(lz, s, lernkontrollen)) continue
      result.total++
      if (pruefungStatus(s, pruefung.id, lz.id) !== undefined) {
        result.bewertet++
        continue
      }
      if (lz.kategorie === 'anspruchsvoll') result.leerA++
      else result.leerG++
      result.leereFelder.push({ schuelerId: s.id, lernzielId: lz.id, kategorie: lz.kategorie })
    }
  }
  return result
}

export type PruefungDringlichkeit = 'zuBeurteilen' | 'geplant' | 'abgeschlossen'

export const pruefungDringlichkeit = (p: Pruefung, today: string): PruefungDringlichkeit =>
  p.status === 'abgeschlossen' ? 'abgeschlossen' : p.datum <= today ? 'zuBeurteilen' : 'geplant'

/**
 * Teilt Prüfungen nach Handlungsbedarf auf:
 * - zuBeurteilen: laufend und fällig (älteste zuerst — am längsten offen)
 * - geplant: laufend, Fälligkeit in der Zukunft (nächste zuerst)
 * - abgeschlossen: neueste zuerst
 */
export const groupPruefungenByDringlichkeit = (
  pruefungen: Pruefung[], today: string,
): Record<PruefungDringlichkeit, Pruefung[]> => {
  const groups: Record<PruefungDringlichkeit, Pruefung[]> = { zuBeurteilen: [], geplant: [], abgeschlossen: [] }
  for (const p of pruefungen) groups[pruefungDringlichkeit(p, today)].push(p)
  groups.zuBeurteilen.sort((a, b) => a.datum.localeCompare(b.datum))
  groups.geplant.sort((a, b) => a.datum.localeCompare(b.datum))
  groups.abgeschlossen.sort((a, b) => b.datum.localeCompare(a.datum))
  return groups
}

/**
 * Gespeicherte lernzielIds ohne existierendes Lernziel. Seit Lernkontrollen
 * eigene Kopien ihrer Vorlage haben, entsteht das nicht mehr — betroffen sind
 * Altdaten, deren Vorlage gelöscht wurde, bevor sie umgestellt werden konnten.
 */
export const verwaisteLernzielIds = (
  pruefung: Pick<Pruefung, 'lernzielIds'>, lernziele: Lernziel[],
): string[] => {
  const ids = new Set(lernziele.map((l) => l.id))
  return pruefung.lernzielIds.filter((id) => !ids.has(id))
}

/** Ergebnis (Kommentar etc.) einer Schüler*in in einer Prüfung — höchstens eines pro Paar. */
export const ergebnisFor = (
  ergebnisse: PruefungErgebnis[], pruefungId: string, schuelerId: string,
): PruefungErgebnis | undefined =>
  ergebnisse.find((e) => e.pruefungId === pruefungId && e.schuelerId === schuelerId)

/**
 * Vollständiger Upsert-Datensatz auf Basis des bestehenden Ergebnisses — Felder,
 * die der Aufrufer nicht ändert, bleiben erhalten. Genutzt vom Grid-Kommentar und
 * vom Elternbericht-Kommentar (beide schreiben `kommentar` desselben Ergebnisses).
 */
export const buildUpsertBase = (
  id: string, pruefungId: string, schuelerId: string, ergebnis: PruefungErgebnis | undefined,
): Omit<PruefungErgebnis, 'createdAt'> => ({
  id,
  pruefungId,
  schuelerId,
  anzahlVersuche: ergebnis?.anzahlVersuche ?? 1,
  zweiterVersuchAusstehend: ergebnis?.zweiterVersuchAusstehend ?? false,
  abgeschlossen: ergebnis?.abgeschlossen ?? false,
  versuchSnapshots: ergebnis?.versuchSnapshots ?? [],
  status: ergebnis?.status,
  kommentar: ergebnis?.kommentar,
})
