// Import von Vorlagen (.lezio einzeln, mehrere, .zip) inkl. alter Dateien und ungültiger Datei.
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { app, restart, q, check, shot, nav, dialog, sleep, TEST_DATA } from '../lib.mjs'

const JSZip = createRequire(import.meta.url)('jszip')

// Beispieldateien nutzen noch den alten Schlüssel `thema`; aktuelles Format: `lernkontrolle`.
const toCurrent = (text) => {
  const d = JSON.parse(text)
  if (d.thema && !d.lernkontrolle) { d.lernkontrolle = d.thema; delete d.thema }
  return JSON.stringify(d)
}
const asFile = (name, text) => ({ name, mimeType: 'application/json', buffer: Buffer.from(text) })
const vorlagenInDb = () =>
  q("SELECT COUNT(*) n FROM dim_lernkontrollen WHERE autor IS NULL OR autor NOT LIKE 'pruefung:%'")[0].n

const flow = async () => {
  const p = app.page
  await nav('Vorlagen für Lernkontrollen')
  const input = p.locator('input[type=file]').first()
  const start = vorlagenInDb()

  // a) alte Datei unverändert aus test-data
  await input.setInputFiles(path.join(TEST_DATA, 'Bruchrechnen (Mathe).lezio'))
  await sleep(800)
  const alteOk = await dialog().getByText('Fächer zuordnen').count() > 0
  check('alte .lezio-Datei (Schlüssel „thema“) importierbar', alteOk)
  if (alteOk) await dialog().getByRole('button', { name: 'Abbrechen' }).click()
  await sleep(4500) // Rückmeldung verschwindet nach 4 s

  // b) zwei Dateien im aktuellen Format
  const files = ['Les couleurs (Franz).lezio', 'Wetter (Sachkunde).lezio']
    .map((f) => asFile(f, toCurrent(fs.readFileSync(path.join(TEST_DATA, f), 'utf8'))))
  await input.setInputFiles(files)
  await dialog().getByText('Fächer zuordnen').waitFor()
  await shot('04-zuordnen')
  await dialog().getByRole('button', { name: 'Importieren' }).click()
  await sleep(4500)

  // c) ZIP (Inhalt ins aktuelle Format gebracht)
  const src = await JSZip.loadAsync(fs.readFileSync(path.join(TEST_DATA, 'Sammlung.zip')))
  const zip = new JSZip()
  for (const e of Object.values(src.files)) if (!e.dir) zip.file(e.name, toCurrent(await e.async('string')))
  await input.setInputFiles({ name: 'Sammlung.zip', mimeType: 'application/zip', buffer: await zip.generateAsync({ type: 'nodebuffer' }) })
  await dialog().getByText('Fächer zuordnen').waitFor()
  await dialog().getByRole('button', { name: 'Importieren' }).click()
  await sleep(4500)

  // d) kaputte Datei
  await input.setInputFiles(asFile('kaputt.lezio', '{nope'))
  await sleep(500)
  check('ungültige Datei → Meldung', await p.getByText('Keine gültigen Lernziel-Dateien gefunden.').count() > 0)
  const uiVorher = await p.locator('button[aria-expanded]').count()
  await sleep(1500)

  await restart()
  const neu = vorlagenInDb() - start
  check('DB: 5 Vorlagen importiert (2 Dateien + 3 aus ZIP)', neu === 5, `${neu}`)
  const ohneLZ = q("SELECT k.name FROM dim_lernkontrollen k WHERE NOT EXISTS (SELECT 1 FROM dim_lernziele l WHERE l.lernkontrolle_id = k.id)")
  check('jede Vorlage hat Lernziele', ohneLZ.length === 0, ohneLZ.map((r) => r.name).join(', '))
  await nav('Vorlagen für Lernkontrollen')
  await sleep(500)
  check('UI zeigt nach Neustart dieselben Vorlagen', await app.page.locator('button[aria-expanded]').count() === uiVorher, `${uiVorher}`)
}

export default flow
