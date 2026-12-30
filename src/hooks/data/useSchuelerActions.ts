import { useCallback } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import type {
  AssessmentKommentar, Schueler, Status, Versuch,
} from '@/types/domain'
import { SEED_COMPETENCIES } from '@/types/domain'
import {
  dbSaveSchueler, dbDeleteSchueler,
  dbSaveLernzielStatus, dbDeleteLernzielStatus,
} from '@/actions/db-write'
import { notifyDbError } from '@/lib/toast'
import { versucheForPruefung, mergePruefungVersuche, lastStatus as lastVersuchStatus } from '@/lib/versuche'

export function useSchuelerActions(
  students: Schueler[],
  setStudents: Dispatch<SetStateAction<Schueler[]>>,
  setKommentare: Dispatch<SetStateAction<AssessmentKommentar[]>>,
) {
  const getStudent = useCallback(
    (id: string) => students.find((s) => s.id === id),
    [students]
  )
  const getStudentsForClass = useCallback(
    (klassId: string) => students.filter((s) => s.klassId === klassId),
    [students]
  )
  const getVersuche = useCallback(
    (student: Schueler, lernzielId: string): Versuch[] =>
      student.lernzielVersuche?.[lernzielId] ?? [],
    []
  )

  const createStudent = useCallback((
    klassId: string,
    vorname: string,
    nachname: string,
    patch?: Partial<Pick<Schueler, 'bvsa' | 'rilzFachIds'>>,
  ) => {
    const competencyStatus = Object.fromEntries(
      SEED_COMPETENCIES.map((c) => [c.id, 'not_reached' as Status])
    )
    const newStudent: Schueler = {
      id: crypto.randomUUID(), klassId, vorname, nachname, note: '',
      competencyStatus, lernzielStatus: {}, rilzFachIds: [], lernzielVersuche: {},
      ...patch,
    }
    setStudents((prev) => [...prev, newStudent])
    dbSaveSchueler(newStudent).catch(notifyDbError)
  }, [setStudents])

  const updateStudent = useCallback(
    (id: string, patch: Partial<Pick<Schueler, 'vorname' | 'nachname' | 'note'>>) => {
      setStudents((prev) =>
        prev.map((s) => {
          if (s.id !== id) return s
          const updated = { ...s, ...patch }
          dbSaveSchueler(updated).catch(notifyDbError)
          return updated
        })
      )
    },
    [setStudents]
  )

  const deleteStudent = useCallback((id: string) => {
    setStudents((prev) => prev.filter((s) => s.id !== id))
    setKommentare((prev) => prev.filter((k) => k.studentId !== id))
    dbDeleteSchueler(id).catch(notifyDbError)
  }, [setStudents, setKommentare])

  const setRilzFach = useCallback((studentId: string, fachId: string, enabled: boolean) => {
    setStudents((prev) =>
      prev.map((s) => {
        if (s.id !== studentId) return s
        const current = s.rilzFachIds ?? []
        const rilzFachIds = enabled
          ? current.includes(fachId) ? current : [...current, fachId]
          : current.filter((id) => id !== fachId)
        const updated = { ...s, rilzFachIds }
        dbSaveSchueler(updated).catch(notifyDbError)
        return updated
      })
    )
  }, [setStudents])

  const setBvsa = useCallback((studentId: string, enabled: boolean) => {
    setStudents((prev) =>
      prev.map((s) => {
        if (s.id !== studentId) return s
        const updated = { ...s, bvsa: enabled }
        dbSaveSchueler(updated).catch(notifyDbError)
        return updated
      })
    )
  }, [setStudents])

  const updateLernzielStatus = useCallback(
    (studentId: string, lernzielId: string, status: Status | undefined) => {
      setStudents((prev) =>
        prev.map((s) => {
          if (s.id !== studentId) return s
          if (status === undefined) {
            const { [lernzielId]: _, ...rest } = s.lernzielStatus
            dbDeleteLernzielStatus(studentId, lernzielId).catch(notifyDbError)
            return { ...s, lernzielStatus: rest }
          }
          dbSaveLernzielStatus(studentId, lernzielId, status).catch(notifyDbError)
          return { ...s, lernzielStatus: { ...s.lernzielStatus, [lernzielId]: status } }
        })
      )
    },
    [setStudents]
  )

  // Ersetzt die Versuche eines Lernziels innerhalb einer Prüfung (die anderer
  // Prüfungen bleiben stehen) und hält lernzielStatus (der "offizielle" Stand
  // für Analytics/Berichte) auf dem Status des letzten Versuchs insgesamt.
  const setPruefungVersuche = useCallback(
    (studentId: string, pruefungId: string, lernzielId: string, versuche: Versuch[]) => {
      setStudents((prev) =>
        prev.map((s) => {
          if (s.id !== studentId) return s
          const existing = s.lernzielVersuche?.[lernzielId]
          // Nichts zu löschen → kein Write (sonst ginge ein Status ohne Versuche verloren).
          if (versuche.length === 0 && versucheForPruefung(existing, pruefungId).length === 0) return s
          const merged = mergePruefungVersuche(existing, pruefungId, versuche)
          const updated: Schueler = {
            ...s,
            lernzielVersuche: { ...s.lernzielVersuche, [lernzielId]: merged },
          }
          const lastStatus = lastVersuchStatus(merged)
          if (lastStatus === undefined) {
            const { [lernzielId]: _, ...rest } = updated.lernzielStatus
            updated.lernzielStatus = rest
            dbDeleteLernzielStatus(studentId, lernzielId).catch(notifyDbError)
          } else {
            updated.lernzielStatus = { ...updated.lernzielStatus, [lernzielId]: lastStatus }
            dbSaveLernzielStatus(studentId, lernzielId, lastStatus).catch(notifyDbError)
          }
          dbSaveSchueler(updated).catch(notifyDbError)
          return updated
        })
      )
    },
    [setStudents]
  )

  // Räumt nach dem Löschen einer Prüfung bzw. von Lernzielen deren Versuche aus
  // dem JSON der Schüler*innen (sonst blieben sie dort als Waisen liegen) und
  // den Status gelöschter Lernziele aus dem State (die DB räumt ihn per
  // Cascade). Geschrieben wird nur, wer sich ändert; der Status wird nie
  // geschrieben — die betroffenen Lernziele existieren nicht mehr.
  const entferneVersuche = useCallback(
    ({ pruefungId, lernzielIds }: { pruefungId?: string; lernzielIds?: Set<string> }) => {
      const betroffen = (lzId: string, v: Versuch) =>
        (pruefungId !== undefined && v.pruefungId === pruefungId) || !!lernzielIds?.has(lzId)
      setStudents((prev) =>
        prev.map((s) => {
          let changed = false
          const lernzielVersuche: Record<string, Versuch[]> = {}
          for (const [lzId, list] of Object.entries(s.lernzielVersuche ?? {})) {
            const rest = list.filter((v) => !betroffen(lzId, v))
            if (rest.length !== list.length) changed = true
            if (rest.length > 0 || list.length === 0) lernzielVersuche[lzId] = rest
          }
          const lernzielStatus = lernzielIds
            ? Object.fromEntries(Object.entries(s.lernzielStatus).filter(([lzId]) => !lernzielIds.has(lzId)))
            : s.lernzielStatus
          const statusChanged = Object.keys(lernzielStatus).length !== Object.keys(s.lernzielStatus).length
          if (!changed && !statusChanged) return s
          const updated: Schueler = { ...s, lernzielVersuche, lernzielStatus }
          if (changed) dbSaveSchueler(updated).catch(notifyDbError)
          return updated
        })
      )
    },
    [setStudents]
  )

  return {
    getStudent,
    getStudentsForClass,
    getVersuche,
    createStudent,
    updateStudent,
    deleteStudent,
    setRilzFach,
    setBvsa,
    updateLernzielStatus,
    setPruefungVersuche,
    entferneVersuche,
  }
}
