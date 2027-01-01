// Vorlage mit Lernzielen → daraus Lernkontrolle der Klasse → erste Bewertungen + Kommentar → Neustart.
import {
  app, restart, q, check, shot, nav, dialog, popover, pickRow, sleep, tab,
  openKlasse, openLK, gridZeile, chips, titles, setStatus, STATUS,
} from '../lib.mjs'
import { KLASSE, FACH, VORLAGE, SCHUELER, LZ_G, LZ_A, BEWERTUNGEN, KOMMENTAR } from './data.mjs'

const name = (i) => SCHUELER[i].join(' ')
const leseGrid = async () => {
  const out = {}
  for (const i of Object.keys(BEWERTUNGEN)) out[i] = await titles(chips(gridZeile(name(i))))
  return out
}

const flow = async () => {
  let p = app.page
  // Vorlage: erstes Fach öffnet direkt das Lernkontrolle-Modal
  await nav('Vorlagen für Lernkontrollen')
  await p.getByRole('button', { name: 'Erstes Fach erstellen' }).click()
  await dialog().getByPlaceholder('z. B. Mathematik').fill(FACH)
  await dialog().getByRole('button', { name: 'Erstellen' }).click()
  await dialog().getByPlaceholder('z. B. Zahlen & Rechnen').fill(VORLAGE)
  await pickRow('Typ', 'Standard')
  await pickRow('Schulstufe', 'Kl. 5')
  await dialog().getByRole('button', { name: 'Weiter' }).click()
  for (const lz of LZ_G) { await dialog().getByPlaceholder('Grundlegendes Lernziel…').fill(lz); await dialog().getByPlaceholder('Grundlegendes Lernziel…').press('Enter') }
  for (const lz of LZ_A) { await dialog().getByPlaceholder('Anspruchsvolles Lernziel…').fill(lz); await dialog().getByPlaceholder('Anspruchsvolles Lernziel…').press('Enter') }
  await dialog().getByRole('button', { name: 'Erstellen' }).click()
  await dialog().waitFor({ state: 'detached' }).catch(() => {})

  // Lernkontrolle der Klasse direkt aus der Vorlage
  await openKlasse(KLASSE)
  await tab('Lernkontrollen')
  await p.getByRole('button', { name: 'Neue Lernkontrolle' }).click()
  await pickRow('Fach', FACH)
  await dialog().getByLabel('Vorlage', { exact: true }).click()
  await popover().getByRole('button', { name: VORLAGE }).click()
  await p.keyboard.press('Escape')
  await sleep(300)
  check('Bezeichnung aus Vorlage übernommen', (await dialog().locator('#prf-name').inputValue()) === VORLAGE)
  check('alle 5 Lernziele vorgewählt', await dialog().getByText('5 von 5').count() > 0)
  await dialog().getByRole('button', { name: 'Weiter' }).click()
  await dialog().getByRole('button', { name: 'Lernkontrolle erstellen' }).click()
  await p.getByText('Klasse (Ø)').waitFor()

  for (const [i, statuses] of Object.entries(BEWERTUNGEN)) {
    for (const [li, st] of statuses.entries()) {
      if (st !== STATUS.U) await setStatus(chips(gridZeile(name(i))).nth(li), st)
    }
  }
  await gridZeile(name(0)).locator('input[type=text]').fill(KOMMENTAR)
  await sleep(1200) // Kommentar speichert nach 500 ms Debounce
  check('Grid vor Neustart = Eingaben', JSON.stringify(await leseGrid()) === JSON.stringify(BEWERTUNGEN))
  await shot('02-grid-vor-neustart')
  await sleep(1500)

  await restart()
  p = app.page
  await nav('Vorlagen für Lernkontrollen')
  await p.locator('button[aria-expanded]').filter({ hasText: VORLAGE }).first().click()
  await sleep(300)
  check('Vorlage genau 1× unter Vorlagen (Klassen-Kopie versteckt)', await p.getByText(VORLAGE, { exact: true }).count() === 1)
  const fehlend = []
  for (const lz of [...LZ_G, ...LZ_A]) if (!(await p.getByText(lz, { exact: true }).count())) fehlend.push(lz)
  check('Vorlage zeigt alle 5 Lernziele', fehlend.length === 0, fehlend.join(', '))

  await openKlasse(KLASSE)
  await tab('Lernkontrollen')
  await p.getByText(/bewertet/).first().waitFor()
  check('Liste: 4/10 bewertet', await p.getByText('4/10 bewertet').count() > 0, await p.getByText(/bewertet/).first().textContent())
  // Bekannter Bug: Namensspalte wird bei 1280 px Fensterbreite auf 0 px gedrückt.
  const breite = await p.locator('span.break-words', { hasText: VORLAGE }).first().evaluate((e) => e.getBoundingClientRect().width)
  check('Name der Lernkontrolle in der Liste sichtbar', breite > 0, `${breite}px Breite`)
  await shot('02-liste')
  await openLK(VORLAGE)
  const grid = await leseGrid()
  check('Grid nach Neustart = Eingaben', JSON.stringify(grid) === JSON.stringify(BEWERTUNGEN), JSON.stringify(grid))
  check('Kommentar nach Neustart da', (await gridZeile(name(0)).locator('input[type=text]').inputValue()) === KOMMENTAR)

  check('DB: 5 Vorlage-LZ + 5 Kopie-LZ', q('SELECT COUNT(*) n FROM dim_lernziele')[0].n === 10)
  const prf = q('SELECT lernziel_ids, schueler_ids FROM fact_pruefungen')
  check('DB: 1 Prüfung, 5 LZ, 10 Teilnehmende', prf.length === 1 && JSON.parse(prf[0].lernziel_ids).length === 5 && JSON.parse(prf[0].schueler_ids).length === 10)
  check('DB: Kommentar gespeichert', q('SELECT 1 FROM fact_pruefung_ergebnisse WHERE kommentar = ?', KOMMENTAR).length === 1)
}

export default flow
