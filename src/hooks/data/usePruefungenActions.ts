import { useCallback } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import type { Pruefung, PruefungErgebnis } from '@/types/domain'
import {
  dbSavePruefung, dbDeletePruefung,
  dbSavePruefungErgebnis, dbDeletePruefungErgebnis,
} from '@/actions/db-write'
import { notifyDbError } from '@/lib/toast'

export function usePruefungenActions(
  pruefungen: Pruefung[],
  setPruefungen: Dispatch<SetStateAction<Pruefung[]>>,
  pruefungErgebnisse: PruefungErgebnis[],
  setPruefungErgebnisse: Dispatch<SetStateAction<PruefungErgebnis[]>>,
) {
  const getPruefungenForKlasse = useCallback(
    (klassId: string) => pruefungen.filter((p) => p.klasseId === klassId),
    [pruefungen]
  )

  const getPruefungErgebnisse = useCallback(
    (pruefungId: string) => pruefungErgebnisse.filter((e) => e.pruefungId === pruefungId),
    [pruefungErgebnisse]
  )

  const createPruefung = useCallback(
    ({ id = crypto.randomUUID(), ...data }: Omit<Pruefung, 'id' | 'createdAt'> & { id?: string }): string => {
      const newP: Pruefung = { ...data, id, createdAt: new Date().toISOString() }
      setPruefungen((prev) => [...prev, newP])
      dbSavePruefung(newP).catch(notifyDbError)
      return id
    },
    [setPruefungen]
  )

  const updatePruefung = useCallback(
    (id: string, patch: Partial<Pick<Pruefung, 'name' | 'datum' | 'lernzielIds' | 'typ' | 'status' | 'schuelerIds'>>) => {
      setPruefungen((prev) =>
        prev.map((p) => {
          if (p.id !== id) return p
          const updated = { ...p, ...patch }
          dbSavePruefung(updated).catch(notifyDbError)
          return updated
        })
      )
    },
    [setPruefungen]
  )

  const deletePruefung = useCallback((id: string) => {
    setPruefungen((prev) => prev.filter((p) => p.id !== id))
    setPruefungErgebnisse((prev) => prev.filter((e) => e.pruefungId !== id))
    dbDeletePruefung(id).catch(notifyDbError)
  }, [setPruefungen, setPruefungErgebnisse])

  const deletePruefungErgebnis = useCallback((id: string) => {
    setPruefungErgebnisse((prev) => prev.filter((e) => e.id !== id))
    dbDeletePruefungErgebnis(id).catch(notifyDbError)
  }, [setPruefungErgebnisse])

  // Speichert nur das Ergebnis (Kommentar usw.). Ein `status` im Ergebnis ist
  // eine Altlast früherer Versionen (ein Gesamt-Status pro Prüfung) und wird
  // unverändert mitgespeichert, aber nicht mehr auf die Lernziele verteilt:
  // Lernziel-Status entstehen nur aus Versuchen (lib/versuche). Früher hat
  // jeder Kommentar so alle Lernziele der Prüfung überschrieben — und
  // assignLegacyVersuche machte daraus beim nächsten Start Bewertungen auf
  // nie bewerteten Lernzielen.
  const upsertPruefungErgebnis = useCallback(
    (ergebnis: Omit<PruefungErgebnis, 'createdAt'>) => {
      const full: PruefungErgebnis = { ...ergebnis, createdAt: new Date().toISOString() }
      setPruefungErgebnisse((prev) => {
        const idx = prev.findIndex((e) => e.id === ergebnis.id)
        if (idx >= 0) { const next = [...prev]; next[idx] = full; return next }
        return [...prev, full]
      })
      dbSavePruefungErgebnis(full).catch(notifyDbError)
    },
    [setPruefungErgebnisse]
  )

  return {
    getPruefungenForKlasse,
    getPruefungErgebnisse,
    createPruefung,
    updatePruefung,
    deletePruefung,
    deletePruefungErgebnis,
    upsertPruefungErgebnis,
  }
}
