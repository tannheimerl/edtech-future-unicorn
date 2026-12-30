// Screenshots für die Notion-Hilfe: legt in einer eigenen Demo-DB einen
// Beispiel-Datensatz über die echte App an und fotografiert jede Stelle der
// Anleitung — mit roten Ringen und nummerierten Markern (①②③), die zu den
// Schrittlisten in Notion passen. Die echte Datenbank-Einstellung wird
// gesichert und immer wiederhergestellt (wie bei run.mjs).
//   node e2e/hilfe-screenshots.mjs                    (src-tauri/target/debug/app.exe muss aktuell sein)
//   node e2e/hilfe-screenshots.mjs --nur-screenshots  (bestehende Demo-DB weiterverwenden)
// Ergebnis: e2e/.out/hilfe/<kapitel>/<nr>-<was>.png, Demo-DB unter %USERPROFILE%\Music\lezio-demo.db
import fs from 'node:fs'
import path from 'node:path'
import {
  app, OUT, EXE, SETTINGS, TEST_DATA, launch, closeApp, isLezioRunning, sleep,
  nav, tab, dialog, popover, pickRow, createFach, createVorlage, addSchueler, schuelerZeile,
  gridZeile, chips, setStatus, openKlasse, STATUS,
} from './lib.mjs'

const SHOT_DIR = path.join(OUT, 'hilfe')
const DEMO_DB = path.join(process.env.USERPROFILE ?? '', 'Music', 'lezio-demo.db')
const VIEWPORT = { width: 1440, height: 900 }
const p = () => app.page
const fehler = []

// ── Markieren + fotografieren ────────────────────────────────────────────────

// Ein Eintrag ist ein Locator, ein Array von Locators (ein gemeinsamer Ring)
// oder { loc, n, ring } — n = Nummer im Badge, ring: false = nur das Badge.
const mark = async (items) => {
  const marks = []
  for (const raw of items) {
    const item = raw && raw.loc ? raw : { loc: raw }
    const parts = []
    for (const l of Array.isArray(item.loc) ? item.loc : [item.loc]) {
      const b = await l.first().boundingBox({ timeout: 3000 }).catch(() => null)
      if (b) parts.push(b)
    }
    if (!parts.length) {
      console.log(`    ⚠ Markierung ${item.n ?? ''} nicht gefunden`)
      continue
    }
    const x = Math.min(...parts.map((b) => b.x)), y = Math.min(...parts.map((b) => b.y))
    const r = Math.max(...parts.map((b) => b.x + b.width)), u = Math.max(...parts.map((b) => b.y + b.height))
    marks.push({ x, y, w: r - x, h: u - y, n: item.n ?? null, ring: item.ring !== false })
  }
  await p().evaluate((marks) => {
    for (const m of marks) {
      const px = 10 + Math.min(m.w * 0.06, 36)
      const py = 7 + Math.min(m.h * 0.22, 12)
      const left = m.x - px, top = m.y - py, w = m.w + 2 * px, h = m.h + 2 * py
      if (m.ring) {
        const d = document.createElement('div')
        d.className = '__mark'
        Object.assign(d.style, {
          position: 'fixed', left: `${left}px`, top: `${top}px`, width: `${w}px`, height: `${h}px`,
          border: '4px solid #e11d48', borderRadius: '50%', zIndex: '2147483646', pointerEvents: 'none',
        })
        document.body.appendChild(d)
      }
      if (m.n != null) {
        const b = document.createElement('div')
        b.className = '__mark'
        b.textContent = String(m.n)
        // Badge oben links am Ring (ohne Ring: links neben dem Element).
        const oben = m.ring && w < 150
        const bx = !m.ring ? m.x - 34 : oben ? left - 8 : left - 17
        const by = !m.ring ? m.y + m.h / 2 - 15 : oben ? top - 16 : top + h / 2 - 15
        Object.assign(b.style, {
          position: 'fixed', left: `${Math.max(2, bx)}px`, top: `${Math.max(2, by)}px`,
          width: '30px', height: '30px', borderRadius: '50%', background: '#e11d48', color: '#fff',
          font: '700 17px/30px Arial, sans-serif', textAlign: 'center', zIndex: '2147483647',
          pointerEvents: 'none', boxShadow: '0 0 0 2px #fff',
        })
        document.body.appendChild(b)
      }
    }
  }, marks)
}
const unmark = () => p().evaluate(() => document.querySelectorAll('.__mark').forEach((e) => e.remove()))

const shot = async (name, items = [], { top = true } = {}) => {
  if (top) {
    await p().evaluate(() => {
      if (!document.querySelector('[data-slot="dialog-content"]')) document.activeElement?.blur?.()
      window.scrollTo(0, 0)
    })
    await sleep(500)
  }
  await p().mouse.move(2, 2).catch(() => {})
  await mark(items)
  await sleep(250)
  const file = path.join(SHOT_DIR, `${name}.png`)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  await p().screenshot({ path: file })
  await unmark()
  console.log('  📷', name)
}

// Wie shot, aber ohne die Maus wegzubewegen (Hover-Zustände bleiben offen).
const shotHover = async (name, items = []) => {
  await mark(items)
  await sleep(250)
  const file = path.join(SHOT_DIR, `${name}.png`)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  await p().screenshot({ path: file })
  await unmark()
  console.log('  📷', name)
}

const versuch = async (name, fn) => {
  try { await fn() } catch (e) {
    console.log(`  ✗ ${name}: ${e.message.split('\n')[0]}`)
    fehler.push(name)
    try { await p().screenshot({ path: path.join(SHOT_DIR, `FEHLER-${name}.png`) }) } catch {}
    for (let i = 0; i < 3; i++) { try { await p().keyboard.press('Escape') } catch {} ; await sleep(200) }
    await sleep(400)
  }
}

