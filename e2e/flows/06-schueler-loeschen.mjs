// Schüler*in löschen: danach muss sie/er überall weg sein — Liste, Lernkontrollen,
// Statistik, Berichte, Teilnehmende und Datenbank.
import {
  app, restart, q, check, shot, dialog, popover, sleep, tab,
  openKlasse, openLK, gridZeile, chips, setStatus, schuelerZeile, addSchueler, confirmDelete,
  createKlassenLK, statistikZaehler, listenStand, offeneBeurteilungen, speicherFehler, orphanReport, STATUS,
  lkAbschliessen, lkAufheben, berichtWaehlen, berichteAnzahl,
} from '../lib.mjs'
import { KLASSE_NEU, FACH, VORLAGE } from './data.mjs'

export const ZWEITE_LK = 'Zahlenraum bis 1000' // aus Sammlung.zip importiert (Schritt 04)
const LENA = 'Lena Lösch'

const stand = async () => {
  const p = app.page
  await openKlasse(KLASSE_NEU)
  await tab('Lernkontrollen')
  await p.getByText(/bewertet/).first().waitFor()
  const out = { lk1: await listenStand(VORLAGE), lk2: await listenStand(ZWEITE_LK), offen: await offeneBeurteilungen() }
  // Die Statistik zählt nur abgeschlossene Lernkontrollen → kurz abschliessen.
  await lkAbschliessen(VORLAGE)
  await lkAbschliessen(ZWEITE_LK)
  await tab('Statistik')
  await sleep(800)
  out.statistik = await statistikZaehler()
  await lkAufheben(VORLAGE)
  await lkAufheben(ZWEITE_LK)
  await tab('Berichte')
  await sleep(400)
  await berichtWaehlen(VORLAGE)
  out.berichte = await berichteAnzahl()
  out.lenaInBerichte = await p.getByText(LENA).count()
  return out
}

