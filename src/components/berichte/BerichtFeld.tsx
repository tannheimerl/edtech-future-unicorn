'use client'

// Gemeinsame Trigger-Optik der Auswahlfelder (Fach, Lernkontrolle, Lernziele).
export const FELD_TRIGGER =
  'flex w-full min-w-0 items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-left text-sm transition-colors hover:bg-accent/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50'

// Beschriftetes Auswahlfeld: Label oben, Feld darunter.
export const BerichtFeld = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="min-w-0 space-y-1">
    <span className="text-xs text-muted-foreground">{label}</span>
    {children}
  </div>
)