const fit = async () => {
  try { await p().setViewportSize(VIEWPORT) } catch {}
  await sleep(300)
}

// ── Beispieldaten ─────────────────────────────────────────────────────────────

const KLASSE = '5a'
const SCHUELER = [
  ['Lena', 'Ammann', 0.95], ['Noah', 'Bürgi', 0.55], ['Mia', 'Christen', 0.8], ['Luca', 'Dubach', 0.3],
  ['Sara', 'Egli', 0.7], ['Elias', 'Fankhauser', 0.45], ['Aylin', 'Demir', 0.85], ['Matteo', 'Rossi', 0.6],
  ['Lara', 'Hofer', 0.75], ['Nils', 'Imhof', 0.35], ['Zoe', 'Jäggi', 0.9], ['Samuel', 'Kälin', 0.5],
]
const BVSA = 'Luca'
const RILZ = 'Nils'

const VORLAGEN = [
  {
    name: 'Zahlenraum bis 1000', fach: 'Mathematik',
    g: ['Zahlen bis 1000 lesen und schreiben', 'Zahlen auf Zehner und Hunderter runden', 'Zahlen am Zahlenstrahl einordnen'],
    a: ['Zahlen in verschiedenen Darstellungen vergleichen', 'Schätzungen begründen'],
  },
  {
    name: 'Leseverstehen Sachtexte', fach: 'Deutsch',
    g: ['Hauptaussagen eines Textes finden', 'Fragen zum Text beantworten'],
    a: ['Textaussagen mit eigenen Worten begründen'],
  },
  {
    name: 'Wasserkreislauf', fach: 'NMG',
    g: ['Stationen des Wasserkreislaufs benennen', 'Verdunsten und Kondensieren erklären'],
    a: ['Den Wasserkreislauf an einem Beispiel erklären'],
  },
]
const BRUCH = {
  name: 'Bruchrechnen', fach: 'Mathematik',
  g: ['Brüche erkennen und benennen', 'Brüche erweitern und kürzen'],
  a: ['Gleichnamige Brüche addieren'],
}

const KOMMENTARE = {
  'Lena Ammann': 'Arbeitet sehr selbstständig und genau.',
  'Noah Bürgi': 'Runden noch üben, sonst auf gutem Weg.',
  'Aylin Demir': 'Grosse Fortschritte seit den Sommerferien.',
  'Luca Dubach': 'Braucht noch Unterstützung beim Zahlenstrahl.',
}

// Deterministische, realistisch gestreute Bewertungen: Können der Schüler*in
// minus Schwierigkeit des Lernziels (A-Lernziele stehen hinten → schwerer).
// Bei sehr schwachem Stand auf einem A-Lernziel: «nicht bearbeitet».
const bewertung = (level, i, li, n, gCount) => {
  const schwierigkeit = 0.15 + (li / Math.max(1, n - 1)) * 0.45
  const rauschen = (((i * 7 + li * 13) % 5) - 2) * 0.07
  const x = level - schwierigkeit + rauschen
  if (li >= gCount && x < -0.25) return STATUS.NB
  return x > 0.15 ? STATUS.R : x > -0.1 ? STATUS.T : STATUS.N
}

// ── Bausteine ─────────────────────────────────────────────────────────────────

const zurListe = async () => {
  await tab('Lernkontrollen')
  const zurueck = p().getByRole('button', { name: 'Beurteilungen', exact: true })
  if (await zurueck.count()) await zurueck.click()
  await p().getByRole('button', { name: 'Neue Lernkontrolle' }).waitFor()
}

const lkOeffnen = async (name) => {
  await zurListe()
  await sleep(500)
  await p().getByText(name, { exact: true }).first().click()
  await p().getByText('Klasse (Ø)').waitFor()
  await sleep(600)
}

const klassenLK = async ({ fach, vorlage, datum, fotos = false }) => {
  await zurListe()
  if (fotos) await shot('lernkontrolle-erstellen/01-neue-lernkontrolle', [p().getByRole('button', { name: 'Neue Lernkontrolle' })])
  await p().getByRole('button', { name: 'Neue Lernkontrolle' }).click()
  await pickRow('Fach', fach)
  await dialog().getByLabel('Vorlage', { exact: true }).click()
  await popover().getByRole('button', { name: vorlage, exact: true }).click()
  await p().keyboard.press('Escape')
  await sleep(300)
  await dialog().locator('#prf-datum').fill(datum)
  if (fotos) {
    await dialog().locator('#prf-datum').blur()
    await dialog().evaluate((el) => el.querySelector('[data-slot="dialog-content"] .overflow-y-auto, .overflow-y-auto')?.scrollTo(0, 0))
    await sleep(300)
    await shot('lernkontrolle-erstellen/02-inhalt-termin', [
      { loc: dialog().getByLabel('Fach', { exact: true }), n: 1 },
      { loc: dialog().getByText('RILZ-Lernkontrolle', { exact: true }), n: 2 },
      { loc: dialog().getByLabel('Vorlage', { exact: true }), n: 3 },
      { loc: dialog().getByText('Bezeichnung', { exact: true }), n: 4, ring: false },
      { loc: dialog().getByText('Art der Leistung', { exact: true }), n: 5, ring: false },
      { loc: dialog().locator('#prf-datum'), n: 6 },
    ], { top: false })
    const liste = dialog().getByText(/werden geprüft/)
    await liste.evaluate((el) => el.scrollIntoView({ block: 'start' }))
    await sleep(400)
    await shot('lernkontrolle-erstellen/03-lernziele-waehlen', [
      { loc: liste, n: 7 },
      { loc: dialog().locator('label').filter({ has: p().locator('input[type=checkbox]') }).last(), n: 8 },
    ], { top: false })
  }
  await dialog().getByRole('button', { name: 'Weiter' }).click()
  await sleep(500)
  if (fotos) {
    await shot('lernkontrolle-erstellen/04-teilnehmende', [
      { loc: dialog().getByRole('button', { name: /Alle (ab|aus)wählen/ }), n: 1 },
      { loc: dialog().getByRole('button', { name: 'Lernkontrolle erstellen' }), n: 2 },
    ], { top: false })
  }
  await dialog().getByRole('button', { name: 'Lernkontrolle erstellen' }).click()
  await p().getByText('Klasse (Ø)').waitFor()
  await sleep(400)
}

