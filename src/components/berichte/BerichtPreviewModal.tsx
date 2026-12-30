'use client'

import { useEffect, useRef, useState } from 'react'
import { Icon } from "@/components/ui/Icon"
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { IconButton } from '@/components/ui/icon-button'
import { Textarea } from '@/components/ui/textarea'
import { buildSchuelerBerichtProps, generatePdfBlob } from '@/lib/berichtUtils'
import { useData } from '@/contexts/DataContext'
import { fullName } from '@/lib/utils'
import type { Fach, Klasse, Lernziel, Schueler, Pruefung } from '@/types/domain'

type Props = {
  open: boolean
  onClose: () => void
  student: Schueler
  klasse: Klasse
  fach: Fach
  pruefung: Pick<Pruefung, 'id' | 'name' | 'datum' | 'schuelerIds'>
  activeLz: Lernziel[]
  kommentar: string
  onKommentarChange: (value: string) => void
  inspirationNotes?: { label: string; text: string }[]
  themaKommentar?: string
  onPrev?: () => void
  onNext?: () => void
  position?: { current: number; total: number }
}

export const BerichtPreviewModal = ({
  open,
  onClose,
  student,
  klasse,
  fach,
  pruefung,
  activeLz,
  kommentar,
  onKommentarChange,
  inspirationNotes,
  themaKommentar,
  onPrev,
  onNext,
  position,
}: Props) => {
  const { berichtIcons } = useData()
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [fehler, setFehler] = useState(false)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const currentUrlRef = useRef<string | null>(null)
  // Für wen zuletzt gerendert wurde (null = Vorschau zu): neues Kind → sofort,
  // nur Kommentar geändert → entprellt.
  const gerendertFuerRef = useRef<string | null>(null)

  // Cleanup blob URL on unmount
  useEffect(() => {
    return () => {
      if (currentUrlRef.current) URL.revokeObjectURL(currentUrlRef.current)
    }
  }, [])

  useEffect(() => {
    if (!open) {
      gerendertFuerRef.current = null
      if (currentUrlRef.current) {
        URL.revokeObjectURL(currentUrlRef.current)
        currentUrlRef.current = null
        setPreviewUrl(null)
      }
      return
    }

    // Beim Öffnen und beim Blättern zu einem anderen Kind sofort rendern —
    // sonst bliebe kurz (oder ganz) das PDF des vorherigen Kindes stehen.
    const sofort = gerendertFuerRef.current !== student.id
    gerendertFuerRef.current = student.id
    let veraltet = false

    if (debounceRef.current) clearTimeout(debounceRef.current)

    const run = async () => {
      setIsLoading(true)
      setFehler(false)
      try {
        // Derselbe Inhalt wie beim Download (inkl. Datum der Prüfung).
        const props = buildSchuelerBerichtProps({ student, klasse, fach, pruefung, lernziele: activeLz, kommentar })
        const blob = await generatePdfBlob(props, berichtIcons)
        if (veraltet) return // inzwischen anderes Kind / neuer Kommentar
        const url = URL.createObjectURL(blob)
        if (currentUrlRef.current) URL.revokeObjectURL(currentUrlRef.current)
        currentUrlRef.current = url
        setPreviewUrl(url)
      } catch (err) {
        console.error('Bericht-Vorschau fehlgeschlagen:', err)
        if (!veraltet) setFehler(true)
      } finally {
        if (!veraltet) setIsLoading(false)
      }
    }

    if (sofort) {
      run()
    } else {
      debounceRef.current = setTimeout(run, 600)
    }

    return () => {
      veraltet = true
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  // Neu gerendert wird beim Öffnen, beim Wechsel des Kindes und bei
  // Kommentar-Änderungen; die übrigen Props hängen an diesen.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, kommentar, student.id])

  const hasInspiration = !!themaKommentar || (inspirationNotes && inspirationNotes.length > 0)

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent
        showCloseButton={false}
        className="sm:max-w-4xl p-0 overflow-hidden h-[85vh] gap-0"
      >
        <div className="grid grid-cols-1 sm:grid-cols-[3fr_2fr] h-full overflow-hidden">
          {/* Left: PDF preview */}
          <div className="relative bg-muted/30 border-b sm:border-b-0 sm:border-r border-border h-[45vh] sm:h-full overflow-hidden">
            {isLoading && (
              <div className="absolute inset-0 flex items-center justify-center bg-background/60 z-10">
                <Icon name="progress_activity" size={24} className="animate-spin text-muted-foreground" />
              </div>
            )}
            {previewUrl && (
              <iframe
                src={previewUrl}
                className="w-full h-full"
                style={{ border: 'none' }}
              />
            )}
            {fehler && !isLoading ? (
              <div className="absolute inset-0 flex items-center justify-center bg-background/80 px-6 text-center">
                <p className="text-sm text-muted-foreground">
                  Die Vorschau konnte nicht erstellt werden. Prüfe die Bericht-Icons unter Einstellungen oder versuche es erneut.
                </p>
              </div>
            ) : !previewUrl && !isLoading && (
              <div className="absolute inset-0 flex items-center justify-center">
                <p className="text-sm text-muted-foreground">Vorschau wird geladen…</p>
              </div>
            )}
          </div>

          {/* Right: Comment input */}
          <div className="flex flex-col gap-3 p-4 overflow-y-auto">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {position && (
                  <IconButton
                    onClick={onPrev}
                    disabled={!onPrev}
                    className="text-muted-foreground shrink-0"
                    aria-label="Vorherige*r Schüler*in"
                  >
                    <Icon name="chevron_left" size={16} />
                  </IconButton>
                )}
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground truncate">
                    {fullName(student)}
                  </p>
                  <p className="text-xs text-muted-foreground truncate">
                    {pruefung.name}{position ? ` · ${position.current} / ${position.total}` : ''}
                  </p>
                </div>
                {position && (
                  <IconButton
                    onClick={onNext}
                    disabled={!onNext}
                    className="text-muted-foreground shrink-0"
                    aria-label="Nächste*r Schüler*in"
                  >
                    <Icon name="chevron_right" size={16} />
                  </IconButton>
                )}
              </div>
              <IconButton
                onClick={onClose}
                className="text-muted-foreground shrink-0"
                aria-label="Vorschau schliessen"
              >
                <Icon name="close" size={16} />
              </IconButton>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">Kommentar</label>
              <Textarea
                value={kommentar}
                onChange={e => onKommentarChange(e.target.value)}
                placeholder="Persönlicher Kommentar für den Elternbericht…"
                rows={6}
                autoFocus
                className="field-sizing-fixed resize-none"
              />
            </div>

            {hasInspiration && (
              <div className="rounded-md bg-muted/50 px-3 py-2 space-y-1">
                <p className="text-xs font-medium text-muted-foreground">Notizen aus der Beurteilung</p>
                {themaKommentar && (
                  <p className="text-xs text-muted-foreground italic">{themaKommentar}</p>
                )}
                {inspirationNotes?.map((n, i) => (
                  <p key={i} className="text-xs text-muted-foreground">
                    <span className="font-medium not-italic">{n.label}: </span>
                    <span className="italic">{n.text}</span>
                  </p>
                ))}
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
