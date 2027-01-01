'use client'

import { useState } from 'react'
import { Icon } from "@/components/ui/Icon"
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Highlight } from '@/components/shared/Highlight'
import { FELD_TRIGGER } from '@/components/berichte/BerichtFeld'
import { cn } from '@/lib/utils'
import { formatDateCH } from '@/lib/dates'
import type { Fach, Pruefung } from '@/types/domain'

// Ab dieser Anzahl Lernkontrollen bekommt das Dropdown ein Suchfeld.
const SEARCH_THRESHOLD = 8

// Dropdown zur Wahl der Lernkontrolle, nach Fach gruppiert (neueste zuerst).
export const LernkontrollePicker = ({
  faecher,
  pruefungen,
  selectedId,
  onSelect,
  showFach = true,
}: {
  faecher: Fach[]
  pruefungen: Pruefung[]
  selectedId: string | null
  onSelect: (id: string) => void
  /** Fachname im Feld zeigen — aus, wenn ein Fach-Filter das Fach schon nennt. */
  showFach?: boolean
}) => {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')

  const selected = pruefungen.find(p => p.id === selectedId)
  const selectedFach = selected ? faecher.find(f => f.id === selected.fachId) : undefined
  const showSearch = pruefungen.length >= SEARCH_THRESHOLD
  const query = search.trim().toLowerCase()

  const groups = faecher
    .map(f => ({
      fach: f,
      pruefungen: pruefungen.filter(p => p.fachId === f.id && (!query || p.name.toLowerCase().includes(query))),
    }))
    .filter(g => g.pruefungen.length > 0)
  const showGroupHeaders = new Set(pruefungen.map(p => p.fachId)).size > 1

  const handleOpenChange = (v: boolean) => {
    setOpen(v)
    if (!v) setSearch('')
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger className={FELD_TRIGGER}>
        {selected ? (
          <>
            {showFach && selectedFach && <span className="shrink-0 text-xs font-semibold text-muted-foreground">{selectedFach.name}</span>}
            <span className="flex-1 truncate font-medium text-foreground">{selected.name}</span>
            <span className="shrink-0 text-xs text-muted-foreground">{formatDateCH(selected.datum)}</span>
          </>
        ) : (
          <span className="flex-1 text-muted-foreground">Lernkontrolle wählen</span>
        )}
        <Icon name="expand_more" size={16} className="shrink-0 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent dropdown align="start" className="w-(--anchor-width) min-w-80 p-1.5">
        {showSearch && (
          <div className="shrink-0 px-1 pb-1.5">
            <input
              autoFocus
              placeholder="Suchen…"
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full rounded-md border border-border bg-transparent px-2 py-1.5 text-xs outline-none placeholder:text-muted-foreground"
            />
          </div>
        )}
        <div className="flex max-h-80 min-h-0 flex-col gap-0.5 overflow-y-auto">
          {groups.length === 0 && (
            <p className="px-3 py-2 text-xs text-muted-foreground">Keine Treffer.</p>
          )}
          {groups.map(({ fach, pruefungen: list }) => (
            <div key={fach.id} className="flex flex-col gap-0.5">
              {showGroupHeaders && <span className="px-3 pt-2 pb-1 text-xs font-semibold text-muted-foreground">{fach.name}</span>}
              {list.map(p => {
                const isSelected = p.id === selectedId
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      onSelect(p.id)
                      handleOpenChange(false)
                    }}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm transition-colors',
                      isSelected ? 'bg-primary/10 font-medium text-primary' : 'text-foreground hover:bg-muted/60',
                    )}
                  >
                    <span className="flex-1 truncate"><Highlight text={p.name} query={search} /></span>
                    <span className="shrink-0 text-xs text-muted-foreground">{formatDateCH(p.datum)}</span>
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}
