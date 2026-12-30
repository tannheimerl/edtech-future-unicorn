// Datenbank-Datei vorübergehend weg (Laufwerk getrennt, OneDrive noch nicht da):
// Lezio darf weder still eine leere Datenbank anlegen noch auf eine andere
// umschalten, sondern meldet den Pfad. Nach dem Zurücklegen + „Erneut laden“
// ist alles wieder da.
import fs from 'node:fs'
import { app, closeApp, launch, q, check, shot, sleep, SETTINGS, TEST_DB } from '../lib.mjs'

const flow = async () => {
  const klassen = q('SELECT COUNT(*) n FROM dim_klassen')[0].n
  const geparkt = `${TEST_DB}.geparkt`

  await closeApp()
  fs.renameSync(TEST_DB, geparkt)
  try {
    await launch()
    const p = app.page
    await p.getByText('Datenbank nicht gefunden').waitFor({ timeout: 10000 }).catch(() => {})
    check('Meldung „Datenbank nicht gefunden“', await p.getByText('Datenbank nicht gefunden').count() > 0)
    check('Meldung nennt den Pfad', await p.getByText(TEST_DB, { exact: false }).count() > 0)
    check('keine leere Ersatz-Datenbank angelegt', !fs.existsSync(TEST_DB))
    check('Einstellung zeigt weiter auf dieselbe Datei',
      JSON.parse(fs.readFileSync(SETTINGS, 'utf-8')).db_path === TEST_DB)
    await shot('11-db-fehlt')

    fs.renameSync(geparkt, TEST_DB)
    await p.getByRole('button', { name: 'Erneut laden' }).click()
    await sleep(2000)
    check('nach „Erneut laden“ wieder da', await p.getByText('Datenbank nicht gefunden').count() === 0)
    check('Daten unverändert', q('SELECT COUNT(*) n FROM dim_klassen')[0].n === klassen)
  } finally {
    if (fs.existsSync(geparkt) && !fs.existsSync(TEST_DB)) fs.renameSync(geparkt, TEST_DB)
  }
}

export default flow
