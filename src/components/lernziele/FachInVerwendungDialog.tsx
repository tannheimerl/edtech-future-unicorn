'use client'

import { Button } from '@/components/ui/button'
import { Modal } from '@/components/shared/Modal'
import { formatDateCH } from '@/lib/dates'
import type { Klasse, Pruefung } from '@/types/domain'

type FachInVerwendungDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  fachName: string
  pruefungen: Pruefung[]
  classes: Klasse[]
}

// Hinweis statt Löschen: Ein Fach, das noch in Lernkontrollen von Klassen
// steckt, würde beim Löschen alle diese Lernkontrollen samt Beurteilungen
// mitnehmen. Erst wenn sie (in den Klassen) gelöscht sind, geht es.
export const FachInVerwendungDialog = ({
  open,
  onOpenChange,
  fachName,
  pruefungen,
  classes,
}: FachInVerwendungDialogProps) => {
  const klasseName = (id: string) => classes.find((k) => k.id === id)?.name ?? 'Klasse'
  const sortiert = [...pruefungen].sort((a, b) =>
    klasseName(a.klasseId).localeCompare(klasseName(b.klasseId), 'de', { numeric: true }) || a.datum.localeCompare(b.datum))

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Fach kann nicht gelöscht werden"
      description={`„${fachName}“ wird in ${pruefungen.length === 1 ? 'einer Lernkontrolle' : `${pruefungen.length} Lernkontrollen`} von Klassen verwendet. Beim Löschen gingen diese samt allen Beurteilungen verloren. Lösche zuerst die Lernkontrollen in den Klassen, falls du das Fach wirklich nicht mehr brauchst.`}
      size="sm"
      footer={<Button onClick={() => onOpenChange(false)}>Verstanden</Button>}
    >
      <ul className="grid gap-1 text-sm">
        {sortiert.map((p) => (
          <li key={p.id} className="flex justify-between gap-3">
            <span className="truncate">
              <span className="font-medium">{klasseName(p.klasseId)}</span> · {p.name}
            </span>
            <span className="shrink-0 text-muted-foreground">{p.datum ? formatDateCH(p.datum) : '–'}</span>
          </li>
        ))}
      </ul>
    </Modal>
  )
}
