// Status «nicht bearbeitet»: nur bei anspruchsvollen Lernzielen wählbar, übersteht
// einen Neustart, steht in der DB, zählt wie «nicht erreicht» und separat in der Statistik.
// Dazu: «Beurteilung ausstehend» bleibt nach dem Abschluss bestehen und zählt nicht.
import {
  app, restart, q, check, shot, dialog, popover, sleep, tab,
  openKlasse, openLK, gridZeile, chips, titles, setStatus, addSchueler, createFach, createVorlage, createKlassenLK,
  listenStand, STATUS,
} from '../lib.mjs'

const { R, T, N, U, NB } = STATUS
const KLASSE = '7n'
const FACH = 'NB-Fach'
const VORLAGE = 'NB-Test'
const NORA = 'Nora Test'
const OMAR = 'Omar Test'

const flow = async () => {
  let p = app.page
  check('DB-Schema kennt not_attempted',
    q("SELECT sql FROM sqlite_master WHERE name = 'fact_lernziel_status'")[0].sql.includes("'not_attempted'"))

  // createFach prüft sofort, ob es «Erstes Fach erstellen» gibt — erst die Seite fertig laden lassen.
  await p.getByRole('link', { name: 'Vorlagen für Lernkontrollen' }).click()
  await p.getByRole('button', { name: /Erstes Fach erstellen|Neues Fach/ }).first().waitFor()
  await createFach(FACH)
  await createVorlage({ name: VORLAGE, fach: FACH, g: ['NB G eins'], a: ['NB A eins', 'NB A zwei'] })
  await p.getByRole('link', { name: 'Deine Klassen' }).click()
  const erste = p.getByRole('button', { name: 'Erste Klasse erstellen' })
  await ((await erste.count()) ? erste : p.getByRole('button', { name: 'Klasse erstellen' })).click()
  await dialog().getByPlaceholder('z. B. 5a').fill(KLASSE)
  await dialog().getByRole('button', { name: 'Speichern' }).click()
  await p.getByRole('heading', { name: new RegExp(`Klasse ${KLASSE}`) }).waitFor()
  await addSchueler('Nora', 'Test')
  await addSchueler('Omar', 'Test')
  await createKlassenLK({ fach: FACH, vorlage: VORLAGE })

  // Auswahl: G-Lernziel ohne, A-Lernziel mit «Nicht bearbeitet».
  // Flyout öffnet beim Hover; wie setStatus mehrmals ansetzen, bis genau eines offen ist.
  const optionen = async (chip) => {
    for (let i = 0; i < 5; i++) {
      await chip.hover()
      await sleep(500 + i * 200)
      if ((await popover().count()) === 1) break
      await p.mouse.move(5, 5)
      await sleep(400)
    }
    const t = await popover().last().locator('button').evaluateAll((els) => els.map((e) => e.title))
    await p.mouse.move(5, 5)
    await sleep(500)
    return t
  }
  const gOpt = await optionen(chips(gridZeile(NORA)).nth(0))
  const aOpt = await optionen(chips(gridZeile(NORA)).nth(1))
  check('G-Lernziel bietet «Nicht bearbeitet» nicht an', gOpt.length > 0 && !gOpt.includes(NB), JSON.stringify(gOpt))
  check('A-Lernziel bietet «Nicht bearbeitet» an', aOpt.includes(NB), JSON.stringify(aOpt))
  check('Reihenfolge A: ausstehend · nicht bearbeitet · nicht erreicht · teilweise · erreicht',
    JSON.stringify(aOpt) === JSON.stringify([U, NB, N, T, R]), JSON.stringify(aOpt))
  check('Reihenfolge G: ausstehend · nicht erreicht · teilweise · erreicht',
    JSON.stringify(gOpt) === JSON.stringify([U, N, T, R]), JSON.stringify(gOpt))

  await setStatus(chips(gridZeile(NORA)).nth(0), R)
  await setStatus(chips(gridZeile(NORA)).nth(1), NB)
  await setStatus(chips(gridZeile(NORA)).nth(2), R)
  await setStatus(chips(gridZeile(OMAR)).nth(0), R)
  await setStatus(chips(gridZeile(OMAR)).nth(1), R)

  // Abschliessen-Dialog listet noch leere Felder; Pfeil springt zur Zeile im Raster.
  await p.getByRole('button', { name: 'Lernkontrolle abschliessen' }).click()
  await sleep(300)
  const leerDlg = await dialog().innerText()
  check('Dialog listet Omar mit «NB A zwei», Nora nicht', leerDlg.includes('Omar Test') && leerDlg.includes('NB A zwei') && !leerDlg.includes('Nora Test'),
    leerDlg.replace(/\s+/g, ' '))
  await dialog().getByRole('button', { name: 'Omar Test im Raster zeigen' }).click()
  await sleep(500)
  check('Sprung ins Raster: Dialog zu, Omars Zeile hervorgehoben',
    (await dialog().count()) === 0 && (await gridZeile(OMAR).getAttribute('data-fokus')) === 'true')

  await setStatus(chips(gridZeile(OMAR)).nth(2), N)
  await sleep(1000)
  // A-%: Nora = nur A2 zählt (100 %), Omar = R + N (50 %).
  const noraTxt = await gridZeile(NORA).innerText()
  const omarTxt = await gridZeile(OMAR).innerText()
  // G-% 100, A-% = (1 + 0) / 2 — «nicht bearbeitet» zählt wie «nicht erreicht».
  check('A-% Nora: «nicht bearbeitet» zählt wie nicht erreicht (100 % G, 50 % A)', /100%\s+50%/.test(noraTxt), noraTxt.replace(/\s+/g, ' '))
  check('A-% Omar: 50 %', /50%/.test(omarTxt), omarTxt.replace(/\s+/g, ' '))
  await shot('10-grid')
  await sleep(1500)

  await restart()
  p = app.page
  await openKlasse(KLASSE)
  await tab('Lernkontrollen')
  await sleep(500)
  const stand = await listenStand(VORLAGE)
  check('Liste: 2/2 bewertet («nicht bearbeitet» gilt als beurteilt)', stand?.bewertet === 2 && stand?.total === 2, JSON.stringify(stand))
  await openLK(VORLAGE)
  const nora = await titles(chips(gridZeile(NORA)))
  check('nach Neustart: Nora = [R | Nicht bearbeitet | R]', JSON.stringify(nora) === JSON.stringify([R, NB, R]), JSON.stringify(nora))

  const dbStatus = q(`SELECT s.status FROM fact_lernziel_status s JOIN dim_schueler d ON d.id = s.schueler_id
                      JOIN dim_lernziele l ON l.id = s.lernziel_id WHERE d.vorname = 'Nora' AND l.label = 'NB A eins'`)
  check('DB: fact_lernziel_status = not_attempted', dbStatus[0]?.status === 'not_attempted', JSON.stringify(dbStatus))
  const versuche = q("SELECT lernziel_versuche v FROM dim_schueler WHERE vorname = 'Nora'")[0].v
  check('DB: Versuch mit not_attempted gespeichert', versuche.includes('"not_attempted"'))

  // Abschliessen: keine Warnung über leere Felder.
  await p.getByRole('button', { name: 'Lernkontrolle abschliessen' }).click()
  await sleep(300)
  const dlg = await dialog().innerText()
  check('Abschliessen ohne Warnung «noch nicht beurteilt»', !/nicht beurteilt|leer/.test(dlg), dlg.replace(/\s+/g, ' '))
  await dialog().getByRole('button', { name: 'Abschliessen' }).click()
  await p.getByRole('button', { name: 'Abschluss aufheben' }).waitFor()
  await sleep(1500)

  await tab('Statistik')
  await sleep(1000)
  const txt = await p.locator('body').innerText()
  check('Statistik: 4 erreicht · 0 teilweise · 1 nicht (NB nicht als «nicht erreicht»)', /4 erreicht · 0 teilweise · 1 nicht/.test(txt),
    txt.match(/\d+ erreicht · \d+ teilweise · \d+ nicht[^\n]*/)?.[0])
  check('keine Fehlermeldung', !/konnte nicht/i.test(txt))

  // Klassenschnitt: Nora (1 + 0 + 1) / 3 = 67 %, Omar (1 + 1 + 0) / 3 = 67 %
  check('Alle Lernziele · Erreichung Ø 67 % (nicht bearbeitet = 0)', /Alle Lernziele\s+Erreichung Ø\s+67 %/.test(txt),
    txt.match(/Alle Lernziele[^\n]*\n[^\n]*\n[^\n]*/)?.[0])

  // ── Bearbeitungsquote A: Nora 1/2 = 50 %, Omar 2/2 = 100 %, Klasse Ø 75 % ──
  check('Doppelkachel «Anspruchsvolle Lernziele»: Bearbeitet Ø = 75 %',
    txt.includes('Anspruchsvolle Lernziele') && /Bearbeitet Ø\s+75 %/.test(txt), txt.match(/Bearbeitet Ø[^\n]*\n[^\n]*/)?.[0])
  check('Doppelkachel-Unterzeile: 3 von 4 bearbeitet', txt.includes('3 von 4 bearbeitet'))
  await p.getByRole('button', { name: 'A bearbeitet', exact: true }).click()
  await sleep(400)
  const liste = await p.locator('main').innerText()
  const ab = liste.slice(liste.indexOf('Bearbeiten am wenigsten A-Lernziele'))
  check('Liste «A bearbeitet»: Nora (50 %) vor Omar (100 %)',
    ab.indexOf('Nora Test') >= 0 && ab.indexOf('Nora Test') < ab.indexOf('Omar Test') && /Nora Test\s+50 %/.test(ab),
    ab.slice(0, 120).replace(/\s+/g, ' '))
  await shot('10-statistik')

  // Details · Klasse: Zähler mit «nicht bearbeitet» + Spalte «A ✓»
  await p.getByRole('button', { name: 'Details', exact: true }).last().click()
  await sleep(400)
  await p.getByRole('button', { name: 'Klasse', exact: true }).last().click()
  await sleep(400)
  const klasseTxt = await p.locator('main').innerText()
  check('Details Klasse: «1 nicht bearbeitet» separat gezählt', klasseTxt.includes('1 nicht erreicht · 1 nicht bearbeitet'),
    klasseTxt.match(/\d+ erreicht · [^\n]*/)?.[0])
  check('Details Klasse: «A ✓ 75 %»', klasseTxt.includes('A ✓ 75 %'))

  // Details · Schüler*innen: Spalte «A bearbeitet»
  await p.getByRole('button', { name: 'Schüler*innen', exact: true }).last().click()
  await sleep(500)
  const zeile = async (name) => (await p.locator('tr').filter({ hasText: name }).first().innerText()).replace(/\s+/g, ' ').trim()
  const nZeile = await zeile('Nora Test'), oZeile = await zeile('Omar Test'), kZeile = await zeile('Ø Klasse')
  check('Tabelle: Spalte «A bearbeitet» Nora 50 % / Omar 100 % / Ø 75 %',
    nZeile.endsWith('50 %') && oZeile.endsWith('100 %') && kZeile.endsWith('75 %'), `${nZeile} | ${oZeile} | ${kZeile}`)
  check('Tabelle: Nora-Zelle zeigt «1/2 A»', nZeile.includes('1/2 A'), nZeile)
  await shot('10-details')

  // Schüler-Dashboard Nora: eigene Quote + Klassenschnitt
  await p.getByRole('button', { name: 'Dashboard', exact: true }).last().click()
  await sleep(400)
  await p.getByRole('button', { name: 'A bearbeitet', exact: true }).click()
  await sleep(300)
  await p.getByRole('button', { name: /^Nora Test/ }).first().click()
  await sleep(800)
  const kind = await p.locator('main').innerText()
  check('Schüler-Dashboard Nora: Bearbeitet 50 %, Klasse Ø 75 %', /Bearbeitet\s+50 %\s+Klasse Ø 75 %/.test(kind),
    kind.match(/Bearbeitet[^\n]*\n[^\n]*\n[^\n]*/)?.[0]?.replace(/\s+/g, ' '))
  await shot('10-kind')

  // ── Beurteilung ausstehend bleibt nach dem Abschluss bestehen ──
  // Abschluss aufheben, Omar A2 leeren, wieder abschliessen.
  await openKlasse(KLASSE)
  await openLK(VORLAGE)
  await p.getByRole('button', { name: 'Abschluss aufheben' }).click()
  await sleep(300)
  if (await dialog().count()) await dialog().getByRole('button').last().click()
  await sleep(800)
  await setStatus(chips(gridZeile(OMAR)).nth(2), U)
  await sleep(1000)
  const omarAus = await gridZeile(OMAR).innerText()
  check('Raster: ausstehend zählt nicht (Omar G 100 %, A 100 %)', /100%\s+100%/.test(omarAus), omarAus.replace(/\s+/g, ' '))
  await p.getByRole('button', { name: 'Lernkontrolle abschliessen' }).click()
  await sleep(300)
  await dialog().getByRole('button', { name: 'Abschliessen' }).click()
  await p.getByRole('button', { name: 'Abschluss aufheben' }).waitFor()
  await sleep(1200)
  await p.getByRole('button', { name: 'Beurteilungen', exact: true }).click()
  await sleep(600)
  const listeTxt = await p.locator('main').innerText()
  check('Liste: abgeschlossen mit «1 Beurteilung ausstehend»', listeTxt.includes('1 Beurteilung ausstehend'))
  await shot('10-liste-ausstehend')
  await tab('Statistik')
  await sleep(1000)
  const ausTxt = await p.locator('main').innerText()
  check('Statistik: «1 nicht bearbeitet» und «1 ausstehend» separat', /4 erreicht · 0 teilweise · 0 nicht erreicht · 1 nicht bearbeitet · 1 ausstehend/.test(ausTxt),
    ausTxt.match(/\d+ erreicht · [^\n]*/)?.[0])
  await shot('10-statistik-ausstehend')
}

export default flow
