// Lernkontrolle der Klasse, Vorlage und Fach löschen — jeweils überall weg, Rest unberührt.
import {
  app, restart, q, check, shot, nav, dialog, popover, sleep, tab,
  openKlasse, openLK, gridZeile, chips, titles, setStatus, confirmDelete,
  createFach, createVorlage, createKlassenLK, speicherFehler, orphanReport, schuelerZeile, STATUS,
  lkZeile,
} from '../lib.mjs'
import { KLASSE_NEU, FACH, VORLAGE, BEWERTUNGEN } from './data.mjs'
import { ZWEITE_LK } from './06-schueler-loeschen.mjs'
import { RILZ_VORLAGE } from './05-rilz-statistik-berichte.mjs'

const TESTFACH = 'Testfach'
const TESTVORLAGE = 'Testthema'

const confirm = async () => {
  // Manche Dialoge verlangen „löschen“ eintippen, andere nur Bestätigen.
  if (await dialog().getByPlaceholder('löschen').count()) return confirmDelete()
  await dialog().getByRole('button', { name: 'Löschen', exact: true }).click()
  await dialog().waitFor({ state: 'detached' }).catch(() => {})
}
const pruefungId = (name) => q('SELECT id FROM fact_pruefungen WHERE name = ?', name)[0]?.id
const versucheZu = (id) => q('SELECT COUNT(*) n FROM dim_schueler WHERE lernziel_versuche LIKE ?', `%${id}%`)[0].n
const kopienZu = (id) => q('SELECT COUNT(*) n FROM dim_lernkontrollen WHERE autor = ?', `pruefung:${id}`)[0].n
// Ohne abgeschlossene Lernkontrolle zeigt die Statistik keinen Filter — dann ist
// die gelöschte Lernkontrolle dort sicher auch nicht wählbar.
const optionenImFilter = async (label) => {
  const knopf = app.page.getByRole('button', { name: new RegExp(label) })
  if (!(await knopf.count())) return ''
  await knopf.first().click()
  await sleep(300)
  const t = await popover().innerText().catch(() => '')
  await app.page.keyboard.press('Escape')
  return t
}