const bewerten = async (gCount, nur = SCHUELER.length) => {
  for (const [i, [v, n, level]] of SCHUELER.slice(0, nur).entries()) {
    const row = gridZeile(`${v} ${n}`)
    const anzahl = await chips(row).count()
    for (let li = 0; li < anzahl; li++) {
      const s = bewertung(level, i, li, anzahl, gCount)
      try { await setStatus(chips(row).nth(li), s) } catch { await setStatus(chips(row).nth(li), STATUS.N) }
    }
  }
}

const abschliessen = async () => {
  await p().getByRole('button', { name: 'Lernkontrolle abschliessen' }).click()
  await dialog().getByRole('button', { name: 'Abschliessen' }).click()
  await p().getByRole('button', { name: 'Abschluss aufheben' }).waitFor()
}

// ── Erster Start ─────────────────────────────────────────────────────────────

// Ohne Einstellung übernimmt Lezio eine alte <app_data>/lezio.db (Versionen bis
// 0.2.x) statt den Einrichten-Dialog zu zeigen — die Datei dafür kurz beiseite.
const LEGACY_DB = path.join(path.dirname(SETTINGS), 'lezio.db')
const LEGACY_PARK = `${LEGACY_DB}.hilfe-screenshots-geparkt`

const ersterStart = async () => {
  fs.rmSync(SETTINGS, { force: true })
  if (fs.existsSync(LEGACY_DB)) fs.renameSync(LEGACY_DB, LEGACY_PARK)
  try {
    await ersterStartFoto()
  } finally {
    if (fs.existsSync(LEGACY_PARK)) fs.renameSync(LEGACY_PARK, LEGACY_DB)
  }
}

const ersterStartFoto = async () => {
  // launch() wartet auf die Navigation — beim ersten Start gibt es nur den Dialog.
  await launch().catch(() => {})
  app.page ??= app.browser?.contexts()[0]?.pages()[0] ?? null
  if (!app.page) throw new Error('Fenster beim ersten Start nicht erreichbar')
  await fit()
  await versuch('erster-start', async () => {
    await p().getByText('Datenbank einrichten').waitFor({ timeout: 20000 })
    await sleep(800)
    await shot('erste-schritte/01-datenbank-einrichten', [
      { loc: p().getByRole('button', { name: /Neue Datenbank anlegen/ }), n: 1 },
      { loc: p().getByRole('button', { name: /Bestehende Datenbank laden/ }), n: 2 },
    ], { top: false })
  })
  await closeApp().catch(() => {})
  await sleep(1500)
}

// ── Datensatz (mit Fotos der Erfassungsschritte) ─────────────────────────────

