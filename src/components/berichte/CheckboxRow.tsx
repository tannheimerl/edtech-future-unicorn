'use client'

import { Icon } from "@/components/ui/Icon"
import { cn } from '@/lib/utils'

// Reine Checkbox-Optik (ohne eigenen Klick-Handler) für Zeilen, die selbst Buttons sind.
export const CheckboxBox = ({ checked }: { checked: boolean }) => (
  <span className={cn(
    'flex size-4 shrink-0 items-center justify-center rounded-sm border-2 transition-all',
    checked ? 'border-primary bg-primary' : 'border-muted-foreground/30 bg-background',
  )}>
    {checked && <Icon name="check" size={16} weight={700} className="text-primary-foreground" />}
  </span>
)

export const CheckboxRow = ({ label, isIncluded, onToggle }: { label: string; isIncluded: boolean; onToggle: () => void }) => (
  <button
    type="button"
    onClick={onToggle}
    className={cn(
      'flex items-center gap-3 w-full px-3 py-2 rounded-md text-left transition-colors hover:bg-muted/60',
      !isIncluded && 'opacity-40',
    )}
  >
    <CheckboxBox checked={isIncluded} />
    <span className="flex-1 text-sm">{label}</span>
  </button>
)
