import type { LezioExport, LezioExportLernziel, LernzielKategorie } from '@/types/domain'

/**
 * Einlesen von `.lezio`-Importdateien für Einzel- und Mehrfach-Import.
 *
 * Eine `.lezio`-Datei ist JSON mit genau einem Thema und dessen Lernzielen
 * (siehe {@link LezioExport}). Beim Mehrfach-Import können mehrere `.lezio`-Dateien
 * oder ein `.zip`-Archiv (Gegenstück zu `exportFach`) ausgewählt werden.
 */

/** Ein eingelesenes Thema samt Herkunft (Dateiname) für Fehlermeldungen/Anzeige. */
export type LezioImportItem = {
  source: string
  data: LezioExport
}

const KATEGORIEN: LernzielKategorie[] = ['grundlegend', 'anspruchsvoll']
const ungueltig = (): never => { throw new Error('Ungültiges Dateiformat') }
const istText = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0
const istTextListe = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string')
const istZahlenListe = (v: unknown): v is number[] =>
  Array.isArray(v) && v.every((x) => typeof x === 'number' && Number.isFinite(x))

/**
 * Parst und validiert den Inhalt einer einzelnen `.lezio`/`.json`-Datei.
 * Jedes Lernziel wird geprüft (Kategorie, Text), sonst wirft die Funktion und
 * die Datei wird ganz übersprungen — vorher wurde die Lernkontrolle angelegt
 * und ungültige Lernziele scheiterten danach einzeln an der Datenbank (halber
 * Import). Exporte bis 0.2.5 heissen `thema` statt `lernkontrolle`.
 */
export const parseLezio = (text: string): LezioExport => {
  const raw: unknown = JSON.parse(text)
  if (!raw || typeof raw !== 'object') return ungueltig()
  const d = raw as Record<string, unknown>
  const lk = (d.lernkontrolle ?? d.thema) as Record<string, unknown> | undefined
  if (d.version !== '1' || !istText(d.fachName) || !lk || typeof lk !== 'object' || !istText(lk.name)) return ungueltig()
  const rohLernziele = d.lernziele ?? []
  if (!Array.isArray(rohLernziele)) return ungueltig()
  const lernziele = rohLernziele.map((x): LezioExportLernziel => {
    if (!x || typeof x !== 'object') return ungueltig()
    const { kategorie, label, kriterien, beschreibung } = x as Record<string, unknown>
    if (!KATEGORIEN.includes(kategorie as LernzielKategorie) || !istText(label)) return ungueltig()
    return {
      kategorie: kategorie as LernzielKategorie,
      label: label.trim(),
      ...(istTextListe(kriterien) && kriterien.length > 0 ? { kriterien } : {}),
      ...(istText(beschreibung) ? { beschreibung } : {}),
    }
  })
  return {
    version: '1',
    exportedAt: typeof d.exportedAt === 'string' ? d.exportedAt : '',
    fachName: d.fachName.trim(),
    lernkontrolle: {
      name: lk.name.trim(),
      typ: lk.typ === 'rilz' ? 'rilz' : 'standard',
      stufe: istZahlenListe(lk.stufe) ? lk.stufe : [],
    },
    lernziele,
  }
}

const isLezioEntry = (name: string): boolean => {
  const lower = name.toLowerCase()
  return lower.endsWith('.lezio') || lower.endsWith('.json')
}

/**
 * Liest eine Liste ausgewählter Dateien ein. `.zip`-Archive werden entpackt und jede
 * enthaltene `.lezio`/`.json`-Datei verarbeitet. Ungültige Einträge werden gezählt
 * (`errors`), brechen den Import aber nicht ab.
 */
export const readLezioFiles = async (
  files: File[],
): Promise<{ items: LezioImportItem[]; errors: number }> => {
  const items: LezioImportItem[] = []
  let errors = 0

  for (const file of files) {
    if (file.name.toLowerCase().endsWith('.zip')) {
      try {
        const JSZip = (await import('jszip')).default
        const zip = await JSZip.loadAsync(file)
        const entries = Object.values(zip.files).filter((e) => !e.dir && isLezioEntry(e.name))
        for (const entry of entries) {
          try {
            items.push({ source: entry.name, data: parseLezio(await entry.async('string')) })
          } catch {
            errors++
          }
        }
      } catch {
        errors++
      }
    } else {
      try {
        items.push({ source: file.name, data: parseLezio(await file.text()) })
      } catch {
        errors++
      }
    }
  }

  return { items, errors }
}

/** Sentinel: in der Fächer-Zuordnung „neues Fach anlegen“ wählen. */
export const NEW_FACH = '__new__'

/** Baut die Erfolgsmeldung nach einem Import zusammen. */
export const importDoneMsg = (themen: number, neueFaecher: number, errors: number): string => {
  const teile = [`${themen} ${themen === 1 ? 'Lernkontrolle' : 'Lernkontrollen'} importiert`]
  if (neueFaecher > 0) teile.push(`${neueFaecher} ${neueFaecher === 1 ? 'neues Fach' : 'neue Fächer'} angelegt`)
  if (errors > 0) teile.push(`${errors} übersprungen`)
  return teile.join(' · ')
}
