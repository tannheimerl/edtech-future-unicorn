'use client'

import { useRef, useState } from 'react'
import { Icon } from "@/components/ui/Icon"
import { useData } from '@/contexts/DataContext'
import { fullName } from '@/lib/utils'
import { formatDateCH } from '@/lib/dates'
import { downloadBerichte, sanitizeFilename } from '@/lib/berichtUtils'
import type { SchuelerBerichtPDFProps } from '@/components/berichte/SchuelerBerichtPDF'
import { BerichtPreviewModal } from '@/components/berichte/BerichtPreviewModal'
import { offeneLernziele, pruefungBerichtStatus } from '@/lib/versuche'
import { buildUpsertBase, ergebnisFor, pruefungLernziele } from '@/lib/pruefungen'
import { LernkontrollePicker } from '@/components/berichte/LernkontrollePicker'
import { LernzielePicker } from '@/components/berichte/LernzielePicker'
import { BerichtSchuelerListe } from '@/components/berichte/BerichtSchuelerListe'
import { FachPicker } from '@/components/berichte/FachPicker'
import { BerichtFeld } from '@/components/berichte/BerichtFeld'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/shared/EmptyState'

// Berichte auf Basis einer Lernkontrolle: Lernziele und Schüler*innen wählbar, inkl. Kommentar.
export const BerichtFlow = ({
  klassId,
  onOpenBeurteilung,
}: {
  klassId: string
  /** Springt in den Beurteilungs-Tab mit dieser Lernkontrolle. */
  onOpenBeurteilung?: (pruefungId: string) => void
}) => {
  const {
    getClass,
    getStudentsForClass,
    getPruefungenForKlasse,
    faecher,
    lernziele: allLernziele,
    berichtIcons,
    pruefungErgebnisse,
    upsertPruefungErgebnis,
  } = useData()

  const klasse = getClass(klassId)!
  const students = getStudentsForClass(klassId)
  const pruefungen = getPruefungenForKlasse(klassId).sort((a, b) => b.datum.localeCompare(a.datum))

  // Fallback auf die neueste Prüfung erst zur Renderzeit ableiten — die Daten
  // laden asynchron und sind beim ersten Mount noch leer, ein useState-
  // Initialwert bliebe dauerhaft null.
  const [chosenPruefungId, setChosenPruefungId] = useState<string | null>(null)
  // Fach-Filter grenzt das Lernkontrollen-Dropdown ein (null = alle Fächer).
  const [fachFilterId, setFachFilterId] = useState<string | null>(null)
  const faecherMitPruefungen = faecher.filter(f => pruefungen.some(p => p.fachId === f.id))
  const filterPruefungen = (id: string | null) =>
    id === null ? pruefungen : pruefungen.filter(p => p.fachId === id)
  const sichtbarePruefungen = filterPruefungen(fachFilterId)
  const selectedPruefungId = chosenPruefungId ?? sichtbarePruefungen[0]?.id ?? null
  const [excludedLzIds, setExcludedLzIds] = useState<Set<string>>(new Set())
  const [excludedStudentIds, setExcludedStudentIds] = useState<Set<string>>(new Set())
  // Elternbericht-Kommentar = Kommentar der Schüler*in in dieser Lernkontrolle
  // (dasselbe Feld wie die Grid-Spalte „Kommentar“). `drafts` hält nur Eingaben,
  // deren Speichern noch aussteht; angezeigt wird zur Renderzeit abgeleitet.
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const saveTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({})
  // Pro Schüler*in eine stabile Ergebnis-ID, damit schnelle Folge-Eingaben vor dem
  // ersten Re-Render nicht zwei Datensätze anlegen (UNIQUE pruefung_id/schueler_id).
  const newErgebnisIds = useRef<Record<string, string>>({})
  const [isGenerating, setIsGenerating] = useState(false)
  const [previewStudentId, setPreviewStudentId] = useState<string | null>(null)

  const pruefung = selectedPruefungId ? pruefungen.find(p => p.id === selectedPruefungId) : null
  const fach = pruefung ? faecher.find(f => f.id === pruefung.fachId) : null
  const alleLz = pruefung ? pruefungLernziele(pruefung, allLernziele) : []
  const activeLz = alleLz.filter(lz => !excludedLzIds.has(lz.id))
  const targetStudents = students.filter(s => !excludedStudentIds.has(s.id))
  const allStudentsSelected = students.length > 0 && excludedStudentIds.size === 0
  const canDownload = !!pruefung && activeLz.length > 0 && targetStudents.length > 0 && !isGenerating

  const kommentarFor = (studentId: string): string =>
    drafts[studentId] ?? (pruefung ? ergebnisFor(pruefungErgebnisse, pruefung.id, studentId)?.kommentar : undefined) ?? ''
  const hasKommentar = (studentId: string) => !!kommentarFor(studentId).trim()
  const kommentiertCount = targetStudents.filter(s => hasKommentar(s.id)).length
  // Unbeurteilte Lernziele bleiben im Bericht leer — vor dem Download sichtbar machen.
  const activeLzIds = activeLz.map(lz => lz.id)
  const offeneFor = (studentId: string) => {
    const student = students.find(s => s.id === studentId)
    return student && pruefung ? offeneLernziele(student, pruefung, activeLzIds) : 0
  }
  const unvollstaendigCount = targetStudents.filter(s => offeneFor(s.id) > 0).length

  const saveKommentar = (studentId: string, text: string) => {
    clearTimeout(saveTimers.current[studentId])
    delete saveTimers.current[studentId]
    if (!pruefung) return
    const ergebnis = ergebnisFor(pruefungErgebnisse, pruefung.id, studentId)
    const kommentar = text.trim() ? text : undefined
    if ((ergebnis?.kommentar || undefined) === kommentar) return
    const id = ergebnis?.id ?? (newErgebnisIds.current[studentId] ??= crypto.randomUUID())
    upsertPruefungErgebnis({ ...buildUpsertBase(id, pruefung.id, studentId, ergebnis), kommentar })
  }

  const changeKommentar = (studentId: string, text: string) => {
    setDrafts(prev => ({ ...prev, [studentId]: text }))
    clearTimeout(saveTimers.current[studentId])
    saveTimers.current[studentId] = setTimeout(() => saveKommentar(studentId, text), 500)
  }

  const previewStudent = previewStudentId ? students.find(st => st.id === previewStudentId) : undefined
  // Vor/Zurück blättert durch die Schüler*innen, deren Bericht erzeugt wird; wer
  // eine abgewählte Person öffnet, blättert durch die ganze Klasse.
  const previewList = previewStudent && !excludedStudentIds.has(previewStudent.id) ? targetStudents : students
  const previewIndex = previewStudent ? previewList.indexOf(previewStudent) : -1

  // Beim Verlassen einer Vorschau ausstehende Eingaben sofort sichern.
  const leavePreview = (nextStudentId: string | null) => {
    if (previewStudentId && previewStudentId in saveTimers.current) {
      saveKommentar(previewStudentId, kommentarFor(previewStudentId))
    }
    setPreviewStudentId(nextStudentId)
  }

  const selectPruefung = (id: string) => {
    setChosenPruefungId(id)
    setExcludedLzIds(new Set())
    setExcludedStudentIds(new Set())
    setDrafts({})
  }

  // Fällt die gewählte Lernkontrolle aus dem Filter, auf die neueste sichtbare wechseln.
  const changeFachFilter = (id: string | null) => {
    setFachFilterId(id)
    const sichtbar = filterPruefungen(id)
    if (!sichtbar.some(p => p.id === selectedPruefungId) && sichtbar[0]) selectPruefung(sichtbar[0].id)
  }

  const toggleLz = (lzId: string) => {
    setExcludedLzIds(prev => {
      const next = new Set(prev)
      next.has(lzId) ? next.delete(lzId) : next.add(lzId)
      return next
    })
  }

  const toggleStudent = (studentId: string) => {
    setExcludedStudentIds(prev => {
      const next = new Set(prev)
      next.has(studentId) ? next.delete(studentId) : next.add(studentId)
      return next
    })
  }

  const toggleAllStudents = () => {
    setExcludedStudentIds(allStudentsSelected ? new Set(students.map(s => s.id)) : new Set())
  }

  const handleDownload = async () => {
    if (!canDownload || !pruefung || !fach) return
    setIsGenerating(true)
    try {
      const dateStr = formatDateCH(pruefung.datum, { day: 'numeric', month: 'long', year: 'numeric' })
      const baseFilename = `${sanitizeFilename(klasse.name)}_${sanitizeFilename(pruefung.name)}`
      await downloadBerichte(
        targetStudents.map((student) => {
          const props: SchuelerBerichtPDFProps = {
            studentName: fullName(student),
            klassenName: klasse.name,
            fachName: fach.name,
            themaName: pruefung.name,
            date: dateStr,
            lernziele: activeLz.map(lz => ({
              label: lz.label,
              kategorie: lz.kategorie,
              status: pruefungBerichtStatus(student, pruefung, lz.id),
            })),
            kommentar: kommentarFor(student.id) || undefined,
          }
          return { filename: `Bericht_${sanitizeFilename(fullName(student))}_${sanitizeFilename(pruefung.name)}.pdf`, props }
        }),
        `Berichte_${baseFilename}.zip`,
        `Gesamt_${baseFilename}.pdf`,
        berichtIcons
      )
    } finally {
      setIsGenerating(false)
    }
  }

  if (pruefungen.length === 0) {
    return (
      <EmptyState
        icon={<Icon name="description" size={24} className="text-accent-foreground" />}
        title="Noch keine Lernkontrollen"
        description="Sobald die Klasse eine Lernkontrolle hat, kannst du hier Berichte erstellen."
      />
    )
  }

  const hint = activeLz.length === 0 && alleLz.length > 0
    ? 'Bitte mindestens ein Lernziel einschliessen.'
    : targetStudents.length === 0 && students.length > 0
      ? 'Bitte mindestens eine*n Schüler*in wählen.'
      : null

  return (
    <div className="space-y-4">
      {/* Auswahl: Fach + Lernkontrolle + Lernziele */}
      <div className="grid grid-cols-1 gap-2 rounded-2xl border border-border bg-card p-3 sm:grid-cols-[12rem_1fr] md:grid-cols-[10rem_1fr_10rem]">
        <p className="col-span-full text-sm text-muted-foreground">
          Wähle die Lernkontrolle, deren Beurteilung du als Bericht drucken möchtest.
        </p>
        <BerichtFeld label="Fach">
          <FachPicker
            faecher={faecherMitPruefungen}
            allFachIds={faecher.map(f => f.id)}
            selectedId={fachFilterId}
            onSelect={changeFachFilter}
          />
        </BerichtFeld>
        <BerichtFeld label="Lernkontrolle">
          <LernkontrollePicker
            faecher={faecher}
            pruefungen={sichtbarePruefungen}
            selectedId={selectedPruefungId}
            onSelect={selectPruefung}
            showFach={fachFilterId === null && faecherMitPruefungen.length > 1}
          />
        </BerichtFeld>
        <BerichtFeld label="Lernziele">
          <LernzielePicker lernziele={alleLz} excludedIds={excludedLzIds} onToggle={toggleLz} />
        </BerichtFeld>
      </div>

      {/* Hinweis: unvollständig beurteilte Schüler*innen */}
      {unvollstaendigCount > 0 && (
        <div className="flex items-center gap-3 rounded-2xl bg-status-partial-soft px-4 py-2">
          <Icon name="warning" size={16} className="shrink-0 text-status-partial-fg" />
          <p className="flex-1 text-sm text-status-partial-fg">
            {unvollstaendigCount === 1
              ? '1 Schüler*in ist noch nicht vollständig beurteilt.'
              : `${unvollstaendigCount} Schüler*innen sind noch nicht vollständig beurteilt.`}
            {' '}Offene Lernziele bleiben im Bericht leer.
          </p>
          {onOpenBeurteilung && pruefung && (
            <Button variant="secondary" onClick={() => onOpenBeurteilung(pruefung.id)}>
              Zur Beurteilung
              <Icon name="arrow_forward" size={16} />
            </Button>
          )}
        </div>
      )}

      {/* Schüler*innen: Auswahl + Kommentar/Vorschau */}
      <BerichtSchuelerListe
        students={students}
        excludedIds={excludedStudentIds}
        onToggle={toggleStudent}
        onToggleAll={toggleAllStudents}
        hasKommentar={hasKommentar}
        offeneFor={offeneFor}
        onPreview={setPreviewStudentId}
      />

      {/* Aktionsleiste — der deckende Wrapper füllt den Abstand zum
          Fensterrand, damit die Liste darunter nicht durchscheint. */}
      <div className="sticky bottom-0 z-10 bg-background pb-4">
        <div className="flex items-center gap-4 rounded-2xl border border-border bg-card px-4 py-2 shadow-sm">
          <div className="min-w-0 flex-1">
            {hint ? (
              <p className="text-xs text-muted-foreground">{hint}</p>
            ) : (
              <>
                <p className="text-sm font-medium text-foreground">
                  {targetStudents.length === 1 ? '1 Bericht' : `${targetStudents.length} Berichte`}
                  <span className="text-muted-foreground font-normal"> · {activeLz.length} Lernziele · {kommentiertCount}/{targetStudents.length} kommentiert</span>
                </p>
                {targetStudents.length > 1 && (
                  <p className="text-xs text-muted-foreground">ZIP mit Einzelberichten und Gesamt-PDF</p>
                )}
              </>
            )}
          </div>
          <Button onClick={handleDownload} disabled={!canDownload}>
            <Icon
              name={isGenerating ? 'progress_activity' : 'download'}
              size={16}
              className={isGenerating ? 'animate-spin' : undefined}
            />
            {isGenerating
              ? 'Wird erstellt…'
              : targetStudents.length === 1 ? 'PDF herunterladen' : 'ZIP herunterladen'}
          </Button>
        </div>
      </div>

      {/* Preview modal */}
      {previewStudent && pruefung && fach && (
        <BerichtPreviewModal
          open={true}
          onClose={() => leavePreview(null)}
          student={previewStudent}
          klasse={klasse}
          fach={fach}
          thema={{ id: pruefung.id, name: pruefung.name, fachId: fach.id } as never}
          pruefung={pruefung}
          activeLz={activeLz}
          kommentar={kommentarFor(previewStudent.id)}
          onKommentarChange={val => changeKommentar(previewStudent.id, val)}
          onPrev={previewIndex > 0 ? () => leavePreview(previewList[previewIndex - 1].id) : undefined}
          onNext={previewIndex >= 0 && previewIndex < previewList.length - 1 ? () => leavePreview(previewList[previewIndex + 1].id) : undefined}
          position={previewList.length > 1 && previewIndex >= 0 ? { current: previewIndex + 1, total: previewList.length } : undefined}
        />
      )}
    </div>
  )
}
