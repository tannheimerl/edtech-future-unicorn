'use client'

import { useEffect, useRef, useState } from 'react'
import { Icon } from '@/components/ui/Icon'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { IconButton } from '@/components/ui/icon-button'
import { generateElterngespraechPdfBlob } from '@/lib/berichtUtils'
import type { ElterngespraechPDFProps } from '@/components/berichte/ElterngespraechPDF'

// PDF-Vorschau eines Elterngespräch-Dokuments mit Vor/Zurück durch die Auswahl.
export const ElterngespraechPreviewModal = ({
  onClose,
  vorschauKey,
  schuelerName,
  fachName,
  pdfProps,
  onPrev,
  onNext,
  position,
}: {
  onClose: () => void
  /** Identifiziert das Dokument (Kind × Fach); bei Wechsel wird neu gerendert. */
  vorschauKey: string
  schuelerName: string
  fachName: string
  /** `null`, wenn das Kind im Fach noch nichts bewertet hat. */
  pdfProps: ElterngespraechPDFProps | null
  onPrev?: () => void
  onNext?: () => void
  position?: { current: number; total: number }
}) => {
  // Gerendertes PDF samt Schlüssel; „lädt“ wird zur Renderzeit abgeleitet.
  const [preview, setPreview] = useState<{ key: string; url: string } | null>(null)
  // Schlüssel des Dokuments, dessen Erstellung fehlgeschlagen ist (statt Endlos-Spinner).
  const [fehlerKey, setFehlerKey] = useState<string | null>(null)
  const urlRef = useRef<string | null>(null)
  const fehler = fehlerKey === vorschauKey
  const isLoading = !!pdfProps && preview?.key !== vorschauKey && !fehler

  useEffect(() => {
    if (!pdfProps) return
    let cancelled = false
    generateElterngespraechPdfBlob(pdfProps).then(blob => {
      if (cancelled) return
      const url = URL.createObjectURL(blob)
      if (urlRef.current) URL.revokeObjectURL(urlRef.current)
      urlRef.current = url
      setPreview({ key: vorschauKey, url })
    }).catch(err => {
      console.error('Elterngespräch-Vorschau fehlgeschlagen:', err)
      if (!cancelled) setFehlerKey(vorschauKey)
    })
    return () => {
      cancelled = true
    }
  // pdfProps wird bei jedem Render neu berechnet; neu gerendert wird nur,
  // wenn sich das Dokument (Kind × Fach) ändert.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vorschauKey])

  useEffect(() => () => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current)
  }, [])

  return (
    <Dialog open onOpenChange={o => { if (!o) onClose() }}>
      <DialogContent showCloseButton={false} className="sm:max-w-3xl p-0 overflow-hidden h-[85vh] gap-0 flex flex-col">
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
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
              <p className="text-sm font-semibold text-foreground truncate">{schuelerName}</p>
              <p className="text-xs text-muted-foreground truncate">
                Elterngespräch · {fachName}{position ? ` · ${position.current} / ${position.total}` : ''}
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
          <IconButton onClick={onClose} className="text-muted-foreground shrink-0" aria-label="Schliessen">
            <Icon name="close" size={16} />
          </IconButton>
        </div>

        <div className="relative flex-1 min-h-0 bg-muted/30">
          {!pdfProps ? (
            <div className="absolute inset-0 flex items-center justify-center p-6">
              <p className="text-sm text-muted-foreground text-center">
                In {fachName} ist für {schuelerName} noch nichts bewertet — es wird kein Dokument erstellt.
              </p>
            </div>
          ) : (
            <>
              {isLoading && (
                <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/60">
                  <Icon name="progress_activity" size={24} className="animate-spin text-muted-foreground" />
                </div>
              )}
              {fehler ? (
                <div className="absolute inset-0 flex items-center justify-center p-6">
                  <p className="text-sm text-muted-foreground text-center">
                    Das Dokument konnte nicht erstellt werden. Bitte versuche es erneut.
                  </p>
                </div>
              ) : (
                preview && <iframe src={preview.url} className="h-full w-full" style={{ border: 'none' }} />
              )}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
