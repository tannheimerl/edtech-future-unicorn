'use client'

/*
  ── Backend integration ────────────────────────────────────────────────────────
  Write-through cache: local React state is the source of truth for the UI;
  every mutation also fires a query to persist the change in the local SQLite
  database (src/lib/db.ts). On mount, data is loaded from SQLite (fetchAllData).
  The context interface is unchanged so no view component needs updating.

  State lives here; the mutations/queries themselves are split by domain into
  src/hooks/data/*, each taking the relevant state + setters as arguments.
  ─────────────────────────────────────────────────────────────────────────────
*/

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import type {
  Klasse, Kompetenz, Schueler, Fach, Lernkontrolle, Lernziel,
  AssessmentKommentar, LernkontrolleKommentar, Lehrperson, Pruefung, PruefungErgebnis,
  BerichtIcons,
} from '@/types/domain'
import { SEED_COMPETENCIES, DEFAULT_BERICHT_ICONS } from '@/types/domain'
import { fetchAllData } from '@/actions/db-read'
import { waitForPendingWrites } from '@/lib/drizzle/client'
import { runVorlagenUmstellung } from '@/actions/vorlagen-umstellung'
import { kopienDerPruefung } from '@/lib/vorlagen'
import { findDbFileMissing } from '@/lib/db'
import { toast, registerDbResync } from '@/lib/toast'
import { useKlassenActions } from '@/hooks/data/useKlassenActions'
import { useSchuelerActions } from '@/hooks/data/useSchuelerActions'
import { useKommentareActions } from '@/hooks/data/useKommentareActions'
import { useFaecherLernkontrollenLernzielActions } from '@/hooks/data/useFaecherLernkontrollenLernzielActions'
import { usePruefungenActions } from '@/hooks/data/usePruefungenActions'
import { useEinstellungenActions } from '@/hooks/data/useEinstellungenActions'

// ── Public interface ─────────────────────────────────────────────────────────

type DataContextValue = {
  // Loading state
  isLoading: boolean
  loadError: boolean
  /** Pfad der konfigurierten, aber nicht gefundenen DB-Datei (sonst null). */
  missingDbPath: string | null
  reloadData: () => Promise<void>

  // State
  classes: Klasse[]
  students: Schueler[]
  competencies: Kompetenz[]
  faecher: Fach[]
  lernkontrollen: Lernkontrolle[]
  lernziele: Lernziel[]
  lehrpersonen: Lehrperson[]
  kommentare: AssessmentKommentar[]
  lernkontrolleKommentare: LernkontrolleKommentar[]
  pruefungen: Pruefung[]
  pruefungErgebnisse: PruefungErgebnis[]
  berichtIcons: BerichtIcons
} & ReturnType<typeof useKlassenActions>
  & ReturnType<typeof useSchuelerActions>
  & ReturnType<typeof useKommentareActions>
  & ReturnType<typeof useFaecherLernkontrollenLernzielActions>
  & ReturnType<typeof usePruefungenActions>
  & ReturnType<typeof useEinstellungenActions>

const DataContext = createContext<DataContextValue | null>(null)

// ── Provider ─────────────────────────────────────────────────────────────────

