// Minimal pub/sub toast store — no external dependency. `toast.error/success`
// can be called from anywhere (event handlers, hooks, outside React state)
// and any mounted <Toaster /> will pick it up.

export type ToastItem = {
  id: string
  message: string
  variant: 'error' | 'success'
}

type Listener = (toasts: ToastItem[]) => void

let toasts: ToastItem[] = []
const listeners = new Set<Listener>()

const emit = () => listeners.forEach((listener) => listener(toasts))

export const subscribeToasts = (listener: Listener): (() => void) => {
  listeners.add(listener)
  listener(toasts)
  return () => { listeners.delete(listener) }
}

const push = (message: string, variant: ToastItem['variant']) => {
  const id = crypto.randomUUID()
  toasts = [...toasts, { id, message, variant }]
  emit()
  setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== id)
    emit()
  }, 5000)
}

export const toast = {
  error: (message: string) => push(message, 'error'),
  success: (message: string) => push(message, 'success'),
}

// Nach einem fehlgeschlagenen Write zeigt die Oberfläche (optimistisch
// aktualisiert) etwas, das nicht in der Datenbank steht. Der DataContext
// registriert hier sein reloadData: ein einziger, entprellter Reload pro
// Fehler-Serie holt den gespeicherten Stand zurück. reloadData wartet auf alle
// noch ausstehenden Writes — erfolgreich Gespeichertes geht dabei nicht verloren.
const RESYNC_DELAY_MS = 1000
let resync: (() => void) | null = null
let resyncTimer: ReturnType<typeof setTimeout> | null = null

export const registerDbResync = (fn: (() => void) | null): void => {
  resync = fn
}

// Generic write-failure notice used across the data hooks — the underlying
// SQLite error is logged to the console for debugging but never shown
// verbatim to the user, so a friendly, consistent message is used instead.
export const notifyDbError = (err?: unknown) => {
  if (err) console.error(err)
  if (resyncTimer) {
    clearTimeout(resyncTimer)
  } else {
    toast.error('Änderung konnte nicht gespeichert werden. Lezio zeigt wieder den gespeicherten Stand – bitte prüfe deine letzte Eingabe.')
  }
  resyncTimer = setTimeout(() => {
    resyncTimer = null
    resync?.()
  }, RESYNC_DELAY_MS)
}
