// E2E-Harness für die echte Lezio-Desktop-App (Tauri/WebView2, nur Windows).
// Startet die gebaute app.exe mit offenem CDP-Port, hängt Playwright an,
// schliesst die App wie eine Lehrperson (Fenster-X) und liest die Test-DB
// unabhängig vom UI mit better-sqlite3.
import { createRequire } from 'node:module'
import { spawn, execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const Database = require('better-sqlite3')

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const OUT = path.join(REPO, 'e2e', '.out')
export const SHOTS = path.join(OUT, 'shots')
// LEZIO_E2E_EXE: andere Build-Version (Upgrade-/Downgrade-Test). Der Pfad muss auf
// "…\target\debug\app.exe" enden, sonst erkennt closeApp den Prozess nicht.
export const EXE = process.env.LEZIO_E2E_EXE ?? path.join(REPO, 'src-tauri', 'target', 'debug', 'app.exe')
export const TEST_DATA = path.join(REPO, 'test-data')
export const SETTINGS = path.join(process.env.APPDATA ?? '', 'com.lezio.app', 'db-settings.json')
export const TEST_DB = path.join(OUT, 'lezio-test.db')

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// ── App-Lebenszyklus ──────────────────────────────────────────────────────────

// `app.page` ist nach jedem Neustart eine neue Seite — Flows lesen sie immer
// frisch über `app.page`, nie über eine zwischengespeicherte Variable.
export const app = { page: null, browser: null, startMs: 0 }

export const isLezioRunning = () =>
  execFileSync('powershell', ['-NoProfile', '-Command',
    `@(Get-Process app -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '*target\\debug\\app.exe' }).Count`,
  ]).toString().trim() !== '0'

export const launch = async () => {
  const t0 = Date.now()
  spawn(EXE, [], {
    detached: true,
    stdio: 'ignore',
    env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=9222' },
  }).unref()
  for (let i = 0; i < 60 && !app.browser; i++) {
    try {
      app.browser = await chromium.connectOverCDP('http://127.0.0.1:9222')
    } catch {
      await sleep(500)
    }
  }
  if (!app.browser) throw new Error('App nicht erreichbar (CDP-Port 9222)')
  let page
  for (let i = 0; i < 40 && !page; i++) {
    page = app.browser.contexts()[0]?.pages()[0]
    if (!page) await sleep(250)
  }
  page.setDefaultTimeout(10000)
  page.on('pageerror', (e) => console.log('    [pageerror]', e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('[updater]')) console.log('    [console.error]', m.text())
  })
  await page.getByRole('link', { name: 'Deine Klassen' }).waitFor({ timeout: 20000 })
  // Der statische Export malt den Header vor der Hydration; Klicks davor gehen verloren.
  await page.waitForLoadState('load')
  await sleep(1200)
  app.page = page
  app.startMs = Date.now() - t0
  return page
}

// Fenster-X (WM_CLOSE), auf Prozessende warten. Kill nur als Notfall.
export const closeApp = async () => {
  try { await app.browser?.close() } catch {}
  app.browser = null
  app.page = null
  execFileSync('powershell', ['-NoProfile', '-Command',
    `$p = Get-Process app -ErrorAction SilentlyContinue | Where-Object { $_.Path -like '*target\\debug\\app.exe' }; ` +
    `foreach ($x in $p) { $x.CloseMainWindow() | Out-Null; if (-not $x.WaitForExit(15000)) { $x.Kill(); 'KILLED' } }`,
  ], { stdio: 'inherit' })
  await sleep(500)
}

export const restart = async () => {
  await closeApp()
  return launch()
}

// ── DB (readonly, unabhängig vom UI) ──────────────────────────────────────────

export const qAt = (dbPath, sql, ...params) => {
  const conn = new Database(dbPath, { readonly: true, fileMustExist: true })
  try { return conn.prepare(sql).all(...params) } finally { conn.close() }
}

export const q = (sql, ...params) => qAt(TEST_DB, sql, ...params)

