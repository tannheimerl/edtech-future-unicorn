import type { Pruefung, Schueler, Status, Versuch } from '@/types/domain'

// Versuche werden pro Schüler × Lernziel gespeichert, aber jeweils mit der
// Prüfung getaggt, in der sie erfasst wurden. So startet jede Prüfung leer —
// auch wenn mehrere Prüfungen aus derselben Vorlage dieselben Lernziele haben.
// Der "offizielle" lernzielStatus ist der letzte Versuch über alle Prüfungen.

export const versucheForPruefung = (all: Versuch[] | undefined, pruefungId: string): Versuch[] =>
  (all ?? []).filter((v) => v.pruefungId === pruefungId)

export const lastStatus = (list: Versuch[]): Status | undefined => list[list.length - 1]?.status

/** Status eines Lernziels innerhalb einer Prüfung (letzter Versuch dieser Prüfung). */
export const pruefungStatus = (student: Schueler, pruefungId: string, lzId: string): Status | undefined =>
  lastStatus(versucheForPruefung(student.lernzielVersuche?.[lzId], pruefungId))

/**
 * Ersetzt die Versuche einer Prüfung und lässt die anderer Prüfungen stehen.
 * Stabil nach Datum sortiert; bei gleichem Datum steht die eben bearbeitete
 * Prüfung hinten und bestimmt damit den offiziellen Status.
 */
export const mergePruefungVersuche = (all: Versuch[] | undefined, pruefungId: string, next: Versuch[]): Versuch[] =>
  [
    ...(all ?? []).filter((v) => v.pruefungId !== pruefungId),
    ...next.map((v) => ({ ...v, pruefungId })),
  ].sort((a, b) => a.date.localeCompare(b.date))

/**
 * Status für einen Bericht zu einer Prüfung: Teilnehmende → Stand dieser
 * Prüfung (wie im Grid); alle anderen → offizieller Gesamtstand (wie bisher).
 */
export const pruefungBerichtStatus = (
  student: Schueler, pruefung: Pick<Pruefung, 'id' | 'schuelerIds'>, lzId: string,
): Status | undefined =>
  pruefung.schuelerIds.includes(student.id)
    ? pruefungStatus(student, pruefung.id, lzId)
    : student.lernzielStatus[lzId]

/**
 * Altdaten (vor pruefungId): Versuche ohne pruefungId werden der ältesten
 * Prüfung der Klasse zugeordnet, die Lernziel und Schüler*in enthält — dort
 * sieht alles aus wie bisher, neuere Prüfungen derselben Vorlage sind leer.
 * Gab es nur einen Status ohne Versuche (frühe Versionen), wird daraus ein
 * Versuch dieser Prüfung, damit die Zelle nicht plötzlich leer erscheint.
 * Ohne passende Prüfung bleibt alles unverändert (zählt weiter für den Status).
 * Läuft bei jedem Laden; persistiert wird beim nächsten Speichern der/des Schüler*in.
 */
export const assignLegacyVersuche = (students: Schueler[], pruefungen: Pruefung[]): Schueler[] => {
  const sorted = [...pruefungen].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  return students.map((s) => {
    const versuche = s.lernzielVersuche ?? {}
    const lzIds = new Set([...Object.keys(versuche), ...Object.keys(s.lernzielStatus)])
    let changed = false
    const lernzielVersuche: Record<string, Versuch[]> = { ...versuche }
    for (const lzId of lzIds) {
      const list = versuche[lzId] ?? []
      const needsTag = list.some((v) => !v.pruefungId)
      const statusOnly = list.length === 0 && s.lernzielStatus[lzId] !== undefined
      if (!needsTag && !statusOnly) continue
      const owner = sorted.find(
        (p) => p.klasseId === s.klassId && p.lernzielIds.includes(lzId) && p.schuelerIds.includes(s.id)
      )
      if (!owner) continue
      changed = true
      lernzielVersuche[lzId] = statusOnly
        ? [{ date: owner.datum, status: s.lernzielStatus[lzId], pruefungId: owner.id }]
        : list.map((v) => (v.pruefungId ? v : { ...v, pruefungId: owner.id }))
    }
    return changed ? { ...s, lernzielVersuche } : s
  })
}

/** Anzahl Lernziele ohne Status in dieser Prüfung — im Bericht blieben sie leer. */
export const offeneLernziele = (
  student: Schueler, pruefung: Pick<Pruefung, 'id' | 'schuelerIds'>, lzIds: string[],
): number => lzIds.filter((lzId) => pruefungBerichtStatus(student, pruefung, lzId) === undefined).length
