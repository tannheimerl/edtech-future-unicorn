import type { Schueler, Lernkontrolle, Lernziel, Pruefung } from '@/types/domain'
import { pruefungStatus } from '@/lib/versuche'

// RILZ-Regel und Bewertungsstand pro Schüler*in. Prozentwerte und
// Klassenwerte rechnet lib/statistik (siehe SCHEMA.md › Fachregel RILZ).

/**
 * Anspruchsvolle Lernziele werden für RILZ-Schüler:innen im betroffenen
 * Fach übersprungen — sie fließen weder in Bewertung noch Statistik ein.
 */
export const isLZSkipped = (lz: Lernziel, student: Schueler, lernkontrollen: Lernkontrolle[]): boolean => {
  if (lz.kategorie !== 'anspruchsvoll') return false
  if (!student.rilzFachIds?.length) return false
  const lernkontrolle = lernkontrollen.find(t => t.id === lz.lernkontrolleId)
  return !!lernkontrolle && student.rilzFachIds.includes(lernkontrolle.fachId)
}

/**
 * Ist ein/e Schüler:in für eine Lernkontrolle vollständig bewertet — alle
 * relevanten Lernziele (RILZ-übersprungene A-Lernziele ausgenommen, außer bei
 * einer reinen RILZ-Lernkontrolle) haben einen Status.
 */
export const isPruefungStudentBewertet = (
  pruefung: Pick<Pruefung, 'id' | 'lernzielIds' | 'nurRilz'>, student: Schueler, lernziele: Lernziel[], lernkontrollen: Lernkontrolle[],
): boolean => {
  // Nur existierende Lernziele (wie bewertungsZellen): Eine verwaiste ID aus
  // Altdaten (Lernziel früher gelöscht) liesse sich nie bewerten und hielte
  // die Schüler*in sonst für immer auf „nicht bewertet“.
  const applicable = pruefung.lernzielIds.filter((lzId) => {
    const lz = lernziele.find((l) => l.id === lzId)
    return !!lz && !(!pruefung.nurRilz && isLZSkipped(lz, student, lernkontrollen))
  })
  // Nur Versuche dieser Prüfung zählen — Bewertungen anderer Prüfungen mit
  // denselben Lernzielen (gleiche Vorlage) machen sie nicht "bewertet".
  return applicable.every((lzId) => pruefungStatus(student, pruefung.id, lzId) !== undefined)
}