const datensatz = async () => {
  let mathematikAngelegt = false
  // Fächer — das erste von Hand, um den Dialog zu fotografieren
  await nav('Vorlagen für Lernkontrollen')
  await p().getByRole('button', { name: /^(Erstes Fach erstellen|Neues Fach)$/ }).first().waitFor()
  await versuch('fach-dialog', async () => {
    await shot('vorlagen/01-leer-erstes-fach', [p().getByRole('button', { name: /^(Erstes Fach erstellen|Neues Fach)$/ }).first()])
    await p().getByRole('button', { name: /^(Erstes Fach erstellen|Neues Fach)$/ }).first().click()
    await dialog().getByPlaceholder('z. B. Mathematik').fill('Mathematik')
    await shot('vorlagen/02-fach-dialog', [
      { loc: dialog().getByPlaceholder('z. B. Mathematik'), n: 1 },
      { loc: dialog().getByRole('button', { name: 'Erstellen' }), n: 2 },
    ], { top: false })
    await dialog().getByRole('button', { name: 'Erstellen' }).click()
    mathematikAngelegt = true
    await sleep(500)
    if (await dialog().count()) await p().keyboard.press('Escape')
    await sleep(300)
  })
  await sleep(500)
  const faecher = mathematikAngelegt ? ['Deutsch', 'NMG'] : ['Mathematik', 'Deutsch', 'NMG']
  for (const f of faecher) {
    await nav('Vorlagen für Lernkontrollen')
    await p().getByRole('button', { name: /^(Erstes Fach erstellen|Neues Fach)$/ }).first().waitFor()
    await createFach(f)
  }
  for (const v of VORLAGEN) await createVorlage(v)

  // Letzte Vorlage von Hand, um beide Schritte zu fotografieren
  await nav('Vorlagen für Lernkontrollen')
  await sleep(500)
  await versuch('vorlage-dialog', async () => {
    await p().getByRole('button', { name: 'Lernkontrolle', exact: true }).click()
    await dialog().getByPlaceholder('z. B. Zahlen & Rechnen').fill(BRUCH.name)
    await pickRow('Fach', BRUCH.fach)
    await pickRow('Typ', 'Standard')
    await pickRow('Schulstufe', 'Kl. 5')
    await sleep(300)
    await shot('vorlagen/04-vorlage-schritt1', [
      { loc: dialog().getByPlaceholder('z. B. Zahlen & Rechnen'), n: 1 },
      { loc: dialog().getByLabel('Fach', { exact: true }), n: 2 },
      { loc: dialog().getByLabel('Typ', { exact: true }), n: 3 },
      { loc: dialog().getByLabel('Schulstufe', { exact: true }), n: 4 },
      { loc: dialog().getByRole('button', { name: 'Weiter' }), n: 5 },
    ], { top: false })
    await dialog().getByRole('button', { name: 'Weiter' }).click()
    for (const [ph, list] of [['Grundlegendes Lernziel…', BRUCH.g], ['Anspruchsvolles Lernziel…', BRUCH.a]]) {
      for (const lz of list) {
        await dialog().getByPlaceholder(ph).fill(lz)
        await dialog().getByPlaceholder(ph).press('Enter')
      }
    }
    await sleep(300)
    await shot('vorlagen/05-vorlage-schritt2-lernziele', [
      { loc: dialog().getByPlaceholder('Grundlegendes Lernziel…'), n: 1 },
      { loc: dialog().getByPlaceholder('Anspruchsvolles Lernziel…'), n: 2 },
      { loc: dialog().getByRole('button', { name: 'Erstellen' }), n: 3 },
    ], { top: false })
    await dialog().getByRole('button', { name: 'Erstellen' }).click()
    await dialog().waitFor({ state: 'detached' }).catch(() => {})
  })
  if (!(await p().getByText(BRUCH.name, { exact: true }).count())) await createVorlage(BRUCH)

  // Klasse
  await nav('Deine Klassen')
  await p().getByRole('heading', { name: 'Deine Klassen' }).waitFor()
  await sleep(500)
  await shot('klasse-aufsetzen/01-erste-klasse', [p().getByRole('button', { name: 'Erste Klasse erstellen' })])
  await p().getByRole('button', { name: 'Erste Klasse erstellen' }).click()
  await dialog().getByPlaceholder('z. B. 5a').fill(KLASSE)
  await shot('klasse-aufsetzen/02-neue-klasse', [
    { loc: dialog().getByPlaceholder('z. B. 5a'), n: 1 },
    { loc: dialog().getByRole('button', { name: 'Speichern' }), n: 2 },
  ], { top: false })
  await dialog().getByRole('button', { name: 'Speichern' }).click()
  await p().getByRole('heading', { name: new RegExp(`Klasse ${KLASSE}`) }).waitFor()
  await sleep(500)
  await versuch('leere-klasse', () => shot('klasse-aufsetzen/03-erste-schueler', [
    p().getByRole('button', { name: /Erste\*n Schüler\*in hinzufügen|Neue\*r Schüler\*in/ }).first(),
  ]))

  // Schüler*innen; die letzte von Hand, um das Formular zu fotografieren
  for (const [v, n] of SCHUELER.slice(0, -1)) await addSchueler(v, n)
  const [lv, ln] = SCHUELER.at(-1)
  await p().getByRole('button', { name: 'Neue*r Schüler*in' }).click()
  await dialog().locator('#schueler-vorname').fill(lv)
  await dialog().locator('#schueler-nachname').fill(ln)
  await versuch('schueler-dialog', () => shot('klasse-aufsetzen/04-schueler-erfassen', [
    { loc: [dialog().locator('#schueler-vorname'), dialog().locator('#schueler-nachname')], n: 1 },
    { loc: dialog().getByText('bVSA', { exact: true }), n: 2 },
    { loc: dialog().getByText('Mathematik', { exact: true }), n: 3 },
    { loc: dialog().getByRole('button', { name: 'Speichern' }), n: 4 },
  ], { top: false }))
  await dialog().getByRole('button', { name: 'Speichern' }).click()
  await dialog().waitFor({ state: 'detached' }).catch(() => {})

  // bVSA und RILZ
  await schuelerZeile(BVSA).getByRole('button', { name: 'Schüler*in bearbeiten' }).click()
  await dialog().getByText('bVSA', { exact: true }).click()
  await dialog().getByRole('button', { name: 'Speichern' }).click()
  await dialog().waitFor({ state: 'detached' }).catch(() => {})
  await schuelerZeile(RILZ).getByRole('button', { name: 'Schüler*in bearbeiten' }).click()
  await dialog().getByText('Mathematik', { exact: true }).click()
  await sleep(300)
  await dialog().getByRole('button', { name: 'Speichern' }).click()
  await dialog().waitFor({ state: 'detached' }).catch(() => {})
  await sleep(500)

  // Lernkontrollen: zwei abgeschlossen, eine halb bewertet, eine geplant
  await klassenLK({ fach: 'Mathematik', vorlage: 'Zahlenraum bis 1000', datum: '2026-11-13' })
  await bewerten(3)
  for (const [name, text] of Object.entries(KOMMENTARE)) {
    await gridZeile(name).locator('input[type=text]').fill(text)
  }
  await sleep(1200)
  await abschliessen()

  await klassenLK({ fach: 'Deutsch', vorlage: 'Leseverstehen Sachtexte', datum: '2026-12-04' })
  await bewerten(2)
  await abschliessen()

  await klassenLK({ fach: 'NMG', vorlage: 'Wasserkreislauf', datum: '2026-12-18' })
  await bewerten(2, 7)
  await klassenLK({ fach: 'Mathematik', vorlage: BRUCH.name, datum: '2027-01-22', fotos: true })
  await sleep(1000)
}

