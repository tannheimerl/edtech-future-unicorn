// Mengentest: zweite Klasse mit 30 Schüler*innen, alle Lernziele bewertet (30 × 6 = 180) → Neustart → alles korrekt + Ladezeit.
import { app, restart, check, shot, dialog, sleep, openLK, gridZeile, chips, setStatus, addSchueler, createKlassenLK, STATUS } from '../lib.mjs'
import { FACH, VORLAGE } from './data.mjs'

export const KLASSE_2 = '6c'
const NAMEN = Array.from({ length: 30 }, (_, i) => [`Kind${String(i + 1).padStart(2, '0')}`, 'Test'])
const ZYKLUS = [STATUS.R, STATUS.T, STATUS.N]
export const erwartet = (i, li) => ZYKLUS[(i + li) % 3]

const flow = async () => {
  const p = app.page
  await p.getByRole('link', { name: 'Deine Klassen' }).click()
  await p.getByRole('button', { name: 'Klasse erstellen' }).click()
  await dialog().getByPlaceholder('z. B. 5a').fill(KLASSE_2)
  await dialog().getByRole('button', { name: 'Speichern' }).click()
  await p.getByRole('heading', { name: new RegExp(`Klasse ${KLASSE_2}`) }).waitFor()
  for (const [v, n] of NAMEN) await addSchueler(v, n)
  await createKlassenLK({ fach: FACH, vorlage: VORLAGE })
  const anzahlLZ = await chips(gridZeile('Kind01 Test')).count()
  const t0 = Date.now()
  for (const [i, [v, n]] of NAMEN.entries()) {
    for (let li = 0; li < anzahlLZ; li++) await setStatus(chips(gridZeile(`${v} ${n}`)).nth(li), erwartet(i, li))
  }
  console.log(`    ${30 * anzahlLZ} Bewertungen in ${Math.round((Date.now() - t0) / 1000)} s`)
  await sleep(2000)

  await restart()
  console.log(`    App-Start: ${app.startMs} ms`)
  const t1 = Date.now()
  await app.page.getByRole('link', { name: 'Deine Klassen' }).click()
  await app.page.getByText(KLASSE_2, { exact: true }).first().click()
  await openLK(VORLAGE)
  const ladezeit = Date.now() - t1
  check('Klasse → Grid nach Neustart unter 3 s', ladezeit < 3000, `${ladezeit} ms`)
  let falsch = 0
  for (const [i, [v, n]] of NAMEN.entries()) {
    const t = await chips(gridZeile(`${v} ${n}`)).evaluateAll((els) => els.map((e) => e.title))
    t.forEach((x, li) => { if (x !== erwartet(i, li)) falsch++ })
  }
  check(`alle ${30 * anzahlLZ} Bewertungen korrekt nach Neustart`, falsch === 0, `${falsch} falsch`)
  await shot('08-grid')
}

export default flow
