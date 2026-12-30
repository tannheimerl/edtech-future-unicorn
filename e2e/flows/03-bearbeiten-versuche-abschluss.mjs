// Sofort schliessen, Bearbeiten (Klasse, Schüler*in, Vorlage), Versuche, Abschliessen/Aufheben.
import {
  app, restart, q, check, shot, nav, dialog, popover, sleep, tab,
  openKlasse, openLK, gridZeile, chips, titles, setStatus, schuelerZeile, addSchueler, confirmDelete, STATUS,
} from '../lib.mjs'
import { KLASSE, KLASSE_NEU, VORLAGE } from './data.mjs'

const { R, T, N, U } = STATUS

const flow = async () => {
  // ── Sofort schliessen: keine Wartezeit nach der letzten Eingabe ──
  await openKlasse(KLASSE)
  await openLK(VORLAGE)
  let row = gridZeile('Greta Baumann')
  await setStatus(chips(row).nth(0), R)
  await setStatus(chips(row).nth(1), T)
  await setStatus(chips(row).nth(2), N)
  await row.locator('input[type=text]').fill('Sofort-Kommentar')
  await sleep(700) // knapp über dem 500-ms-Debounce
  await restart()
  await openKlasse(KLASSE)
  await openLK(VORLAGE)
  row = gridZeile('Greta Baumann')
  const t = await titles(chips(row))
  check('sofort geschlossen: Status erhalten', JSON.stringify(t.slice(0, 3)) === JSON.stringify([R, T, N]), JSON.stringify(t.slice(0, 3)))
  check('sofort geschlossen: Kommentar erhalten', (await row.locator('input[type=text]').inputValue()) === 'Sofort-Kommentar')
  await tab('Schüler*innen')
  await addSchueler('Kim', 'Sofort')
  await restart()
  check('sofort geschlossen: neue*r Schüler*in in DB', q("SELECT 1 FROM dim_schueler WHERE nachname = 'Sofort'").length === 1)
  await openKlasse(KLASSE)
  await schuelerZeile('Kim').getByRole('button', { name: 'Schüler*in löschen' }).click()
  await confirmDelete()

  // ── Bearbeiten ──
  let p = app.page
  await p.getByRole('button', { name: 'Klassenname bearbeiten' }).click()
  await dialog().getByPlaceholder('z. B. 205').fill(KLASSE_NEU)
  await dialog().getByRole('button', { name: 'Speichern' }).click()
  await p.getByRole('heading', { name: new RegExp(`Klasse ${KLASSE_NEU}`) }).waitFor()
  await schuelerZeile('Ben').getByRole('button', { name: 'Schüler*in bearbeiten' }).click()
  await dialog().getByText('bVSA', { exact: true }).click()
  await dialog().locator('#schueler-vorname').fill('Benjamin')
  await dialog().locator('#schueler-vorname').press('Enter') // Enter speichert auch beim Bearbeiten
  await dialog().waitFor({ state: 'detached' }).catch(() => {})

  await nav('Vorlagen für Lernkontrollen')
  const vrow = p.locator('.group').filter({ has: p.locator('button[aria-expanded]', { hasText: VORLAGE }) }).first()
  await vrow.hover()
  await vrow.getByRole('button', { name: 'Lernkontrolle bearbeiten' }).click()
  await dialog().getByRole('button', { name: 'Weiter' }).click()
  await sleep(300)
  const inputs = dialog().locator('input[type=text], input:not([type])')
  const leer = await inputs.evaluateAll((els) => els.map((e, i) => (e.value === '' ? i : -1)).filter((i) => i >= 0))
  await inputs.nth(leer[0]).fill('Brüche vergleichen')
  await sleep(200)
  await dialog().getByRole('button', { name: 'Fertig' }).click()
  await dialog().waitFor({ state: 'detached' }).catch(() => {})
  await sleep(1500)

  await restart()
  p = app.page
  check('Klasse umbenannt (nach Neustart)', await p.getByText(KLASSE_NEU, { exact: true }).count() > 0)
  await openKlasse(KLASSE_NEU)
  check('Schüler*in umbenannt (per Enter)', await p.getByRole('cell', { name: 'Benjamin', exact: true }).count() === 1)
  check('bVSA-Badge gesetzt', await schuelerZeile('Benjamin').getByText('bVSA').count() > 0)
  await nav('Vorlagen für Lernkontrollen')
  await p.locator('button[aria-expanded]').filter({ hasText: VORLAGE }).first().click()
  check('Vorlage: neues Lernziel gespeichert', await p.getByText('Brüche vergleichen', { exact: true }).count() > 0)
  await openKlasse(KLASSE_NEU)
  await openLK(VORLAGE)
  check('Klassen-Kopie bleibt unverändert', await p.getByText('Brüche vergleichen').count() === 0)

  // ── Versuche ──
  row = gridZeile('Jonas Weber')
  const add = (i) => row.locator('button[title="Versuch hinzufügen"]').nth(i)
  await setStatus(chips(row).nth(1), N)  // LZ2 = N
  await setStatus(chips(row).nth(2), T)  // LZ3 V1 = T
  await setStatus(add(2), R)             // LZ3 V2 = R
  await setStatus(chips(row).nth(4), N)  // LZ4 V1 = N
  await setStatus(add(3), R)             // LZ4 V2 = R
  await chips(row).nth(4).hover()        // LZ4 V1 wieder löschen
  await sleep(400)
  await popover().locator('button[title="Versuch löschen"]').click()
  await sleep(1500)
  const vorher = await titles(chips(row))
  check('Versuche wie geklickt [U | N | T,R | R | U]', JSON.stringify(vorher) === JSON.stringify([U, N, T, R, R, U]), JSON.stringify(vorher))
  await restart()
  await openKlasse(KLASSE_NEU)
  await openLK(VORLAGE)
  check('Versuche nach Neustart identisch', JSON.stringify(await titles(chips(gridZeile('Jonas Weber')))) === JSON.stringify(vorher))

  // ── Abschliessen / Aufheben ──
  p = app.page
  await p.getByRole('button', { name: 'Lernkontrolle abschliessen' }).click()
  await dialog().getByRole('button', { name: 'Abschliessen' }).click()
  await p.getByRole('button', { name: 'Abschluss aufheben' }).waitFor()
  await sleep(1500)
  await restart()
  p = app.page
  check('DB: Lernkontrolle abgeschlossen', q('SELECT status FROM fact_pruefungen')[0].status === 'abgeschlossen')
  await openKlasse(KLASSE_NEU)
  await openLK(VORLAGE)
  check('abgeschlossen: Status read-only', await p.locator('tbody button[data-slot="popover-trigger"]').count() === 0)
  check('abgeschlossen: Kommentare gesperrt', await p.locator('tbody input[type=text]').first().isDisabled())
  await shot('03-abgeschlossen')
  await p.getByRole('button', { name: 'Abschluss aufheben' }).click()
  await sleep(300)
  if (await dialog().count()) await dialog().getByRole('button').last().click()
  await sleep(1500)
  await restart()
  check('DB: Abschluss aufgehoben', q('SELECT status FROM fact_pruefungen')[0].status === 'laufend')
}

export default flow
