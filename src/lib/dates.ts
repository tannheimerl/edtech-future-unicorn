/**
 * Heutiges Datum als `YYYY-MM-DD` in lokaler Zeit.
 * `new Date().toISOString()` wäre UTC: zwischen Mitternacht und ~2 Uhr
 * (CET/CEST) ergäbe das noch den Vortag, womit Fälligkeits-Vergleiche
 * und Statistik-Stichtage einen Tag lang falsch wären.
 */
export const todayISO = (): string => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/**
 * Zeitstempel `YYYY-MM-DD-HHMMSS` in lokaler Zeit für Dateinamen von
 * Sicherungen (nur Ziffern und Bindestriche, so prüft ihn auch die Rust-Seite).
 */
export const nowStamp = (): string => {
  const d = new Date()
  const time = [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join('')
  return `${todayISO()}-${time}`
}

/**
 * Formatiert ein `YYYY-MM-DD`-Datum lokalisiert (de-CH).
 * Hängt `T00:00:00` an, damit der String als lokale Zeit geparst wird —
 * `new Date('2026-03-12')` wäre UTC-Mitternacht und könnte je nach
 * Zeitzone auf den Vortag fallen.
 */
export const formatDateCH = (isoDate: string, options?: Intl.DateTimeFormatOptions): string => {
  // Altdaten können ein leeres Datum haben — dann „–“ statt „Invalid Date“.
  if (!isoDate) return '–'
  return new Date(isoDate + 'T00:00:00').toLocaleDateString('de-CH', options)
}

/**
 * Tage von heute bis `isoDate` (negativ = vergangen, 0 = heute).
 * Rechnet über UTC-Mitternacht beider Kalendertage, damit Sommerzeit-
 * Wechsel (23/25-Stunden-Tage) das Ergebnis nicht verschieben.
 */
export const daysUntil = (isoDate: string, today: string = todayISO()): number => {
  const toUtc = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number)
    return Date.UTC(y, m - 1, d)
  }
  return Math.round((toUtc(isoDate) - toUtc(today)) / 86_400_000)
}

/** Relative Tagesangabe: "heute", "morgen", "gestern", "in 3 Tagen", "vor 5 Tagen". */
export const formatRelativeDays = (days: number): string => {
  if (Number.isNaN(days)) return '' // kein Datum (Altdaten)
  if (days === 0) return 'heute'
  if (days === 1) return 'morgen'
  if (days === -1) return 'gestern'
  return days > 0 ? `in ${days} Tagen` : `vor ${-days} Tagen`
}
