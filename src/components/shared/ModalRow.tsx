'use client'

import { useId, type ReactNode } from 'react'
import { Icon } from "@/components/ui/Icon"
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

/**
 * Dropdown-Feld für Formulare: Label darüber, Trigger im Look von Input/Select,
 * Optionen (meist `ModalOptionList`) in einem Popover in Feldbreite.
 */
export const ModalRow = ({ label, displayValue, placeholder, open, onOpenChange, disabled = false, autoFocus = false, children }: {
  label: string
  displayValue?: string
  placeholder?: string
  open: boolean
  onOpenChange: (v: boolean) => void
  disabled?: boolean
  autoFocus?: boolean
  children: ReactNode
}) => {
  const id = useId()
  return (
    <div className="grid w-full min-w-0 gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Popover open={disabled ? false : open} onOpenChange={disabled ? undefined : onOpenChange}>
        <PopoverTrigger
          id={id}
          disabled={disabled}
          autoFocus={autoFocus}
          className={cn(
            'h-5 w-full min-w-0 flex items-center gap-2 rounded-md border border-input bg-transparent px-2 py-1 text-sm text-left transition-colors outline-none focus:border-ring focus:ring-2 focus:ring-ring/50',
            disabled ? 'cursor-not-allowed bg-input/50 opacity-50' : 'cursor-pointer',
          )}
        >
          <span className={cn('flex-1 min-w-0 truncate', displayValue ? 'text-foreground' : 'text-muted-foreground')}>
            {displayValue ?? placeholder ?? '—'}
          </span>
          <Icon name="expand_more" size={16} className="text-muted-foreground shrink-0" />
        </PopoverTrigger>
        {!disabled && (
          <PopoverContent dropdown className="p-1.5 w-[var(--anchor-width)] overflow-y-auto" align="start">
            {children}
          </PopoverContent>
        )}
      </Popover>
    </div>
  )
}