// Verwaiste Referenzen: Fremdschlüssel + die JSON-Referenzen, die SQLite nicht kennt.
export const orphanReport = (dbPath = TEST_DB) => {
  const q = (sql, ...params) => qAt(dbPath, sql, ...params)
  const fk = q('PRAGMA foreign_key_check')
  const schueler = new Set(q('SELECT id FROM dim_schueler').map((r) => r.id))
  const lernziele = new Set(q('SELECT id FROM dim_lernziele').map((r) => r.id))
  const pruefungen = q('SELECT id, schueler_ids, lernziel_ids FROM fact_pruefungen')
  const pruefIds = new Set(pruefungen.map((p) => p.id))
  const out = {
    fremdschluessel: fk.length,
    pruefungSchuelerIds: 0, // IDs gelöschter Schüler*innen in fact_pruefungen.schueler_ids
    pruefungLernzielIds: 0,
    kopienOhnePruefung: 0, // Vorlagen-Kopien (autor = 'pruefung:<id>') ohne ihre Prüfung
    versucheOhnePruefung: 0, // Versuche in dim_schueler.lernziel_versuche zu gelöschten Prüfungen
    versucheOhneLernziel: 0,
  }
  for (const p of pruefungen) {
    out.pruefungSchuelerIds += JSON.parse(p.schueler_ids).filter((id) => !schueler.has(id)).length
    out.pruefungLernzielIds += JSON.parse(p.lernziel_ids).filter((id) => !lernziele.has(id)).length
  }
  for (const k of q("SELECT autor FROM dim_lernkontrollen WHERE autor LIKE 'pruefung:%'")) {
    if (!pruefIds.has(k.autor.slice('pruefung:'.length))) out.kopienOhnePruefung++
  }
  for (const s of q('SELECT lernziel_versuche FROM dim_schueler')) {
    const map = JSON.parse(s.lernziel_versuche || '{}')
    for (const [lzId, versuche] of Object.entries(map)) {
      if (!lernziele.has(lzId)) out.versucheOhneLernziel += versuche.length
      out.versucheOhnePruefung += versuche.filter((v) => v.pruefungId && !pruefIds.has(v.pruefungId)).length
    }
  }
  return out
}

// ── Ergebnis-Log ──────────────────────────────────────────────────────────────

