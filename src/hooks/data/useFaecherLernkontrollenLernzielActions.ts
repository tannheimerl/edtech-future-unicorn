import { useCallback } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import type {
  Fach, LezioExport, LezioExportLernziel, Lernkontrolle, Lernziel, LernzielKategorie,
} from '@/types/domain'
import {
  dbSaveFach, dbDeleteFach,
  dbSaveLernkontrolle, dbDeleteLernkontrolle,
  dbSaveLernziel, dbDeleteLernziel,
} from '@/actions/db-write'
import { notifyDbError } from '@/lib/toast'
import { findExactFachMatch } from '@/lib/fachMatch'
import { parseLezio } from '@/lib/lezioImport'
import { saveBlobToDisk } from '@/lib/tauriFile'
import { bereinigeDateiname, eindeutigeDateinamen } from '@/lib/berichtUtils'
import { buildVorlageKopie, isVorlage } from '@/lib/vorlagen'

const LEZIO_FILTERS = [{ name: 'Lezio-Vorlage', extensions: ['lezio'] }]
const ZIP_FILTERS = [{ name: 'ZIP-Archiv', extensions: ['zip'] }]

export function useFaecherLernkontrollenLernzielActions(
  faecher: Fach[],
  setFaecher: Dispatch<SetStateAction<Fach[]>>,
  lernkontrollen: Lernkontrolle[],
  setLernkontrollen: Dispatch<SetStateAction<Lernkontrolle[]>>,
  lernziele: Lernziel[],
  setLernziele: Dispatch<SetStateAction<Lernziel[]>>,
) {
  // Ein fehlgeschlagener Write (z. B. ein Lernziel, dessen Lernkontrolle nicht
  // gespeichert werden konnte) löst über notifyDbError einen entprellten
  // Reload aus — die Anzeige zeigt danach wieder nur, was wirklich in der DB ist.

  const getLernzieleForLernkontrolle = useCallback(
    (lernkontrolleId: string) =>
      lernziele
        .filter((l) => l.lernkontrolleId === lernkontrolleId)
        .sort((a, b) => {
          if (a.kategorie === b.kategorie) return 0
          return a.kategorie === 'grundlegend' ? -1 : 1
        }),
    [lernziele]
  )
  const getFachForLernkontrolle = useCallback(
    (lernkontrolleId: string) => {
      const lernkontrolle = lernkontrollen.find((t) => t.id === lernkontrolleId)
      if (!lernkontrolle) return undefined
      return faecher.find((f) => f.id === lernkontrolle.fachId)
    },
    [lernkontrollen, faecher]
  )

  const createFach = useCallback((name: string): string => {
    const id = crypto.randomUUID()
    const newFach: Fach = { id, name }
    setFaecher((prev) => [...prev, newFach])
    dbSaveFach(newFach).catch(notifyDbError)
    return id
  }, [setFaecher])

  const updateFach = useCallback((id: string, name: string) => {
    setFaecher((prev) => prev.map((f) => {
      if (f.id !== id) return f
      const updated = { ...f, name }
      dbSaveFach(updated).catch(notifyDbError)
      return updated
    }))
  }, [setFaecher])

  const updateFachColor = useCallback((id: string, colorIndex: number | null) => {
    setFaecher((prev) => prev.map((f) => {
      if (f.id !== id) return f
      const updated = { ...f, colorIndex: colorIndex ?? undefined }
      dbSaveFach(updated).catch(notifyDbError)
      return updated
    }))
  }, [setFaecher])

  // Die UI sperrt das Löschen, solange Prüfungen von Klassen das Fach nutzen
  // (pruefungenMitFach in lib/vorlagen). dbDeleteFach entfernt sicherheitshalber
  // trotzdem alles, was am Fach hängt.
  const deleteFach = useCallback((id: string) => {
    const lernkontrollenToDelete = new Set(lernkontrollen.filter((t) => t.fachId === id).map((t) => t.id))
    setLernkontrollen((prev) => prev
      .filter((t) => !lernkontrollenToDelete.has(t.id))
      // RILZ-Lernkontrollen anderer Fächer verlieren ihren Standard wie in der DB
      .map((t) => (t.standardLernkontrolleId && lernkontrollenToDelete.has(t.standardLernkontrolleId)
        ? { ...t, standardLernkontrolleId: undefined }
        : t)))
    setLernziele((prev) => prev.filter((l) => !lernkontrollenToDelete.has(l.lernkontrolleId)))
    setFaecher((prev) => prev.filter((f) => f.id !== id))
    dbDeleteFach(id).catch(notifyDbError) // dbDeleteFach cascades lernkontrollen + lernziele + pruefungen
  }, [lernkontrollen, setLernkontrollen, setLernziele, setFaecher])

  const createLernkontrolle = useCallback((fachId: string, name: string, typ: 'standard' | 'rilz', stufe: number[], standardLernkontrolleId?: string): string => {
    const id = crypto.randomUUID()
    const newLernkontrolle: Lernkontrolle = { id, fachId, name, typ, stufe, standardLernkontrolleId }
    setLernkontrollen((prev) => [...prev, newLernkontrolle])
    dbSaveLernkontrolle(newLernkontrolle).catch(notifyDbError)
    return id
  }, [setLernkontrollen])

  const updateLernkontrolle = useCallback((id: string, patch: Partial<Pick<Lernkontrolle, 'name' | 'fachId' | 'faelligAm' | 'typ' | 'standardLernkontrolleId' | 'stufe'>>) => {
    setLernkontrollen((prev) => prev.map((t) => {
      if (t.id !== id) return t
      const updated = { ...t, ...patch }
      dbSaveLernkontrolle(updated).catch(notifyDbError)
      return updated
    }))
  }, [setLernkontrollen])

  const deleteLernkontrolle = useCallback((id: string) => {
    setLernziele((prev) => prev.filter((l) => l.lernkontrolleId !== id))
    setLernkontrollen((prev) => prev
      .filter((t) => t.id !== id)
      // dbDeleteLernkontrolle entkoppelt verweisende RILZ-Lernkontrollen; ohne
      // das hier schriebe deren nächstes Speichern die gelöschte ID zurück
      // (Fremdschlüssel-Fehler).
      .map((t) => (t.standardLernkontrolleId === id ? { ...t, standardLernkontrolleId: undefined } : t)))
    dbDeleteLernkontrolle(id).catch(notifyDbError)
  }, [setLernziele, setLernkontrollen])

  const createLernziel = useCallback((lernkontrolleId: string, label: string, kategorie: LernzielKategorie, id?: string) => {
    const newLZ: Lernziel = { id: id ?? crypto.randomUUID(), lernkontrolleId, kategorie, label }
    setLernziele((prev) => [...prev, newLZ])
    dbSaveLernziel(newLZ).catch(notifyDbError)
    return newLZ.id
  }, [setLernziele])

  const updateLernziel = useCallback((id: string, patch: Partial<Pick<Lernziel, 'label' | 'kategorie'>>) => {
    setLernziele((prev) => prev.map((l) => {
      if (l.id !== id) return l
      const updated = { ...l, ...patch }
      dbSaveLernziel(updated).catch(notifyDbError)
      return updated
    }))
  }, [setLernziele])

  const deleteLernziel = useCallback((id: string) => {
    setLernziele((prev) => prev.filter((l) => l.id !== id))
    dbDeleteLernziel(id).catch(notifyDbError)
  }, [setLernziele])

  // Beide Exporte geben den Speicherort zurück (`null` = Dialog abgebrochen);
  // Fehler werfen sie an den Aufrufer weiter, der sie meldet.
  const exportLernkontrolle = useCallback(async (lernkontrolleId: string): Promise<string | null> => {
    const lernkontrolle = lernkontrollen.find((t) => t.id === lernkontrolleId)
    if (!lernkontrolle) return null
    const fach = faecher.find((f) => f.id === lernkontrolle.fachId)
    if (!fach) return null
    const exportLZ: LezioExportLernziel[] = lernziele
      .filter((l) => l.lernkontrolleId === lernkontrolleId)
      .map(({ kategorie, label, kriterien, beschreibung }) => ({
        kategorie, label,
        ...(kriterien ? { kriterien } : {}),
        ...(beschreibung ? { beschreibung } : {}),
      }))
    const payload: LezioExport = {
      version: '1', exportedAt: new Date().toISOString(), fachName: fach.name,
      lernkontrolle: { name: lernkontrolle.name, typ: lernkontrolle.typ, stufe: lernkontrolle.stufe },
      lernziele: exportLZ,
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    return saveBlobToDisk(blob, `${bereinigeDateiname(lernkontrolle.name) || 'Lernkontrolle'}.lezio`, LEZIO_FILTERS)
  }, [lernkontrollen, faecher, lernziele])

  const exportFach = useCallback(async (fachId: string): Promise<string | null> => {
    const fach = faecher.find((f) => f.id === fachId)
    if (!fach) return null
    const JSZip = (await import('jszip')).default
    const zip = new JSZip()
    const fachLernkontrollen = lernkontrollen.filter((t) => t.fachId === fachId && isVorlage(t))
    // Zwei Vorlagen mit gleichem Namen würden sich im ZIP sonst überschreiben;
    // ein „/“ im Namen erzeugte einen Unterordner.
    const dateinamen = eindeutigeDateinamen(
      fachLernkontrollen.map((lk) => `${bereinigeDateiname(lk.name) || 'Lernkontrolle'}.lezio`),
    )
    for (const [i, lernkontrolle] of fachLernkontrollen.entries()) {
      const exportLZ: LezioExportLernziel[] = lernziele
        .filter((l) => l.lernkontrolleId === lernkontrolle.id)
        .map(({ kategorie, label, kriterien, beschreibung }) => ({
          kategorie, label,
          ...(kriterien ? { kriterien } : {}),
          ...(beschreibung ? { beschreibung } : {}),
        }))
      const payload: LezioExport = {
        version: '1', exportedAt: new Date().toISOString(), fachName: fach.name,
        lernkontrolle: { name: lernkontrolle.name, typ: lernkontrolle.typ, stufe: lernkontrolle.stufe },
        lernziele: exportLZ,
      }
      zip.file(dateinamen[i], JSON.stringify(payload, null, 2))
    }
    const blob = await zip.generateAsync({ type: 'blob' })
    return saveBlobToDisk(blob, `${bereinigeDateiname(fach.name) || 'Fach'}.zip`, ZIP_FILTERS)
  }, [lernkontrollen, faecher, lernziele])

  // Kopiert eine Vorlage samt Lernzielen als eigenständige Lernkontrolle einer
  // Prüfung (siehe lib/vorlagen). Gibt Vorlagen-LZ-ID → Kopie-LZ-ID zurück.
  const copyVorlageForPruefung = useCallback((vorlageId: string, pruefungId: string): Map<string, string> => {
    const vorlage = lernkontrollen.find((t) => t.id === vorlageId)
    if (!vorlage) return new Map()
    const kopie = buildVorlageKopie(
      vorlage, lernziele.filter((l) => l.lernkontrolleId === vorlageId), pruefungId,
      () => crypto.randomUUID(),
    )
    setLernkontrollen((prev) => [...prev, kopie.lernkontrolle])
    setLernziele((prev) => [...prev, ...kopie.lernziele])
    dbSaveLernkontrolle(kopie.lernkontrolle).catch(notifyDbError)
    for (const lz of kopie.lernziele) dbSaveLernziel(lz).catch(notifyDbError)
    return kopie.idMap
  }, [lernkontrollen, lernziele, setLernkontrollen, setLernziele])

  // Legt aus bereits geparsten Importdaten eine Lernkontrolle + Lernziele unter dem aufgelösten Fach an.
  // Kein Matching – die fachId muss vom Aufrufer aufgelöst sein (Einzel- und Batch-Import).
  const importLernkontrolleData = useCallback((data: LezioExport, fachId: string): string => {
    const lernkontrolleId = crypto.randomUUID()
    const newLernkontrolle: Lernkontrolle = {
      id: lernkontrolleId, fachId, name: data.lernkontrolle.name,
      typ: data.lernkontrolle.typ ?? 'standard',
      stufe: data.lernkontrolle.stufe ?? [],
    }
    setLernkontrollen((prev) => [...prev, newLernkontrolle])
    dbSaveLernkontrolle(newLernkontrolle).catch(notifyDbError)

    if (Array.isArray(data.lernziele) && data.lernziele.length > 0) {
      const newLZ: Lernziel[] = data.lernziele.map((lz) => ({
        id: crypto.randomUUID(), lernkontrolleId, kategorie: lz.kategorie, label: lz.label,
        ...(lz.kriterien ? { kriterien: lz.kriterien } : {}),
        ...(lz.beschreibung ? { beschreibung: lz.beschreibung } : {}),
      }))
      setLernziele((prev) => [...prev, ...newLZ])
      for (const lz of newLZ) dbSaveLernziel(lz).catch(notifyDbError)
    }
    return lernkontrolleId
  }, [setLernkontrollen, setLernziele])

  const importLernkontrolle = useCallback(async (file: File, targetFachId?: string): Promise<void> => {
    const data = parseLezio(await file.text())

    let fachId: string
    if (targetFachId) {
      fachId = targetFachId
    } else {
      const existingFach = findExactFachMatch(data.fachName, faecher)
      if (!existingFach) throw new Error('FACH_NOT_FOUND')
      fachId = existingFach.id
    }
    importLernkontrolleData(data, fachId)
  }, [faecher, importLernkontrolleData])

  return {
    getLernzieleForLernkontrolle,
    getFachForLernkontrolle,
    createFach,
    updateFach,
    updateFachColor,
    deleteFach,
    createLernkontrolle,
    updateLernkontrolle,
    deleteLernkontrolle,
    createLernziel,
    updateLernziel,
    deleteLernziel,
    copyVorlageForPruefung,
    exportLernkontrolle,
    exportFach,
    importLernkontrolle,
    importLernkontrolleData,
  }
}