// ── Screenshots der fertigen Stellen ─────────────────────────────────────────

const screenshots = async () => {
  // Übersicht
  await versuch('uebersicht', async () => {
    await nav('Deine Klassen')
    await sleep(800)
    await shot('uebersicht/01-navigation', [
      { loc: p().getByRole('link', { name: 'Deine Klassen' }), n: 1 },
      { loc: p().getByRole('link', { name: 'Vorlagen für Lernkontrollen' }), n: 2 },
      { loc: p().getByRole('link', { name: 'Einstellungen' }), n: 3 },
      { loc: p().getByText(/Hilfe$/).first(), n: 4 },
    ])
  })

  await openKlasse(KLASSE)

  // Klasse: Tabs und Schülerliste
  await versuch('klasse-tabs', async () => {
    await tab('Schüler*innen')
    await sleep(800)
    await shot('klasse-aufsetzen/05-klasse-tabs', [
      { loc: p().getByRole('button', { name: 'Schüler*innen', exact: true }).first(), n: 1 },
      { loc: p().getByRole('button', { name: 'Lernkontrollen', exact: true }), n: 2 },
      { loc: p().getByRole('button', { name: 'Berichte', exact: true }), n: 3 },
      { loc: p().getByRole('button', { name: 'Zusammenzug für EG', exact: true }), n: 4 },
      { loc: p().getByRole('button', { name: 'Statistik', exact: true }), n: 5 },
      { loc: p().getByRole('button', { name: 'Einstellungen', exact: true }), n: 6 },
    ])
    await shot('klasse-aufsetzen/06-schuelerliste', [
      { loc: p().getByRole('button', { name: 'Neue*r Schüler*in' }), n: 1 },
      { loc: p().getByPlaceholder(/Suchen/).first(), n: 2 },
      { loc: p().getByText(/Sortieren/).first(), n: 3 },
      { loc: p().getByRole('button', { name: 'Statistik anzeigen' }).first(), n: 4 },
      { loc: p().getByRole('button', { name: 'Schüler*in bearbeiten' }).first(), n: 5 },
      { loc: p().getByRole('button', { name: 'Schüler*in löschen' }).first(), n: 6 },
    ])
  })
  await versuch('kategorie', async () => {
    const zeile = schuelerZeile(RILZ)
    await zeile.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await sleep(400)
    await shot('klasse-aufsetzen/07-kategorie-bvsa-rilz', [
      { loc: schuelerZeile(BVSA).getByText('bVSA', { exact: true }), n: 1 },
      { loc: zeile.getByText(/RILZ/), n: 2 },
    ], { top: false })
  })
  await versuch('klasse-umbenennen', () => shot('klasse-aufsetzen/08-klasse-umbenennen', [
    p().getByRole('button', { name: 'Klassenname bearbeiten' }).first(),
  ]))
  await versuch('gefahrenzone', async () => {
    await tab('Einstellungen')
    await sleep(800)
    const knopf = p().getByRole('button', { name: /Klasse löschen/ }).first()
    await shot('klasse-aufsetzen/09-klasse-einstellungen', [knopf])
  })

  // Vorlagen
  await versuch('vorlagen-uebersicht', async () => {
    await nav('Vorlagen für Lernkontrollen')
    await sleep(800)
    await shot('vorlagen/03-uebersicht', [
      { loc: p().getByRole('button', { name: 'Neues Fach' }).first(), n: 1 },
      { loc: p().getByRole('button', { name: 'Lernkontrolle', exact: true }), n: 2 },
      { loc: p().getByRole('button', { name: /Importieren$/ }).first(), n: 3 },
      { loc: p().getByPlaceholder(/Suchen/).first(), n: 4 },
    ])
    await p().locator('button[aria-expanded]').filter({ hasText: 'Zahlenraum bis 1000' }).first().click()
    await sleep(700)
    const zeile = p().locator('button[aria-expanded]').filter({ hasText: 'Zahlenraum bis 1000' }).first()
    await zeile.hover()
    await sleep(400)
    await shotHover('vorlagen/06-vorlage-aufgeklappt', [
      { loc: p().getByRole('button', { name: 'Lernkontrolle bearbeiten' }).nth(1), n: 1 },
      { loc: p().getByRole('button', { name: 'Lernkontrolle exportieren' }).nth(1), n: 2 },
      { loc: p().getByRole('button', { name: 'Lernkontrolle löschen' }).nth(1), n: 3 },
    ])
  })
  await versuch('fach-aktionen', async () => {
    await p().getByRole('heading', { name: 'Mathematik' }).first().hover().catch(() => {})
    await sleep(300)
    await shotHover('vorlagen/07-fach-aktionen', [
      { loc: p().getByTitle('Fach bearbeiten').first(), n: 1 },
      { loc: p().getByTitle('Fach löschen').first(), n: 2 },
    ])
  })

  // Vorlagen teilen: Import
  await versuch('import', async () => {
    await shot('vorlagen-teilen/01-importieren', [p().getByRole('button', { name: /Importieren$/ }).first()])
    const d = JSON.parse(fs.readFileSync(path.join(TEST_DATA, 'Wetter (Sachkunde).lezio'), 'utf8'))
    if (d.thema && !d.lernkontrolle) { d.lernkontrolle = d.thema; delete d.thema }
    await p().locator('input[type=file]').first().setInputFiles({
      name: 'Wetter (Sachkunde).lezio', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(d)),
    })
    await dialog().getByText('Fächer zuordnen').waitFor()
    await sleep(500)
    await shot('vorlagen-teilen/02-faecher-zuordnen', [
      { loc: dialog().locator('button[data-slot="popover-trigger"]').first(), n: 1 },
      { loc: dialog().getByRole('button', { name: 'Importieren' }), n: 2 },
    ], { top: false })
    await dialog().getByRole('button', { name: 'Abbrechen' }).click()
    await sleep(500)
  })

  await openKlasse(KLASSE)

  // Lernkontrollen-Liste
  await versuch('lk-liste', async () => {
    await zurListe()
    await sleep(800)
    await shot('beurteilen/01-lernkontrollen-liste', [
      { loc: p().getByText('Abgeschlossen', { exact: true }).first(), n: 1 },
      { loc: p().getByText('Zu beurteilen', { exact: true }).first(), n: 2 },
      { loc: p().getByText('Offene Beurteilungen (Schüler*innen)').first(), n: 3 },
      { loc: p().getByRole('button', { name: /^Fach/ }).first(), n: 4 },
      { loc: p().getByRole('button', { name: /^Status/ }).first(), n: 5 },
    ])
    const zeile = p().locator('.group.relative').filter({ hasText: 'Bruchrechnen' }).first()
    await zeile.hover()
    await sleep(500)
    await shotHover('beurteilen/02-zeile-aktionen', [
      { loc: zeile.locator('span.break-words').first(), n: 1 },
      { loc: zeile.locator('[title="Abschliessen"]'), n: 2 },
      { loc: zeile.locator('[title="Bearbeiten"]'), n: 3 },
      { loc: zeile.locator('[title="Löschen"]'), n: 4 },
    ])
  })

  // Raster (laufende Lernkontrolle)
  await versuch('raster', async () => {
    await lkOeffnen('Wasserkreislauf')
    await shot('beurteilen/03-raster', [
      { loc: p().locator('div.flex.justify-end.gap-3').filter({ hasText: 'Beurteilung ausstehend durch LP' }), n: 1 },
      { loc: chips(gridZeile('Aylin Demir')).first(), n: 2 },
      { loc: gridZeile('Aylin Demir').locator('[title="Versuch hinzufügen"]').first(), n: 3 },
      { loc: [gridZeile('Aylin Demir').locator('td').nth(4), gridZeile('Aylin Demir').locator('td').nth(5)], n: 4 },
      { loc: gridZeile('Aylin Demir').locator('input[type=text]'), n: 5 },
      { loc: p().getByRole('button', { name: 'Lernkontrolle abschliessen' }), n: 6 },
    ])
  })
  await versuch('status-menue', async () => {
    const chip = chips(gridZeile('Matteo Rossi')).nth(2)
    await chip.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'center' }))
    await chip.hover()
    await sleep(900)
    await shotHover('beurteilen/04-status-menue', [
      { loc: popover().locator('button[title="Beurteilung ausstehend durch LP"]'), n: 1 },
      { loc: popover().locator('button[title="Nicht bearbeitet"]'), n: 2 },
      { loc: popover().locator('button[title="Nicht erreicht"]'), n: 3 },
      { loc: popover().locator('button[title="Teilweise erreicht"]'), n: 4 },
      { loc: popover().locator('button[title="Erreicht"]'), n: 5 },
    ])
    await p().mouse.move(5, 5)
    await sleep(500)
  })
  await versuch('g-menue', async () => {
    const chip = chips(gridZeile('Matteo Rossi')).nth(0)
    await chip.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'center' }))
    await chip.hover()
    await sleep(900)
    await shotHover('beurteilen/05-status-menue-grundlegend', [popover().first()])
    await p().mouse.move(5, 5)
    await sleep(500)
  })
  await versuch('versuch', async () => {
    const plus = gridZeile('Elias Fankhauser').locator('[title="Versuch hinzufügen"]').first()
    await plus.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'center' }))
    await plus.click()
    await sleep(700)
    await shotHover('beurteilen/06-versuch-hinzufuegen', [{ loc: gridZeile('Elias Fankhauser').locator('td').nth(1), n: 1 }])
    await p().keyboard.press('Escape')
    await sleep(400)
  })
  await versuch('abschliessen', async () => {
    await p().evaluate(() => window.scrollTo(0, 0))
    await p().getByRole('button', { name: 'Lernkontrolle abschliessen' }).click()
    await dialog().waitFor()
    await sleep(600)
    await shot('beurteilen/07-abschliessen', [
      { loc: dialog().getByText(/noch nicht beurteilt/).first(), n: 1 },
      { loc: dialog().locator('[title="Im Raster zeigen"]').first(), n: 2 },
      { loc: dialog().getByRole('button', { name: 'Abschliessen' }), n: 3 },
    ], { top: false })
    await dialog().getByRole('button', { name: 'Abbrechen' }).click()
    await sleep(400)
  })
  await versuch('rilz-raster', async () => {
    await lkOeffnen('Zahlenraum bis 1000')
    await shot('beurteilen/08-abgeschlossen', [
      { loc: p().getByRole('button', { name: 'Abschluss aufheben' }), n: 1 },
      { loc: p().getByText(/nehmen nicht teil/).first(), n: 2 },
    ])
  })

  // RILZ-Lernkontrolle (Dialog, danach abbrechen)
  await versuch('rilz-lk', async () => {
    await zurListe()
    await p().getByRole('button', { name: 'Neue Lernkontrolle' }).click()
    await pickRow('Fach', 'Mathematik')
    await dialog().getByText('RILZ-Lernkontrolle', { exact: true }).click()
    await sleep(300)
    await shot('lernkontrolle-erstellen/05-rilz-haekchen', [dialog().getByText('RILZ-Lernkontrolle', { exact: true })], { top: false })
    await p().keyboard.press('Escape')
    await sleep(500)
    if (await dialog().count()) await p().keyboard.press('Escape')
  })

  // Statistik
  await versuch('statistik-klasse', async () => {
    await tab('Statistik')
    await sleep(1500)
    await shot('statistik/01-klassen-dashboard', [
      { loc: [p().getByRole('button', { name: 'Dashboard', exact: true }), p().getByRole('button', { name: 'Details', exact: true })], n: 1 },
      { loc: p().getByRole('button', { name: /^Fach/ }).first(), n: 2 },
      { loc: p().getByRole('button', { name: /^Schüler\*in(?!nen)/ }).first(), n: 3 },
      { loc: p().getByRole('button', { name: /^Prüfung/ }).first(), n: 4 },
      { loc: p().getByRole('button', { name: /^Kategorie/ }).first(), n: 5 },
      { loc: p().getByRole('button', { name: 'So wird gerechnet' }), n: 6 },
    ])
    const karten = ['Prüfungen', 'Schwierigste Lernziele', 'Schüler*innen']
    await shot('statistik/02-klassen-karten', karten.map((t, i) => ({
      loc: p().getByText(t, { exact: true }).last(), n: i + 1,
    })))
  })
  await versuch('so-wird-gerechnet', async () => {
    await p().getByRole('button', { name: 'So wird gerechnet' }).click()
    await sleep(800)
    await shotHover('statistik/03-so-wird-gerechnet', [])
    await p().keyboard.press('Escape')
    await sleep(400)
  })
  await versuch('statistik-kind', async () => {
    await p().getByText('Elias Fankhauser', { exact: true }).first().click()
    await sleep(1500)
    await shot('statistik/05-kind-dashboard', [
      { loc: p().getByRole('button', { name: /^Schüler\*in(?!nen)/ }).first(), n: 1 },
      { loc: p().getByText(/Klasse Ø/).first(), n: 2 },
      { loc: p().getByText(/Vergleich pro/).first(), n: 3 },
      { loc: p().getByText('Stärken', { exact: true }).first(), n: 4 },
      { loc: p().getByRole('button', { name: /PDF für Elterngespräch/ }), n: 5 },
    ])
    const potenzial = p().getByText('Hier gibt es noch Potenzial', { exact: true }).first()
    await potenzial.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await sleep(500)
    await shot('statistik/06-staerken-potenzial', [
      { loc: p().getByText('Stärken', { exact: true }).first(), n: 1 },
      { loc: potenzial, n: 2 },
    ], { top: false })
  })
  await versuch('details', async () => {
    await p().getByRole('button', { name: /Zurücksetzen/ }).first().click().catch(() => {})
    await sleep(600)
    await p().getByRole('button', { name: 'Details', exact: true }).click()
    await sleep(1200)
    await p().getByText('Mathematik', { exact: true }).last().click().catch(() => {})
    await sleep(800)
    await shot('statistik/07-details-klasse', [
      { loc: [p().getByRole('button', { name: 'Fächer', exact: true }), p().getByRole('button', { name: 'Lernziele', exact: true }).last()], n: 1 },
      { loc: [p().getByRole('button', { name: 'Klasse', exact: true }), p().getByRole('button', { name: 'Schüler*innen', exact: true }).last()], n: 2 },
      { loc: p().getByText('Mathematik', { exact: true }).last(), n: 3 },
    ])
    const pct = p().locator('[data-slot="popover-trigger"]').filter({ hasText: /\d+ %/ }).first()
    await pct.hover()
    await sleep(900)
    await shotHover('statistik/04-prozent-popover', [pct])
    await p().mouse.move(5, 5)
    await sleep(400)
    await p().getByRole('button', { name: 'Schüler*innen', exact: true }).last().click()
    await sleep(1200)
    await shot('statistik/08-details-schueler', [
      { loc: p().getByText('Ø Klasse', { exact: true }).first(), n: 1 },
    ])
    await p().getByRole('button', { name: 'Lernziele', exact: true }).last().click()
    await sleep(1200)
    await shot('statistik/09-details-lernziele', [])
  })

  // Berichte
  await versuch('berichte', async () => {
    await tab('Berichte')
    await sleep(800)
    await p().locator('div.space-y-1')
      .filter({ has: p().locator('span', { hasText: /^Lernkontrolle$/ }) })
      .locator('button').first().click()
    await popover().getByRole('button', { name: /Zahlenraum bis 1000/ }).first().click()
    await sleep(800)
    const feld = (label) => p().locator('div.space-y-1').filter({ has: p().locator('span', { hasText: new RegExp(`^${label}$`) }) }).locator('button').first()
    await shot('berichte/01-bericht-erstellen', [
      { loc: feld('Fach'), n: 1 },
      { loc: feld('Lernkontrolle'), n: 2 },
      { loc: feld('Lernziele'), n: 3 },
      { loc: p().getByRole('button', { name: /Alle (ab|aus)wählen/ }).first(), n: 4 },
      { loc: p().getByText('kommentiert', { exact: true }).first(), n: 5 },
      { loc: p().getByRole('button', { name: /(ZIP|PDF) herunterladen/ }), n: 6 },
    ])
    await feld('Lernziele').click()
    await sleep(600)
    await shotHover('berichte/02-lernziele-waehlen', [])
    await p().keyboard.press('Escape')
    await sleep(400)
  })
  await versuch('bericht-vorschau', async () => {
    await p().getByTitle('Vorschau').first().click().catch(async () => p().getByText('Vorschau', { exact: true }).first().click())
    await sleep(5000)
    await shot('berichte/03-vorschau', [
      { loc: dialog().locator('textarea').first(), n: 1 },
      { loc: dialog().getByRole('button', { name: /Weiter|Vor|Nächste/ }).last(), n: 2 },
    ], { top: false })
    await p().keyboard.press('Escape')
    await sleep(500)
  })
  await versuch('bericht-hinweis', async () => {
    const feld = p().locator('div.space-y-1').filter({ has: p().locator('span', { hasText: /^Lernkontrolle$/ }) }).locator('button').first()
    await feld.click()
    await popover().getByRole('button', { name: /Wasserkreislauf/ }).first().click()
    await sleep(800)
    await shot('berichte/04-offene-beurteilungen', [
      { loc: p().getByRole('button', { name: /Zur Beurteilung/ }), n: 1 },
      { loc: p().getByText(/Lernziele? offen/).first(), n: 2 },
    ])
  })

  // Zusammenzug für EG
  await versuch('eg', async () => {
    await tab('Zusammenzug für EG')
    await sleep(1500)
    const fach = p().locator('div.space-y-1').filter({ has: p().locator('span', { hasText: /^Fach$/ }) }).locator('button').first()
    await shot('elterngespraech/01-zusammenzug', [
      { loc: fach, n: 1 },
      { loc: p().getByRole('button', { name: /Alle (ab|aus)wählen/ }).first(), n: 2 },
      { loc: p().getByTitle('Vorschau').first(), n: 3 },
      { loc: p().getByRole('button', { name: /(ZIP|PDF) herunterladen/ }), n: 4 },
    ])
    await p().getByTitle('Vorschau').first().click()
    await sleep(5000)
    await shot('elterngespraech/02-vorschau', [], { top: false })
    await p().keyboard.press('Escape')
    await sleep(500)
  })

  // Einstellungen
  await versuch('einstellungen', async () => {
    await nav('Einstellungen')
    await sleep(1000)
    await shot('einstellungen/01-datenbank', [
      { loc: p().getByRole('button', { name: 'Neue Datenbank anlegen' }), n: 1 },
      { loc: p().getByRole('button', { name: 'Bestehende Datenbank laden' }), n: 2 },
      { loc: p().getByRole('button', { name: 'Importieren', exact: true }), n: 3 },
      { loc: p().getByRole('button', { name: 'Exportieren', exact: true }), n: 4 },
    ])
    const word = p().getByRole('button', { name: 'Word-Vorlage herunterladen' })
    await word.evaluate((el) => el.scrollIntoView({ block: 'start' }))
    await p().evaluate(() => window.scrollBy(0, -140))
    await sleep(500)
    await shot('einstellungen/02-icons-im-bericht', [
      { loc: p().getByRole('button', { name: 'Icon wählen' }).first(), n: 1 },
      { loc: p().getByRole('button', { name: 'Bild hochladen' }).first(), n: 2 },
      { loc: p().getByRole('button', { name: 'Zurücksetzen' }).first(), n: 3 },
      { loc: word, n: 4 },
    ], { top: false })
    await p().getByRole('button', { name: 'Icon wählen' }).first().click()
    await dialog().waitFor()
    await sleep(600)
    await shot('einstellungen/03-icon-sets', [
      { loc: dialog().getByRole('button', { name: 'Set übernehmen' }).first(), n: 1 },
      { loc: dialog().getByText('Pflanzen', { exact: true }).first(), n: 2 },
    ], { top: false })
    await p().keyboard.press('Escape')
    await sleep(500)
    await p().evaluate(() => window.scrollTo(0, document.body.scrollHeight))
    await sleep(500)
    await shot('einstellungen/04-fachfarben', [], { top: false })
  })
}