const flow = async () => {
  let p = app.page

  // ── 1. Lernkontrolle der Klasse löschen ──
  const lkId = pruefungId(ZWEITE_LK)
  check('vorher: Kopie + Versuche zur Lernkontrolle vorhanden', kopienZu(lkId) === 1 && versucheZu(lkId) > 0, `Kopien ${kopienZu(lkId)}, Schüler*innen mit Versuchen ${versucheZu(lkId)}`)
  await openKlasse(KLASSE_NEU)
  await openLK(ZWEITE_LK)
  await p.getByRole('button', { name: 'Lernkontrolle löschen' }).first().click()
  await confirm()
  await sleep(1500)
  await restart()
  p = app.page
  await openKlasse(KLASSE_NEU)
  await tab('Lernkontrollen')
  await sleep(500)
  check('Liste ohne gelöschte Lernkontrolle', await lkZeile(ZWEITE_LK).count() === 0)
  await tab('Statistik')
  await sleep(500)
  check('Statistik-Filter „Prüfung“ ohne sie', !(await optionenImFilter('Prüfung')).includes(ZWEITE_LK))
  await tab('Berichte')
  await sleep(400)
  await p.locator('[data-slot="popover-trigger"]').nth(1).click() // Dropdown „Lernkontrolle“
  await sleep(300)
  const berichtOptionen = await popover().innerText().catch(() => '')
  await p.keyboard.press('Escape')
  check('Berichte-Auswahl ohne sie', !berichtOptionen.includes(ZWEITE_LK), berichtOptionen.replace(/\s+/g, ' '))
  check('DB: Prüfung weg', q('SELECT 1 FROM fact_pruefungen WHERE id = ?', lkId).length === 0)
  check('DB: Ergebnisse weg', q('SELECT 1 FROM fact_pruefung_ergebnisse WHERE pruefung_id = ?', lkId).length === 0)
  check('DB: Vorlagen-Kopie + deren Lernziele weg', kopienZu(lkId) === 0)
  check('DB: Bewertungen (Versuche) dieser Lernkontrolle weg', versucheZu(lkId) === 0, `${versucheZu(lkId)} Schüler*innen mit Versuchen`)
  await openLK(VORLAGE)
  check('andere Lernkontrolle unberührt', JSON.stringify(await titles(chips(gridZeile('Anna Meier')))) === JSON.stringify(BEWERTUNGEN[0]))

  // ── 2. Vorlage löschen ──
  await nav('Vorlagen für Lernkontrollen')
  const vrow = p.locator('.group').filter({ has: p.locator('button[aria-expanded]', { hasText: RILZ_VORLAGE }) }).first()
  await vrow.hover()
  await vrow.getByRole('button', { name: 'Lernkontrolle löschen' }).click()
  await confirm()
  await sleep(1500)
  await restart()
  p = app.page
  await nav('Vorlagen für Lernkontrollen')
  await sleep(500)
  check('Vorlage weg unter Vorlagen', await p.locator('button[aria-expanded]').filter({ hasText: RILZ_VORLAGE }).count() === 0)
  await openKlasse(KLASSE_NEU)
  await tab('Lernkontrollen')
  await p.getByRole('button', { name: 'Neue Lernkontrolle' }).click()
  await dialog().getByLabel('Fach', { exact: true }).click()
  await popover().getByRole('button', { name: FACH, exact: true }).click()
  await dialog().getByText('RILZ-Lernkontrolle').click()
  await dialog().getByLabel('Vorlage', { exact: true }).click().catch(() => {})
  await sleep(300)
  check('Vorlage nicht mehr wählbar', await popover().getByRole('button', { name: RILZ_VORLAGE }).count() === 0)
  await p.keyboard.press('Escape')
  await p.keyboard.press('Escape')
  await openLK(RILZ_VORLAGE)
  check('Lernkontrolle aus der Vorlage bleibt samt Bewertung', (await titles(chips(gridZeile('Greta Baumann'))))[0] === STATUS.R)

  // ── 3. Fach mit Vorlage + Lernkontrolle + Bewertung löschen ──
  await createFach(TESTFACH)
  await createVorlage({ name: TESTVORLAGE, fach: TESTFACH, g: ['Test-Lernziel'] })
  await openKlasse(KLASSE_NEU)
  await createKlassenLK({ fach: TESTFACH, vorlage: TESTVORLAGE })
  await setStatus(chips(gridZeile('Anna Meier')).nth(0), STATUS.R)
  await sleep(1000)
  const fachId = q('SELECT id FROM dim_faecher WHERE name = ?', TESTFACH)[0].id
  const fachLkId = pruefungId(TESTVORLAGE)
  const fachLoeschenKlicken = async () => {
    await nav('Vorlagen für Lernkontrollen')
    await p.getByText(TESTFACH, { exact: true }).first().hover()
    await p.getByRole('button', { name: `${TESTFACH} löschen` }).click({ force: true })
    await sleep(300)
  }

  // Solange eine Klasse das Fach nutzt: gesperrt, nichts wird gelöscht.
  await fachLoeschenKlicken()
  check('Fach in Verwendung: Hinweis statt Löschen', await dialog().getByText('Fach kann nicht gelöscht werden').count() > 0)
  check('Hinweis nennt die Lernkontrolle der Klasse', await dialog().getByText(TESTVORLAGE).count() > 0)
  await dialog().getByRole('button', { name: 'Verstanden' }).click()
  await sleep(300)
  check('DB: Fach + Lernkontrolle der Klasse noch da',
    q('SELECT 1 FROM dim_faecher WHERE id = ?', fachId).length === 1 && !!pruefungId(TESTVORLAGE))

  // Erst die Lernkontrolle in der Klasse löschen, dann das Fach.
  await openKlasse(KLASSE_NEU)
  await openLK(TESTVORLAGE)
  await p.getByRole('button', { name: 'Lernkontrolle löschen' }).first().click()
  await confirm()
  await sleep(1000)
  await fachLoeschenKlicken()
  await confirm()
  await sleep(500)
  check('Fach löschen ohne Speicherfehler', !(await speicherFehler()))
  await sleep(1000)
  await restart()
  p = app.page
  await nav('Vorlagen für Lernkontrollen')
  await sleep(500)
  check('Fach weg unter Vorlagen', await p.getByText(TESTFACH, { exact: true }).count() === 0)
  await nav('Einstellungen')
  await sleep(400)
  check('Fach weg in Einstellungen', await p.getByText(TESTFACH, { exact: true }).count() === 0)
  await openKlasse(KLASSE_NEU)
  await schuelerZeile('Anna').getByRole('button', { name: 'Schüler*in bearbeiten' }).click()
  check('Fach nicht mehr als RILZ-Fach wählbar', await dialog().getByText(TESTFACH, { exact: true }).count() === 0)
  await p.keyboard.press('Escape')
  await tab('Lernkontrollen')
  await sleep(400)
  check('Lernkontrolle des Fachs weg', await lkZeile(TESTVORLAGE).count() === 0)
  await shot('07-nach-fach-loeschen')
  check('DB: Fach weg', q('SELECT 1 FROM dim_faecher WHERE id = ?', fachId).length === 0)
  check('DB: Vorlagen + Kopien des Fachs weg', q('SELECT COUNT(*) n FROM dim_lernkontrollen WHERE fach_id = ?', fachId)[0].n === 0)
  check('DB: Prüfungen des Fachs weg', q('SELECT COUNT(*) n FROM fact_pruefungen WHERE fach_id = ?', fachId)[0].n === 0)
  check('DB: Bewertungen der Fach-Lernkontrolle weg', versucheZu(fachLkId) === 0, `${versucheZu(fachLkId)} Schüler*innen mit Versuchen`)
  const rilzRest = q('SELECT COUNT(*) n FROM dim_schueler WHERE rilz_fach_ids LIKE ?', `%${fachId}%`)[0].n
  check('DB: Fach aus RILZ-Fächern der Schüler*innen entfernt', rilzRest === 0)

  const o = orphanReport()
  check('DB: keine Fremdschlüssel-Verletzungen', o.fremdschluessel === 0, JSON.stringify(o))
  check('DB: keine Versuche zu gelöschten Prüfungen/Lernzielen', o.versucheOhnePruefung === 0 && o.versucheOhneLernziel === 0, JSON.stringify(o))
  check('DB: keine Vorlagen-Kopien ohne Prüfung', o.kopienOhnePruefung === 0, JSON.stringify(o))
}

export default flow