const flow = async () => {
  let p = app.page
  await openKlasse(KLASSE_NEU)
  await addSchueler('Lena', 'Lösch')
  const lenaId = q("SELECT id FROM dim_schueler WHERE nachname = 'Lösch'")[0]?.id

  // Lena nachträglich in die bestehende Lernkontrolle aufnehmen …
  await openLK(VORLAGE)
  await p.getByRole('button', { name: 'Lernkontrolle bearbeiten' }).first().click()
  await dialog().getByRole('button', { name: 'Weiter' }).click()
  await dialog().getByRole('checkbox', { name: LENA }).check()
  await dialog().getByRole('button', { name: 'Änderungen speichern' }).click()
  await dialog().waitFor({ state: 'detached' }).catch(() => {})
  await sleep(500)
  for (let i = 0; i < 5; i++) await setStatus(chips(gridZeile(LENA)).nth(i), STATUS.R)
  await gridZeile(LENA).locator('input[type=text]').fill('Kommentar zu Lena')
  await sleep(1000)

  // … und in eine zweite (neue) Lernkontrolle
  const lk2 = await createKlassenLK({ fach: FACH, vorlage: ZWEITE_LK })
  check('Lena in neuer Lernkontrolle vorausgewählt', lk2.selected.includes(LENA))
  const n2 = await chips(gridZeile(LENA)).count()
  for (let i = 0; i < n2; i++) await setStatus(chips(gridZeile(LENA)).nth(i), STATUS.T)
  await setStatus(chips(gridZeile('Anna Meier')).nth(0), STATUS.R) // damit Schritt 07 Versuche zu dieser LK prüfen kann
  await sleep(1500)

  const vorher = await stand()
  console.log('    vorher:', JSON.stringify(vorher))
  check('vorher: Lena in Berichte-Auswahl', vorher.lenaInBerichte > 0)

  // Löschen
  await tab('Schüler*innen')
  await schuelerZeile('Lena').getByRole('button', { name: 'Schüler*in löschen' }).click()
  await confirmDelete()
  await sleep(500)
  check('kein Speicherfehler beim Löschen', !(await speicherFehler()))
  await sleep(1000)
  await restart()
  p = app.page

  // ── UI ──
  await openKlasse(KLASSE_NEU)
  check('Schülerliste ohne Lena', await p.getByRole('cell', { name: 'Lena', exact: true }).count() === 0)
  await p.getByPlaceholder('Suchen …').fill('Lena')
  await sleep(300)
  check('Suche „Lena“ findet nichts', await p.getByRole('cell', { name: 'Lena', exact: true }).count() === 0)
  await p.getByRole('link', { name: 'Deine Klassen' }).click()
  await p.getByRole('heading', { name: 'Deine Klassen' }).waitFor()
  check('Klassenkarte zeigt 10 Schüler*innen', await p.getByText('10 Schüler*innen', { exact: true }).count() === 1)

  const nachher = await stand()
  console.log('    nachher:', JSON.stringify(nachher))
  check('Liste LK 1: Teilnehmende −1', nachher.lk1?.total === vorher.lk1?.total - 1, `${vorher.lk1?.total} → ${nachher.lk1?.total}`)
  check('Liste LK 1: Bewertete −1 (Lena war fertig)', nachher.lk1?.bewertet === vorher.lk1?.bewertet - 1, `${vorher.lk1?.bewertet} → ${nachher.lk1?.bewertet}`)
  check('Liste LK 2: Teilnehmende −1', nachher.lk2?.total === vorher.lk2?.total - 1, `${vorher.lk2?.total} → ${nachher.lk2?.total}`)
  check('KPI „Offene Beurteilungen“ unverändert (Lena war vollständig bewertet)', nachher.offen === vorher.offen, `${vorher.offen} → ${nachher.offen}`)
  const lenaZellen = 5 + n2
  check(`Statistik: ${lenaZellen} Zellen weniger`, nachher.statistik?.total === vorher.statistik?.total - lenaZellen,
    `${vorher.statistik?.total} → ${nachher.statistik?.total}`)
  check(`Statistik: 5 „erreicht“ + ${n2} „teilweise“ weniger`,
    nachher.statistik?.erreicht === vorher.statistik?.erreicht - 5 && nachher.statistik?.teilweise === vorher.statistik?.teilweise - n2)
  check('Berichte: ein Bericht weniger', Number(nachher.berichte) === Number(vorher.berichte) - 1, `${vorher.berichte} → ${nachher.berichte}`)
  check('Berichte: Lena nicht mehr auswählbar', nachher.lenaInBerichte === 0)

  await tab('Statistik')
  await sleep(500)
  await p.getByRole('button', { name: /Schüler\*in/ }).first().click()
  await sleep(300)
  check('Statistik-Filter „Schüler*in“ ohne Lena', await popover().getByText(LENA).count() === 0)
  await p.keyboard.press('Escape')

  await openLK(VORLAGE)
  check('Grid ohne Lena', await gridZeile(LENA).count() === 0)
  await p.getByRole('button', { name: 'Lernkontrolle bearbeiten' }).first().click()
  await dialog().getByRole('button', { name: 'Weiter' }).click()
  check('Teilnehmende (bearbeiten) ohne Lena', await dialog().getByRole('checkbox', { name: LENA }).count() === 0)
  await p.keyboard.press('Escape')
  await shot('06-nach-loeschen')

  // ── DB ──
  for (const [table, col] of [
    ['dim_schueler', 'id'], ['fact_pruefung_ergebnisse', 'schueler_id'], ['fact_lernziel_status', 'schueler_id'],
    ['fact_kommentare', 'schueler_id'], ['fact_lernkontrolle_kommentare', 'schueler_id'],
  ]) {
    check(`DB: keine Zeilen in ${table}`, q(`SELECT COUNT(*) n FROM ${table} WHERE ${col} = ?`, lenaId)[0].n === 0)
  }
  const inTeilnehmenden = q('SELECT name FROM fact_pruefungen WHERE schueler_ids LIKE ?', `%${lenaId}%`)
  check('DB: Lena aus allen Teilnehmenden-Listen (schueler_ids) entfernt', inTeilnehmenden.length === 0, inTeilnehmenden.map((r) => r.name).join(', '))
  const o = orphanReport()
  check('DB: keine Fremdschlüssel-Verletzungen', o.fremdschluessel === 0, JSON.stringify(o))
}

export default flow