export const DataProvider = ({ children }: { children: React.ReactNode }) => {
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [missingDbPath, setMissingDbPath] = useState<string | null>(null)
  const [classes, setClasses] = useState<Klasse[]>([])
  const [students, setStudents] = useState<Schueler[]>([])
  const [faecher, setFaecher] = useState<Fach[]>([])
  const [lernkontrollen, setLernkontrollen] = useState<Lernkontrolle[]>([])
  const [lernziele, setLernziele] = useState<Lernziel[]>([])
  const [lehrpersonen, setLehrpersonen] = useState<Lehrperson[]>([])
  const [kommentare, setKommentare] = useState<AssessmentKommentar[]>([])
  const [lernkontrolleKommentare, setLernkontrolleKommentare] = useState<LernkontrolleKommentar[]>([])
  const [pruefungen, setPruefungen] = useState<Pruefung[]>([])
  const [pruefungErgebnisse, setPruefungErgebnisse] = useState<PruefungErgebnis[]>([])
  const [berichtIcons, setBerichtIcons] = useState<BerichtIcons>(DEFAULT_BERICHT_ICONS)
  const competencies = SEED_COMPETENCIES

  // Reload all data from SQLite into context state. Used on mount and to
  // resync the optimistic UI with the DB after a failed write.
  const reloadData = useCallback(() => {
    return waitForPendingWrites()
      .then(fetchAllData)
      // Schlägt die Umstellung fehl, mit den unveränderten Daten weiterarbeiten —
      // Prüfungen werden zuletzt umgeschrieben, der nächste Start versucht es erneut.
      .then((data) => runVorlagenUmstellung(data).catch((err) => {
        console.error('Vorlagen-Umstellung fehlgeschlagen:', err)
        toast.error('Lernkontrollen konnten nicht von den Vorlagen gelöst werden. Beim nächsten Start wird es erneut versucht.')
        return data
      }))
      .then((data) => {
        setFaecher(data.faecher)
        setLernkontrollen(data.lernkontrollen)
        setLernziele(data.lernziele)
        setLehrpersonen(data.lehrpersonen)
        setClasses(data.classes)
        setStudents(data.students)
        setKommentare(data.kommentare)
        setLernkontrolleKommentare(data.lernkontrolleKommentare)
        setPruefungen(data.pruefungen)
        setPruefungErgebnisse(data.pruefungErgebnisse)
        setBerichtIcons(data.berichtIcons)
        setLoadError(false)
        setMissingDbPath(null)
      })
      .catch((err) => {
        console.error('fetchAllData failed:', err)
        setLoadError(true)
        setMissingDbPath(findDbFileMissing(err)?.path ?? null)
      })
  }, [])

  // Load all data from SQLite on mount
  useEffect(() => {
    reloadData().finally(() => setIsLoading(false))
  }, [reloadData])

  // Fehlgeschlagene Writes holen über notifyDbError den gespeicherten Stand zurück.
  useEffect(() => {
    registerDbResync(() => { void reloadData() })
    return () => registerDbResync(null)
  }, [reloadData])

  const klassenActions = useKlassenActions(classes, setClasses, setStudents)
  const schuelerActions = useSchuelerActions(students, setStudents, setKommentare)
  const kommentareActions = useKommentareActions(kommentare, setKommentare, lernkontrolleKommentare, setLernkontrolleKommentare)
  const faecherLernkontrollenLernzielActions = useFaecherLernkontrollenLernzielActions(
    faecher, setFaecher, lernkontrollen, setLernkontrollen, lernziele, setLernziele
  )
  const pruefungenActions = usePruefungenActions(pruefungen, setPruefungen, pruefungErgebnisse, setPruefungErgebnisse)
  const einstellungenActions = useEinstellungenActions(setBerichtIcons)

  // ── Löschen über Bereichsgrenzen hinweg ──────────────────────────────────
  // Die Hooks kennen nur ihren eigenen State; hier wird alles Abhängige
  // mitgezogen, damit Anzeige und Datenbank nach dem Löschen übereinstimmen
  // (die DB räumt per Cascade, der State hier).
  const { deleteLernkontrolle: deleteLernkontrolleOnly, deleteLernziel: deleteLernzielOnly, deleteFach: deleteFachOnly } =
    faecherLernkontrollenLernzielActions
  const { deletePruefung: deletePruefungOnly } = pruefungenActions
  const { deleteClass: deleteClassOnly } = klassenActions
  const { deleteStudent: deleteStudentOnly, entferneVersuche, setRilzFach } = schuelerActions

  const lzIdsVon = useCallback(
    (lkIds: Set<string>) => new Set(lernziele.filter((l) => lkIds.has(l.lernkontrolleId)).map((l) => l.id)),
    [lernziele],
  )

  // Die Vorlagen-Kopie gehört genau dieser Prüfung — sie verschwindet mit ihr.
  const loeschePruefungMitKopien = useCallback((id: string) => {
    const kopien = kopienDerPruefung(lernkontrollen, id)
    deletePruefungOnly(id)
    for (const lk of kopien) deleteLernkontrolleOnly(lk.id)
    return kopien
  }, [deletePruefungOnly, deleteLernkontrolleOnly, lernkontrollen])

  // Dazu die Versuche dieser Prüfung im JSON der Schüler*innen.
  const deletePruefung = useCallback((id: string) => {
    const kopien = loeschePruefungMitKopien(id)
    entferneVersuche({ pruefungId: id, lernzielIds: lzIdsVon(new Set(kopien.map((lk) => lk.id))) })
  }, [loeschePruefungMitKopien, entferneVersuche, lzIdsVon])

  // Erst die Prüfungen der Klasse samt Kopien (sonst blieben die Kopien als
  // Waisen in der DB), dann Klasse und Schüler*innen. Versuche müssen hier
  // nicht aufgeräumt werden — die Schüler*innen werden mitgelöscht (ein
  // späterer Write auf sie scheiterte am Fremdschlüssel).
  const deleteClass = useCallback((id: string) => {
    for (const p of pruefungen.filter((x) => x.klasseId === id)) loeschePruefungMitKopien(p.id)
    const schuelerIds = new Set(students.filter((s) => s.klassId === id).map((s) => s.id))
    setKommentare((prev) => prev.filter((k) => !schuelerIds.has(k.studentId)))
    setLernkontrolleKommentare((prev) => prev.filter((k) => !schuelerIds.has(k.studentId)))
    deleteClassOnly(id)
  }, [pruefungen, students, loeschePruefungMitKopien, deleteClassOnly])

  // Dazu die ID aus den Teilnehmenden der Prüfungen (JSON, kein Fremdschlüssel).
  const { updatePruefung } = pruefungenActions
  const deleteStudent = useCallback((id: string) => {
    setPruefungErgebnisse((prev) => prev.filter((e) => e.schuelerId !== id))
    setLernkontrolleKommentare((prev) => prev.filter((k) => k.studentId !== id))
    deleteStudentOnly(id)
    for (const p of pruefungen) {
      if (p.schuelerIds.includes(id)) updatePruefung(p.id, { schuelerIds: p.schuelerIds.filter((s) => s !== id) })
    }
  }, [deleteStudentOnly, pruefungen, updatePruefung])

  const deleteLernkontrolle = useCallback((id: string) => {
    deleteLernkontrolleOnly(id)
    entferneVersuche({ lernzielIds: lzIdsVon(new Set([id])) })
  }, [deleteLernkontrolleOnly, entferneVersuche, lzIdsVon])

  const deleteLernziel = useCallback((id: string) => {
    deleteLernzielOnly(id)
    entferneVersuche({ lernzielIds: new Set([id]) })
  }, [deleteLernzielOnly, entferneVersuche])

  // Nur erlaubt, solange keine Prüfung das Fach nutzt (UI-Sperre, pruefungenMitFach).
  const deleteFach = useCallback((id: string) => {
    const lkIds = new Set(lernkontrollen.filter((lk) => lk.fachId === id).map((lk) => lk.id))
    deleteFachOnly(id)
    entferneVersuche({ lernzielIds: lzIdsVon(lkIds) })
    for (const s of students) if (s.rilzFachIds?.includes(id)) setRilzFach(s.id, id, false)
  }, [lernkontrollen, students, deleteFachOnly, entferneVersuche, lzIdsVon, setRilzFach])

  return (
    <DataContext.Provider
      value={{
        isLoading,
        loadError,
        missingDbPath,
        reloadData,
        classes,
        students,
        competencies,
        faecher,
        lernkontrollen,
        lernziele,
        lehrpersonen,
        kommentare,
        lernkontrolleKommentare,
        pruefungen,
        pruefungErgebnisse,
        berichtIcons,
        ...klassenActions,
        ...schuelerActions,
        ...kommentareActions,
        ...faecherLernkontrollenLernzielActions,
        ...pruefungenActions,
        ...einstellungenActions,
        deletePruefung,
        deleteClass,
        deleteStudent,
        deleteLernkontrolle,
        deleteLernziel,
        deleteFach,
      }}
    >
      {children}
    </DataContext.Provider>
  )
}

// ── Hook ─────────────────────────────────────────────────────────────────

export const useData = (): DataContextValue => {
  const ctx = useContext(DataContext)
  if (!ctx) throw new Error('useData must be used within <DataProvider>')
  return ctx
}
