// RILZ-Schüler*in + RILZ-Lernkontrolle, Statistik-Tab, Berichte-Tab (bis vor den nativen Speichern-Dialog).
import {
  app, restart, q, check, shot, dialog, sleep, tab,
  openKlasse, gridZeile, chips, setStatus, schuelerZeile, createVorlage, createKlassenLK, STATUS,
  berichtLK, openLK,
} from '../lib.mjs'
import { KLASSE_NEU, FACH, VORLAGE, KOMMENTAR } from './data.mjs'

export const RILZ_VORLAGE = 'Bruchrechnen RILZ'
const BERICHT_KOMMENTAR = 'Chiara rechnet sicher mit Brüchen.'

const flow = async () => {
  let p = app.page
  // ── RILZ ──
  await createVorlage({ name: RILZ_VORLAGE, fach: FACH, typ: 'RILZ', g: ['Halbe erkennen', 'Viertel erkennen'] })
  await openKlasse(KLASSE_NEU)
  await schuelerZeile('Greta').getByRole('button', { name: 'Schüler*in bearbeiten' }).click()
  await dialog().getByText(FACH, { exact: true }).click()
  await sleep(300)
  await dialog().getByRole('button', { name: 'Speichern' }).click()
  await dialog().waitFor({ state: 'detached' }).catch(() => {})
  await sleep(800)
  check('RILZ-Badge bei Greta', await schuelerZeile('Greta').getByText(/RILZ/).count() > 0)
  const rilz = await createKlassenLK({ fach: FACH, vorlage: RILZ_VORLAGE, rilz: true })
  check('RILZ-Lernkontrolle: nur Greta vorausgewählt', JSON.stringify(rilz.selected) === JSON.stringify(['Greta Baumann']), JSON.stringify(rilz.selected))
  await setStatus(chips(gridZeile('Greta Baumann')).nth(0), STATUS.R)
  await sleep(800)
  await tab('Schüler*innen')
  const std = await createKlassenLK({ fach: FACH, vorlage: VORLAGE, create: false })
  check('Standard-Lernkontrolle: Greta (RILZ) nicht vorausgewählt', std.selected.length === 9 && !std.selected.includes('Greta Baumann'), `${std.selected.length} gewählt`)
  await restart()
  check('DB: Greta hat RILZ-Fach', JSON.parse(q("SELECT rilz_fach_ids r FROM dim_schueler WHERE vorname = 'Greta'")[0].r).length === 1)
  check('DB: RILZ-Prüfung nur_rilz = 1', q('SELECT 1 FROM fact_pruefungen WHERE nur_rilz = 1').length === 1)

  // ── Statistik ──
  p = app.page
  await openKlasse(KLASSE_NEU)
  await tab('Statistik')
  await sleep(1000)
  await shot('05-statistik')
  const txt = await p.locator('body').innerText()
  check('Statistik zeigt Prozentwerte', /\d+\s?%/.test(txt))
  check('Statistik ohne Fehlermeldung', !/Fehler|konnte nicht/i.test(txt))
  // Segment-Buttons stehen nach den Tabs („Schüler*innen“ gibt es zweimal) → jeweils der letzte.
  for (const b of ['Prüfungen', 'Lernziele', 'Schüler*innen', 'Fächer', 'Klasse']) {
    await p.getByRole('button', { name: b, exact: true }).last().click()
    await sleep(300)
  }
  check('Statistik: Ebene/Personen umschaltbar', !(await p.getByText(/Fehler/).count()))

  // ── Berichte ──
  await tab('Berichte')
  await sleep(500)
  await berichtLK(VORLAGE).click()
  await sleep(500)
  const dl = p.getByRole('button', { name: /herunterladen/ }).last()
  const dlText = await dl.textContent()
  check('Berichte: ZIP für 10 Schüler*innen bereit', /10 Berichte/.test(dlText) && await dl.isEnabled(), dlText)
  // Elternbericht-Kommentar = Kommentar aus der bewerteten Lernkontrolle (Grid-Spalte).
  const feld = () => app.page.getByPlaceholder('Persönlicher Kommentar für den Elternbericht…')
  const kommentarSchritt = async () => {
    await app.page.getByRole('button', { name: /Kommentar/ }).first().click()
    await sleep(300)
  }
  await kommentarSchritt()
  check('Berichte: Anna mit Grid-Kommentar als „bearbeiten“ markiert', await p.getByRole('button', { name: /Anna Meier.*Kommentar bearbeiten/ }).count() > 0)
  await p.getByRole('button', { name: /Anna Meier/ }).first().click()
  check('Berichte: Kommentar aus der Lernkontrolle vorbefüllt', (await feld().inputValue()) === KOMMENTAR, await feld().inputValue())
  await p.keyboard.press('Escape')
  await sleep(300)
  await p.getByRole('button', { name: /Chiara Brunner/ }).first().click()
  check('Berichte: ohne Grid-Kommentar leer', (await feld().inputValue()) === '')
  await feld().fill(BERICHT_KOMMENTAR)
  await shot('05-bericht-vorschau')
  await p.getByRole('button', { name: 'Nächste/r Schüler/in' }).click() // speichert sofort
  await sleep(300)
  await p.keyboard.press('Escape')
  await sleep(300)
  check('Berichte: Chiara als „bearbeiten“ markiert', await p.getByRole('button', { name: /Chiara Brunner.*Kommentar bearbeiten/ }).count() > 0)
  await sleep(1000)

  await restart()
  p = app.page
  await openKlasse(KLASSE_NEU)
  await tab('Berichte')
  await berichtLK(VORLAGE).click()
  await kommentarSchritt()
  await p.getByRole('button', { name: /Chiara Brunner/ }).first().click()
  check('Berichte: Kommentar nach Neustart noch da', (await feld().inputValue()) === BERICHT_KOMMENTAR, await feld().inputValue())
  await p.keyboard.press('Escape')
  await openLK(VORLAGE)
  check('Grid zeigt den im Bericht geschriebenen Kommentar', (await gridZeile('Chiara Brunner').locator('input[type=text]').inputValue()) === BERICHT_KOMMENTAR)
  const rows = q("SELECT e.kommentar FROM fact_pruefung_ergebnisse e JOIN dim_schueler s ON s.id = e.schueler_id JOIN fact_pruefungen p ON p.id = e.pruefung_id WHERE s.vorname = 'Chiara' AND p.name = ? AND p.nur_rilz = 0", VORLAGE)
  check('DB: genau 1 Ergebnis mit dem Kommentar', rows.length === 1 && rows[0].kommentar === BERICHT_KOMMENTAR, JSON.stringify(rows))
}

export default flow
