'use client'

import { Icon } from "@/components/ui/Icon"
import { CheckboxBox } from '@/components/berichte/CheckboxRow'
import { Button } from '@/components/ui/button'
import { IconButton } from '@/components/ui/icon-button'
import { cn, fullName } from '@/lib/utils'
import type { Schueler } from '@/types/domain'

// Eine Liste für Auswahl (Checkbox) und Kommentar/Vorschau pro Schüler*in.
// Ohne `hasKommentar` entfällt der Kommentar-Indikator (nur Vorschau).
export const BerichtSchuelerListe = ({
  students,
  excludedIds,
  onToggle,
  onToggleAll,
  hasKommentar,
  offeneFor,
  hinweisFor,
  onPreview,
}: {
  students: Schueler[]
  excludedIds: Set<string>
  onToggle: (studentId: string) => void
  onToggleAll: () => void
  hasKommentar?: (studentId: string) => boolean
  /** Anzahl unbeurteilter Lernziele (leer im Bericht). */
  offeneFor?: (studentId: string) => number
  /** Freier Warnhinweis als Badge, z. B. „Keine Bewertungen“. */
  hinweisFor?: (studentId: string) => string | null
  onPreview: (studentId: string) => void
}) => {
  const includedCount = students.filter(s => !excludedIds.has(s.id)).length
  const allSelected = students.length > 0 && includedCount === students.length

  return (
    <div className="rounded-2xl border border-border bg-card overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-2 border-b border-border">
        <h5>Schüler*innen</h5>
        <span className="text-sm text-muted-foreground">{includedCount} / {students.length}</span>
        {students.length > 1 && (
          <Button variant="secondary" onClick={onToggleAll} className="ml-auto">
            {allSelected ? 'Alle abwählen' : 'Alle auswählen'}
          </Button>
        )}
      </div>

      {students.length === 0 ? (
        <p className="px-4 py-2 text-sm text-muted-foreground">Keine Schüler*innen in dieser Klasse.</p>
      ) : (
        <div className="divide-y divide-border/40">
          {students.map(s => {
            const isIncluded = !excludedIds.has(s.id)
            const kommentiert = hasKommentar?.(s.id)
            const offen = offeneFor?.(s.id) ?? 0
            const hinweis = isIncluded
              ? offen > 0
                ? offen === 1 ? '1 Lernziel offen' : `${offen} Lernziele offen`
                : hinweisFor?.(s.id) ?? null
              : null
            return (
              <div key={s.id} className="flex items-center transition-colors hover:bg-accent/20">
                <button
                  type="button"
                  onClick={() => onToggle(s.id)}
                  aria-pressed={isIncluded}
                  className={cn(
                    'flex flex-1 min-w-0 items-center gap-3 self-stretch px-4 py-1 text-left',
                    !isIncluded && 'opacity-40',
                  )}
                >
                  <CheckboxBox checked={isIncluded} />
                  <span className="truncate text-sm text-foreground">{fullName(s)}</span>
                  {hinweis && (
                    <span className="ml-auto flex shrink-0 items-center gap-1 rounded-full bg-status-partial-soft px-2 py-0.5 text-xs font-medium text-status-partial-fg">
                      <Icon name="warning" size={16} />
                      {hinweis}
                    </span>
                  )}
                </button>
                <div className="flex shrink-0 items-center gap-3 py-1 pr-4">
                  {hasKommentar && (
                    <span className="flex items-center gap-2 text-xs text-muted-foreground">
                      <span className={cn('size-2 rounded-full', kommentiert ? 'bg-status-reached' : 'bg-muted-foreground/30')} />
                      {kommentiert ? 'kommentiert' : 'ohne Kommentar'}
                    </span>
                  )}
                  <IconButton
                    onClick={() => onPreview(s.id)}
                    aria-label={`Vorschau ${fullName(s)}`}
                    title="Vorschau"
                    className="size-4"
                  >
                    <Icon name="visibility" size={16} />
                  </IconButton>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
