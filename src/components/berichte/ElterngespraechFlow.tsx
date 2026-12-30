'use client'

import { useMemo, useState } from 'react'
import { Icon } from '@/components/ui/Icon'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/shared/EmptyState'
import { useData } from '@/contexts/DataContext'
import { fullName } from '@/lib/utils'
import { formatDateCH, todayISO } from '@/lib/dates'
import { collectStatCells } from '@/lib/statistik'
import { elterngespraechFuerFach } from '@/lib/elterngespraech'
import { downloadElterngespraeche, sanitizeFilename } from '@/lib/berichtUtils'
import { toast } from '@/lib/toast'
import type { ElterngespraechPDFProps } from '@/components/berichte/ElterngespraechPDF'
import { BerichtFeld } from '@/components/berichte/BerichtFeld'
import { FachPicker } from '@/components/berichte/FachPicker'
import { BerichtSchuelerListe } from '@/components/berichte/BerichtSchuelerListe'
import { ElterngespraechPreviewModal } from '@/components/berichte/ElterngespraechPreviewModal'

// Standardisiertes Dokument fürs Elterngespräch: pro Fach ein Bericht über das
// ganze Schuljahr (alle Prüfungen der Klasse, G + A), Kind vs. Klassenschnitt.
// Gleiche Daten wie das Statistik-Dashboard mit Filter „Fach“.
export const ElterngespraechFlow = ({ klassId }: { klassId: string }) => {
  const {
    getClass,
    getStudentsForClass,
    getPruefungenForKlasse,
    faecher,
    lernziele,
    lernkontrollen,
  } = useData()

  const klasse = getClass(klassId)!
  const students = getStudentsForClass(klassId)
  const pruefungen = useMemo(
    // Wie in der Statistik: nur abgeschlossene Lernkontrollen zählen.
    () => getPruefungenForKlasse(klassId)
      .filter(p => p.status === 'abgeschlossen')
      .sort((a, b) => a.datum.localeCompare(b.datum)),
    [getPruefungenForKlasse, klassId],
  )

  // Fach ist Pflicht; Fallback aufs erste Fach erst zur Renderzeit (Daten laden asynchron).
  const [chosenFachId, setChosenFachId] = useState<string | null>(null)
  const faecherMitPruefungen = faecher.filter(f => pruefungen.some(p => p.fachId === f.id))
  const fach =
    faecherMitPruefungen.find(f => f.id === chosenFachId) ?? faecherMitPruefungen[0] ?? null
  const fachId = fach?.id ?? ''

  const [excludedStudentIds, setExcludedStudentIds] = useState<Set<string>>(new Set())
  const [isGenerating, setIsGenerating] = useState(false)
  const [previewStudentId, setPreviewStudentId] = useState<string | null>(null)

  // Daten pro Kind; Klassenbasis (gleiches Fach, alle Kinder) nur einmal.
  const datenByStudent = new Map<string, ReturnType<typeof elterngespraechFuerFach>>()
  if (fachId) {
    const basis = { pruefungen, students, lernziele, lernkontrollen }
    // Klassenwerte: ohne RILZ-Prüfungen und ohne RILZ-Kinder in ihrem RILZ-Fach.
    const klasseCells = collectStatCells({ ...basis, fachId, schuelerId: '', pruefungId: '', kat: 'all', klassenwerte: true })
    for (const s of students) {
      datenByStudent.set(s.id, elterngespraechFuerFach({ ...basis, faecher, fachId, schuelerId: s.id, klasseCells }))
    }
  }

  const hatDaten = (studentId: string) => !!datenByStudent.get(studentId)
  const selectedStudents = students.filter(s => !excludedStudentIds.has(s.id))
  const targetStudents = selectedStudents.filter(s => hatDaten(s.id))
  const ohneDatenCount = selectedStudents.length - targetStudents.length
  const allStudentsSelected = students.length > 0 && excludedStudentIds.size === 0
  const canDownload = !!fach && targetStudents.length > 0 && !isGenerating

  const pdfPropsFor = (studentId: string): ElterngespraechPDFProps | null => {
    const student = students.find(s => s.id === studentId)
    const daten = datenByStudent.get(studentId)
    if (!student || !daten || !fach) return null
    return {
      schuelerName: fullName(student),
      klasseName: klasse.name,
      datum: formatDateCH(todayISO()),
      auswahl: `${fach.name} · Schuljahr`,
      daten,
    }
  }

  const toggleStudent = (studentId: string) => {
    setExcludedStudentIds(prev => {
      const next = new Set(prev)
      if (next.has(studentId)) next.delete(studentId)
      else next.add(studentId)
      return next
    })
  }

  const toggleAllStudents = () => {
    setExcludedStudentIds(allStudentsSelected ? new Set(students.map(s => s.id)) : new Set())
  }

  const handleDownload = async () => {
    if (!canDownload || !fach) return
    setIsGenerating(true)
    try {
      const baseFilename = `${sanitizeFilename(klasse.name)}_${sanitizeFilename(fach.name)}`
      const gespeichert = await downloadElterngespraeche(
        targetStudents.map(student => ({
          filename: `Elterngespraech_${sanitizeFilename(fullName(student))}_${sanitizeFilename(fach.name)}.pdf`,
          props: pdfPropsFor(student.id)!,
        })),
        `Elterngespraeche_${baseFilename}.zip`,
        `Gesamt_Elterngespraeche_${baseFilename}.pdf`,
      )
      if (gespeichert) toast.success(targetStudents.length === 1 ? 'PDF gespeichert.' : 'PDFs gespeichert.')
    } catch (err) {
      console.error(err)
      toast.error('PDF konnte nicht erstellt werden.')
    } finally {
      setIsGenerating(false)
    }
  }

  if (faecherMitPruefungen.length === 0 || !fach) {
    return (
      <EmptyState
        icon={<Icon name="description" size={24} className="text-accent-foreground" />}
        title="Noch keine Lernkontrollen"
        description="Sobald die Klasse eine Lernkontrolle hat, kannst du hier Dokumente fürs Elterngespräch erstellen."
      />
    )
  }

  const previewStudent = previewStudentId ? students.find(s => s.id === previewStudentId) : undefined
  // Vor/Zurück wie bei den Lernberichten: durch die Auswahl, sonst die ganze Klasse.
  const previewList = previewStudent && !excludedStudentIds.has(previewStudent.id) ? selectedStudents : students
  const previewIndex = previewStudent ? previewList.indexOf(previewStudent) : -1

  const hint = selectedStudents.length === 0 && students.length > 0
    ? 'Bitte mindestens eine*n Schüler*in wählen.'
    : targetStudents.length === 0
      ? `In ${fach.name} ist für die Auswahl noch nichts bewertet.`
      : null

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-2 rounded-2xl border border-border bg-card p-3 sm:grid-cols-[12rem_1fr] sm:items-end">
        <BerichtFeld label="Fach">
          <FachPicker
            faecher={faecherMitPruefungen}
            allFachIds={faecher.map(f => f.id)}
            selectedId={fach.id}
            onSelect={id => id && setChosenFachId(id)}
            allowAll={false}
          />
        </BerichtFeld>
        <p className="text-sm text-muted-foreground sm:pb-2">
          Alle Prüfungen in {fach.name} in diesem Schuljahr, im Vergleich zum Klassenschnitt.
        </p>
      </div>

      <BerichtSchuelerListe
        students={students}
        excludedIds={excludedStudentIds}
        onToggle={toggleStudent}
        onToggleAll={toggleAllStudents}
        hinweisFor={id => (hatDaten(id) ? null : 'Keine Bewertungen')}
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
                  {targetStudents.length === 1 ? '1 Dokument' : `${targetStudents.length} Dokumente`}
                  <span className="text-muted-foreground font-normal"> · {fach.name}</span>
                </p>
                {(targetStudents.length > 1 || ohneDatenCount > 0) && (
                  <p className="text-xs text-muted-foreground">
                    {[
                      targetStudents.length > 1 && 'ZIP mit Einzeldokumenten und Gesamt-PDF',
                      ohneDatenCount > 0 && `${ohneDatenCount} ohne Bewertungen übersprungen`,
                    ].filter(Boolean).join(' · ')}
                  </p>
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

      {previewStudent && (
        <ElterngespraechPreviewModal
          onClose={() => setPreviewStudentId(null)}
          vorschauKey={`${previewStudent.id}:${fach.id}`}
          schuelerName={fullName(previewStudent)}
          fachName={fach.name}
          pdfProps={pdfPropsFor(previewStudent.id)}
          onPrev={previewIndex > 0 ? () => setPreviewStudentId(previewList[previewIndex - 1].id) : undefined}
          onNext={previewIndex >= 0 && previewIndex < previewList.length - 1 ? () => setPreviewStudentId(previewList[previewIndex + 1].id) : undefined}
          position={previewList.length > 1 && previewIndex >= 0 ? { current: previewIndex + 1, total: previewList.length } : undefined}
        />
      )}
    </div>
  )
}
