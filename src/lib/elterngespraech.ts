import type { Fach, Lernkontrolle, Lernziel, LernzielKategorie, Pruefung, Schueler } from '@/types/domain'
import { formatDateCH } from '@/lib/dates'
import {
  collectStatCells,
  groupCells,
  schuelerKpis,
  staerkenLuecken,
  vergleichNach,
  type DashboardKpi,
  type StatCell,
} from '@/lib/statistik'

// Gemeinsames Datenmodell der Elterngespräch-Ansicht: Bildschirm-Dashboard und
// PDF rendern beide genau dieses Objekt, damit die Zahlen identisch sind.
// Enthält bewusst nur Werte des Kindes und den Klassenschnitt — keine Namen
// oder Einzelwerte anderer Kinder.

export type ElterngespraechVergleich = {
  id: string
  label: string
  kind: number | null
  schnitt: number | null
}

export type ElterngespraechLernziel = {
  key: string
  label: string
  kontext: string
  kategorie: LernzielKategorie
  kind: number
  schnitt: number
}

export type ElterngespraechDaten = {
  kpis: DashboardKpi[]
  vergleichTitel: string
  vergleich: ElterngespraechVergleich[]
  staerken: ElterngespraechLernziel[]
  luecken: ElterngespraechLernziel[]
}

export const buildElterngespraech = ({
  kindCells,
  klasseCells,
  faecher,
  pruefungen,
  lernziele,
}: {
  kindCells: StatCell[]
  /** Alle Zellen der Klasse mit denselben Filtern, aber ohne Schüler*in-Filter. */
  klasseCells: StatCell[]
  faecher: Fach[]
  pruefungen: Pruefung[]
  lernziele: Lernziel[]
}): ElterngespraechDaten => {
  const fachName = (id: string) => faecher.find((f) => f.id === id)?.name ?? 'Fach'
  const pruefung = (id: string) => pruefungen.find((p) => p.id === id)

  // Nur ein Fach im Spiel → pro Prüfung vergleichen, sonst pro Fach.
  const proPruefung = groupCells(kindCells, 'fachId').size <= 1
  const fachOrder = faecher.map((f) => f.id)
  const pruefungOrder = pruefungen.map((p) => p.id)
  const vergleich = vergleichNach(kindCells, klasseCells, proPruefung ? 'pruefungId' : 'fachId')
    .sort((a, b) =>
      proPruefung
        ? pruefungOrder.indexOf(a.id) - pruefungOrder.indexOf(b.id)
        : fachOrder.indexOf(a.id) - fachOrder.indexOf(b.id),
    )
    .map((v) => {
      const p = pruefung(v.id)
      return {
        ...v,
        label: proPruefung ? (p ? `${p.name} (${formatDateCH(p.datum)})` : 'Prüfung') : fachName(v.id),
      }
    })

  const { staerken, luecken } = staerkenLuecken(kindCells, klasseCells)
  const toLz = (r: (typeof staerken)[number]): ElterngespraechLernziel => {
    const p = pruefung(r.pruefungId)
    return {
      key: `${r.pruefungId}:${r.lernzielId}`,
      label: lernziele.find((l) => l.id === r.lernzielId)?.label ?? 'Lernziel',
      kontext: p ? `${fachName(p.fachId)} · ${p.name}` : '',
      kategorie: r.kategorie,
      kind: r.kind,
      schnitt: r.schnitt,
    }
  }

  return {
    kpis: schuelerKpis(kindCells, klasseCells),
    vergleichTitel: proPruefung ? 'Vergleich pro Prüfung' : 'Vergleich pro Fach',
    vergleich,
    staerken: staerken.map(toLz),
    luecken: luecken.map(toLz),
  }
}

/**
 * Standardisiertes Elterngespräch des Berichte-Tabs: ein Fach, ganzes
 * Schuljahr (alle Prüfungen der Klasse), G + A. `null`, wenn das Kind in
 * diesem Fach noch nichts bewertet ist.
 */
export const elterngespraechFuerFach = ({
  pruefungen,
  students,
  lernziele,
  lernkontrollen,
  faecher,
  fachId,
  schuelerId,
  klasseCells,
}: {
  pruefungen: Pruefung[]
  students: Schueler[]
  lernziele: Lernziel[]
  lernkontrollen: Lernkontrolle[]
  faecher: Fach[]
  fachId: string
  schuelerId: string
  /** `collectStatCells` desselben Fachs für die ganze Klasse — einmal berechnen. */
  klasseCells: StatCell[]
}): ElterngespraechDaten | null => {
  const kindCells = collectStatCells({
    pruefungen,
    students,
    lernziele,
    lernkontrollen,
    fachId,
    schuelerId,
    pruefungId: '',
    kat: 'all',
  })
  if (!kindCells.some((c) => c.status !== undefined)) return null
  return buildElterngespraech({ kindCells, klasseCells, faecher, pruefungen, lernziele })
}