const main = async () => {
  if (isLezioRunning()) throw new Error('Lezio läuft bereits, bitte schliessen.')
  if (!fs.existsSync(EXE)) throw new Error(`${EXE} fehlt, zuerst: npx tauri build --debug --no-bundle`)
  // --nur-screenshots: Demo-DB eines früheren Laufs weiterverwenden, nur fotografieren.
  const nurScreenshots = process.argv.includes('--nur-screenshots')
  if (!nurScreenshots) fs.rmSync(SHOT_DIR, { recursive: true, force: true })
  fs.mkdirSync(SHOT_DIR, { recursive: true })
  const backup = fs.existsSync(SETTINGS) ? fs.readFileSync(SETTINGS) : null
  try {
    if (!nurScreenshots) {
      for (const s of ['', '-wal', '-shm']) fs.rmSync(DEMO_DB + s, { force: true })
      await ersterStart()
    }
    fs.mkdirSync(path.dirname(SETTINGS), { recursive: true })
    // Lezio öffnet nur eine vorhandene Datei; 0 Byte = gültige leere SQLite-DB.
    if (!fs.existsSync(DEMO_DB)) fs.writeFileSync(DEMO_DB, '')
    fs.writeFileSync(SETTINGS, JSON.stringify({ db_path: DEMO_DB }, null, 2))
    await launch()
    await fit()
    if (!nurScreenshots) await datensatz()
    await screenshots()
  } catch (e) {
    try { await p()?.screenshot({ path: path.join(SHOT_DIR, 'FEHLER.png') }) } catch {}
    throw e
  } finally {
    await closeApp().catch(() => {})
    if (backup) fs.writeFileSync(SETTINGS, backup)
    else fs.rmSync(SETTINGS, { force: true })
  }
  console.log(`\nFertig: ${SHOT_DIR}${fehler.length ? `\nFehlgeschlagen: ${fehler.join(', ')}` : ''}`)
}

main().catch((e) => {
  console.error('\nABBRUCH:', e.message)
  process.exitCode = 1
})
