'use client'

import { Icon } from "@/components/ui/Icon"
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { CheckboxRow } from '@/components/berichte/CheckboxRow'
import { FELD_TRIGGER } from '@/components/berichte/BerichtFeld'
import { cn } from '@/lib/utils'
import type { Lernziel } from '@/types/domain'

const GRUPPEN = [
  { kategorie: 'grundlegend', label: 'Grundlegend' },
  { kategorie: 'anspruchsvoll', label: 'Anspruchsvoll' },
] as const

// Auswahlfeld „Alle 4“ / „3 von 4“; die Lernziel-Auswahl öffnet sich als Popover.
export const LernzielePicker = ({
  lernziele,
  excludedIds,
  onToggle,
}: {
  lernziele: Lernziel[]
  excludedIds: Set<string>
  onToggle: (lzId: string) => void
}) => {
  const activeCount = lernziele.filter(lz => !excludedIds.has(lz.id)).length
  const isFiltered = activeCount < lernziele.length
  const label = lernziele.length === 0
    ? 'Keine'
    : isFiltered ? `${activeCount} von ${lernziele.length}` : `Alle ${lernziele.length}`

  return (
    <Popover>
      <PopoverTrigger className={FELD_TRIGGER} disabled={lernziele.length === 0}>
        <span className={cn('flex-1 truncate font-medium', isFiltered ? 'text-primary' : 'text-foreground')}>
          {label}
        </span>
        <Icon name="expand_more" size={16} className="shrink-0 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent dropdown align="start" className="w-96 p-1.5">
        <div className="flex max-h-80 min-h-0 flex-col gap-0.5 overflow-y-auto">
          {GRUPPEN.map(({ kategorie, label }) => {
            const list = lernziele.filter(lz => lz.kategorie === kategorie)
            if (list.length === 0) return null
            return (
              <div key={kategorie} className="flex flex-col gap-0.5">
                <span className="px-3 pt-2 pb-1 text-xs font-semibold text-muted-foreground">{label}</span>
                {list.map(lz => (
                  <CheckboxRow key={lz.id} label={lz.label} isIncluded={!excludedIds.has(lz.id)} onToggle={() => onToggle(lz.id)} />
                ))}
              </div>
            )
          })}
        </div>
      </PopoverContent>
    </Popover>
  )
}