export const results = []
let currentFlow = ''
export const setFlow = (name) => { currentFlow = name }
export const check = (name, ok, detail = '') => {
  results.push({ flow: currentFlow, name, ok: !!ok, detail: String(detail) })
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== '' ? '  — ' + detail : ''}`)
}

export const shot = async (name) => {
  try { await app.page?.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true }) } catch {}
}

// ── UI-Bausteine ──────────────────────────────────────────────────────────────

const p = () => app.page
export const dialog = () => p().locator('[data-slot="dialog-content"]').last()
export const popover = () => p().locator('[data-slot="popover-content"]')

export const nav = (name) => p().getByRole('link', { name }).click()
export const tab = (name) => p().getByRole('button', { name, exact: true }).click()

export const openKlasse = async (name) => {
  await nav('Deine Klassen')
  await p().getByRole('heading', { name: 'Deine Klassen' }).waitFor()
  await p().getByText(name, { exact: true }).first().click()
  await p().getByRole('heading', { name: new RegExp(`Klasse ${name}`) }).waitFor()
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Zeile einer Lernkontrolle in der Liste, exakt über den Namen (nicht „Bruchrechnen RILZ“ für „Bruchrechnen“).
export const lkZeile = (name) =>
  p().locator('.group.relative').filter({ has: p().locator('span.break-words', { hasText: new RegExp(`^${esc(name)}$`) }) })


export const openLK = async (name) => {
  await tab('Lernkontrollen')
  // Steht noch ein Grid offen (z. B. nach lkAbschliessen), führt der Tab nicht
  // zurück zur Liste — dann über den Brotkrumen „‹ Beurteilungen“.
  const zurListe = p().locator('nav').getByRole('button', { name: /Beurteilungen/ })
  if (await zurListe.count()) {
    await zurListe.first().click()
    await sleep(300)
  }
  await p().getByRole('button', { name: 'Neue Lernkontrolle' }).waitFor()
  await sleep(300)
  if (!(await lkZeile(name).count()) && (await p().getByRole('button', { name: /Abgeschlossen/ }).count())) {
    await p().getByRole('button', { name: /Abgeschlossen/ }).first().click()
  }
  await lkZeile(name).first().locator('button').first().click()
  await p().getByText('Klasse (Ø)').waitFor()
  await sleep(300)
}

// Die Statistik zählt nur abgeschlossene Lernkontrollen: für Statistik-Checks
// kurz abschliessen und danach wieder öffnen (sonst wäre das Grid gesperrt).
export const lkAbschliessen = async (name) => {
  await openLK(name)
  await p().getByRole('button', { name: 'Lernkontrolle abschliessen' }).first().click()
  await dialog().getByRole('button', { name: 'Abschliessen' }).click()
  await p().getByRole('button', { name: 'Abschluss aufheben' }).first().waitFor()
  await sleep(800)
}

export const lkAufheben = async (name) => {
  await openLK(name)
  await p().getByRole('button', { name: 'Abschluss aufheben' }).first().click()
  await sleep(300)
  if (await dialog().count()) await dialog().getByRole('button').last().click()
  await p().getByRole('button', { name: 'Lernkontrolle abschliessen' }).first().waitFor()
  await sleep(800)
}

// Berichte-Tab: Lernkontrolle im Dropdown „Lernkontrolle“ wählen (2. Feld nach „Fach“).
export const berichtWaehlen = async (name) => {
  await p().locator('[data-slot="popover-trigger"]').nth(1).click()
  await popover().getByRole('button', { name: new RegExp(`^${esc(name)}\\s*\\d`) }).first().click()
  await sleep(400)
}

// „n Berichte“ im Download-Kasten des Berichte-Tabs.
export const berichteAnzahl = async () => {
  const m = (await p().locator('body').innerText()).match(/(\d+) Berichte?\b/)
  return m ? Number(m[1]) : null
}

// Zeile einer Schüler*in in der Berichte-Liste (enthält „kommentiert“/„ohne Kommentar“).
export const berichtZeile = (fullName) =>
  p().locator('div').filter({ has: p().getByRole('button', { name: `Vorschau ${fullName}`, exact: true }) }).last()

// Dropdown-Feld (ModalRow) im offenen Modal wählen.
export const pickRow = async (label, option) => {
  await dialog().getByLabel(label, { exact: true }).click()
  await popover().getByRole('button', { name: option, exact: true }).last().click()
}

export const confirmDelete = async () => {
  await dialog().getByPlaceholder('löschen').fill('löschen')
  await dialog().getByRole('button', { name: 'Löschen', exact: true }).click()
  await dialog().waitFor({ state: 'detached' }).catch(() => {})
}

// `enter: true` speichert per Enter-Taste statt über den Button.
export const addSchueler = async (vorname, nachname, { enter = false } = {}) => {
  const first = p().getByRole('button', { name: 'Erste*n Schüler*in hinzufügen' })
  await ((await first.count()) ? first : p().getByRole('button', { name: 'Neue*r Schüler*in' })).click()
  await dialog().locator('#schueler-vorname').fill(vorname)
  await dialog().locator('#schueler-nachname').fill(nachname)
  if (enter) await dialog().locator('#schueler-nachname').press('Enter')
  else await dialog().getByRole('button', { name: 'Speichern' }).click()
  await dialog().waitFor({ state: 'detached' }).catch(() => {})
  await p().getByRole('cell', { name: vorname, exact: true }).first().waitFor()
}

export const schuelerZeile = (vorname) =>
  p().locator('tr').filter({ has: p().getByRole('cell', { name: vorname, exact: true }) })

// Vorlage unter /lernziele anlegen (Fach muss existieren).
export const createVorlage = async ({ name, fach, typ = 'Standard', stufe = 'Kl. 5', g = [], a = [] }) => {
  await nav('Vorlagen für Lernkontrollen')
  await p().getByRole('button', { name: 'Lernkontrolle', exact: true }).click()
  await dialog().getByPlaceholder('z. B. Zahlen & Rechnen').fill(name)
  if (await dialog().getByLabel('Fach', { exact: true }).count()) await pickRow('Fach', fach)
  await pickRow('Typ', typ)
  await pickRow('Schulstufe', stufe)
  await dialog().getByRole('button', { name: 'Weiter' }).click()
  for (const [ph, list] of [['Grundlegendes Lernziel…', g], ['Anspruchsvolles Lernziel…', a]]) {
    for (const lz of list) {
      await dialog().getByPlaceholder(ph).fill(lz)
      await dialog().getByPlaceholder(ph).press('Enter')
    }
  }
  await dialog().getByRole('button', { name: 'Erstellen' }).click()
  await dialog().waitFor({ state: 'detached' }).catch(() => {})
}

export const createFach = async (name) => {
  await nav('Vorlagen für Lernkontrollen')
  const first = p().getByRole('button', { name: 'Erstes Fach erstellen' })
  await ((await first.count()) ? first : p().getByRole('button', { name: 'Neues Fach' })).click()
  await dialog().getByPlaceholder('z. B. Mathematik').fill(name)
  await dialog().getByRole('button', { name: 'Erstellen' }).click()
  await sleep(400)
  // „Erstes Fach erstellen“ öffnet direkt das Lernkontrolle-Modal — schliessen.
  if (await dialog().count()) await p().keyboard.press('Escape')
  await sleep(300)
}

// Neue Lernkontrolle in der offenen Klasse aus einer Vorlage. Liefert die im
// Schritt „Teilnehmende“ vorausgewählten Namen.
export const createKlassenLK = async ({ fach, vorlage, rilz = false, create = true }) => {
  await tab('Lernkontrollen')
  // Aus dem offenen Grid zurück zur Liste (dort sitzt „Neue Lernkontrolle“).
  const zurueck = p().getByRole('button', { name: 'Beurteilungen', exact: true })
  if (await zurueck.count()) await zurueck.click()
  await p().getByRole('button', { name: 'Neue Lernkontrolle' }).click()
  await pickRow('Fach', fach)
  if (rilz) await dialog().getByText('RILZ-Lernkontrolle').click()
  await dialog().getByLabel('Vorlage', { exact: true }).click()
  await popover().getByRole('button', { name: vorlage, exact: true }).click()
  await p().keyboard.press('Escape')
  await sleep(300)
  const name = await dialog().locator('#prf-name').inputValue()
  await dialog().getByRole('button', { name: 'Weiter' }).click()
  await sleep(300)
  const selected = await checkedTeilnehmende()
  if (create) {
    await dialog().getByRole('button', { name: 'Lernkontrolle erstellen' }).click()
    await p().getByText('Klasse (Ø)').waitFor()
  } else {
    await p().keyboard.press('Escape')
  }
  return { name, selected }
}

export const checkedTeilnehmende = () =>
  dialog().locator('input[type=checkbox][aria-label]').evaluateAll((els) =>
    els.filter((e) => e.checked && !/Alle/.test(e.getAttribute('aria-label') ?? '')).map((e) => e.getAttribute('aria-label')))

// Zähler der ersten Statistik-Zeile (Ebene „Fächer“, Personen „Klasse“).
export const statistikZaehler = async () => {
  // «· n nicht bearbeitet» und «· n ausstehend» stehen nur da, wenn > 0.
  const m = (await p().locator('body').innerText())
    .match(/(\d+) erreicht · (\d+) teilweise · (\d+) nicht erreicht(?: · (\d+) nicht bearbeitet)?(?: · (\d+) ausstehend)?/)
  if (!m) return null
  const [erreicht, teilweise, nicht, nichtBearbeitet, offen] = m.slice(1).map((v) => Number(v ?? 0))
  return { erreicht, teilweise, nicht, nichtBearbeitet, offen, total: erreicht + teilweise + nicht + nichtBearbeitet + offen }
}

// „x/y bewertet“ einer Lernkontrolle in der Liste (Tab Lernkontrollen).
export const listenStand = async (lkName) => {
  const row = lkZeile(lkName).first()
  if (!(await row.count())) return null
  const m = (await row.innerText()).match(/(\d+)\/(\d+) bewertet/)
  return m ? { bewertet: Number(m[1]), total: Number(m[2]) } : null
}

export const offeneBeurteilungen = async () => {
  const m = (await p().locator('body').innerText()).match(/Offene Beurteilungen \(Schüler\*innen\)\s+(\d+)/)
  return m ? Number(m[1]) : null
}

// Wurde irgendwo der Fehler-Toast fürs Speichern angezeigt?
export const speicherFehler = async () => (await p().getByText('konnte nicht gespeichert werden').count()) > 0

// ── Beurteilungs-Grid ─────────────────────────────────────────────────────────

export const STATUS = {
  R: 'Erreicht',
  T: 'Teilweise erreicht',
  N: 'Nicht erreicht',
  // LEZIO_E2E_ALT=1: Label der Version vor «nicht bearbeitet» (Upgrade-/Downgrade-Test).
  U: process.env.LEZIO_E2E_ALT ? 'Nicht bearbeitet / Nicht bewertet' : 'Beurteilung ausstehend durch LP',
  NB: 'Nicht bearbeitet',
}

export const gridZeile = (fullName) => p().locator('tr').filter({ has: p().getByText(fullName, { exact: true }) })
export const chips = (row) => row.locator('button[data-slot="popover-trigger"]:not([title="Versuch hinzufügen"])')
export const titles = (loc) => loc.evaluateAll((els) => els.map((e) => e.title))

// Status setzen: Chip hovern (öffnet Flyout), Status-Button klicken. Chips, über
// die die Maus fährt, öffnen kurz mit — warten, bis nur der gewünschte offen ist.
export const setStatus = async (trigger, label) => {
  for (let runde = 0; runde < 2; runde++) {
    // Breite Grids scrollen seitlich; die sticky Namensspalte darf den Chip nicht verdecken.
    await trigger.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'center' }))
    for (let attempt = 0; attempt < 5; attempt++) {
      await trigger.hover()
      await sleep(400 + attempt * 200)
      if ((await popover().count()) === 1) break
      // Hängengebliebene Flyouts schliessen, Maus raus aus dem Grid, damit mouseenter neu feuert.
      if ((await popover().count()) > 1) await p().keyboard.press('Escape')
      await p().mouse.move(5, 5)
      await sleep(400)
    }
    if ((await popover().count()) !== 1) throw new Error(`Status-Flyout nicht eindeutig (${await popover().count()} offen)`)
    try {
      await popover().locator(`button[title="${label}"]`).click({ timeout: 3000 })
      await sleep(400)
      return
    } catch (e) {
      if (runde === 1) throw e
      await p().mouse.move(5, 5) // Flyout hat sich beim Klick geschlossen — neu ansetzen
      await sleep(500)
    }
  }
}
