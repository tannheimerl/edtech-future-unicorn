import { fetchAllData } from '@/actions/db-read'
import {
  dbSaveLernkontrolle, dbSaveLernziel, dbSaveLernzielStatus, dbDeleteLernzielStatus,
  dbSaveSchueler, dbSavePruefung,
} from '@/actions/db-write'
import { backupDbBeside } from '@/lib/db-settings'
import { planVorlagenUmstellung, hasUmstellungsWrites } from '@/lib/vorlagen'

type AllData = Awaited<ReturnType<typeof fetchAllData>>

/**
 * Stellt Altdaten einmalig auf eigene Vorlagen-Kopien je Prüfung um (siehe
 * planVorlagenUmstellung). Vorher wird die DB-Datei gesichert; schlägt das
 * fehl, wird nichts umgestellt. Prüfungen werden zuletzt geschrieben — bricht
 * der Lauf vorher ab, zeigen sie noch auf die Vorlage und der nächste Start
 * wiederholt die Umstellung mit denselben (deterministischen) IDs.
 *
 * Schüler*innen (Versuche) vor dem Status: Der Vorlagen-Status ist bei
 * Altdaten ohne Versuche die einzige Quelle der Bewertung. Er wird erst
 * gelöscht, wenn die daraus erzeugten Versuche gespeichert sind — sonst wäre
 * die Bewertung nach einem Abbruch an dieser Stelle bis zum übernächsten Start
 * unsichtbar. Getestet mit jedem Abbruchpunkt: scripts/check-umstellung.ts.
 */
const umstellen = async (data: AllData): Promise<AllData> => {
  const plan = planVorlagenUmstellung(data)
  if (!hasUmstellungsWrites(plan.writes)) return data

  const { writes } = plan
  await backupDbBeside('vor-umstellung')
  for (const lk of writes.lernkontrollen) await dbSaveLernkontrolle(lk)
  for (const lz of writes.lernziele) await dbSaveLernziel(lz)
  for (const s of writes.students) await dbSaveSchueler(s)
  for (const { schuelerId, lernzielId, status } of writes.status) {
    if (status) await dbSaveLernzielStatus(schuelerId, lernzielId, status)
    else await dbDeleteLernzielStatus(schuelerId, lernzielId)
  }
  for (const p of writes.pruefungen) await dbSavePruefung(p)
  return plan.data
}

// reloadData kann parallel laufen (z.B. doppelter Mount im Dev-Modus). Ein
// zweiter Lauf wartet auf den ersten und plant dann mit frisch gelesenen Daten
// — sonst gäbe es ein zweites Backup und doppelte Writes.
let inFlight: Promise<AllData> | null = null

export const runVorlagenUmstellung = async (data: AllData): Promise<AllData> => {
  if (inFlight) {
    await inFlight.catch(() => {})
    data = await fetchAllData()
  }
  const run = umstellen(data)
  inFlight = run
  try {
    return await run
  } finally {
    if (inFlight === run) inFlight = null
  }
}
