'use client'

import { useState } from 'react'
import { Icon } from "@/components/ui/Icon"
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { FELD_TRIGGER } from '@/components/berichte/BerichtFeld'
import { cn, getFachColor } from '@/lib/utils'
import type { Fach } from '@/types/domain'

// Einfachauswahl des Fachs, grenzt die Lernkontrollen ein (null = alle Fächer).
// `allowAll={false}` blendet „Alle Fächer“ aus (Fach ist dann Pflicht).
export const FachPicker = ({
  faecher,
  allFachIds,
  selectedId,
  onSelect,
  allowAll = true,
}: {
  faecher: Fach[]
  allFachIds: string[]
  selectedId: string | null
  onSelect: (id: string | null) => void
  allowAll?: boolean
}) => {
  const [open, setOpen] = useState(false)
  const selected = faecher.find(f => f.id === selectedId)
  const options: { id: string | null; label: string; dot?: string }[] = [
    ...(allowAll ? [{ id: null, label: 'Alle Fächer' }] : []),
    ...faecher.map(f => ({ id: f.id, label: f.name, dot: getFachColor(f.id, allFachIds, f.colorIndex).dot })),
  ]
  const selectedDot = options.find(o => o.id === selectedId)?.dot

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className={FELD_TRIGGER}>
        {selectedDot && <span className={cn('size-2 shrink-0 rounded-full', selectedDot)} />}
        <span className="flex-1 truncate font-medium text-foreground">{selected?.name ?? 'Alle Fächer'}</span>
        <Icon name="expand_more" size={16} className="shrink-0 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent dropdown align="start" className="w-(--anchor-width) min-w-48 p-1.5">
        <div className="flex max-h-80 min-h-0 flex-col gap-0.5 overflow-y-auto">
          {options.map(o => {
            const isSelected = o.id === selectedId
            return (
              <button
                key={o.id ?? '__alle__'}
                type="button"
                onClick={() => {
                  onSelect(o.id)
                  setOpen(false)
                }}
                className={cn(
                  'flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm transition-colors',
                  isSelected ? 'bg-primary/10 font-medium text-primary' : 'text-foreground hover:bg-muted/60',
                )}
              >
                <span className={cn('size-2 shrink-0 rounded-full', o.dot)} />
                <span className="flex-1 truncate">{o.label}</span>
              </button>
            )
          })}
        </div>
      </PopoverContent>
    </Popover>
  )
}
