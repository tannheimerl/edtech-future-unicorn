// Klasse anlegen, 10 Schüler*innen nacheinander erfassen, App schliessen + neu starten.
import { app, restart, q, check, shot, dialog, sleep, addSchueler } from '../lib.mjs'
import { KLASSE, SCHUELER } from './data.mjs'

const flow = async () => {
  const page = app.page
  await page.getByRole('button', { name: 'Erste Klasse erstellen' }).click()
  await dialog().getByPlaceholder('z. B. 5a').fill(KLASSE)
  await dialog().getByRole('button', { name: 'Speichern' }).click()
  await page.getByRole('heading', { name: new RegExp(`Klasse ${KLASSE}`) }).waitFor()
  // Erste Hälfte über „Speichern“, zweite Hälfte per Enter-Taste.
  for (const [i, [v, n]] of SCHUELER.entries()) await addSchueler(v, n, { enter: i >= 5 })
  await shot('01-vor-neustart')
  await sleep(2000)

  await restart()
  const p = app.page
  await p.getByRole('heading', { name: 'Deine Klassen' }).waitFor()
  check('Klasse nach Neustart sichtbar', await p.getByText(KLASSE, { exact: true }).count() > 0)
  check('Klassenkarte zeigt 10 Schüler*innen', await p.getByText('10 Schüler*innen').count() > 0)
  await p.getByText(KLASSE, { exact: true }).first().click()
  await p.getByRole('heading', { name: new RegExp(`Klasse ${KLASSE}`) }).waitFor()
  await sleep(500)
  const fehlend = []
  for (const [v, n] of SCHUELER) {
    if (!(await p.getByRole('cell', { name: v, exact: true }).count()) || !(await p.getByRole('cell', { name: n, exact: true }).count())) {
      fehlend.push(`${v} ${n}`)
    }
  }
  check('alle 10 Schüler*innen in der Tabelle (5 davon per Enter gespeichert)', fehlend.length === 0, fehlend.join(', '))
  check('DB: 10 Schüler*innen', q('SELECT COUNT(*) n FROM dim_schueler')[0].n === 10)
  await shot('01-nach-neustart')
}

export default flow
