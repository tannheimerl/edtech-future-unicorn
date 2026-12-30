// Downgrade-Probe: Öffnet eine bereits umgestellte Datenbank mit einer
// ÄLTEREN Lezio-Version (Notfall: Lehrperson muss auf 0.2.9 zurück).
//
//   node e2e/downgrade-check.mjs --exe="<pfad>\app.exe" [--db=<umgestellte kopie>]
//
// --exe  z. B. die installierte 0.2.9 (…\Lezio\app.exe). Sie wird nur kopiert,
//        die Installation bleibt unberührt.
// --db   Standard: e2e/.out/upgrade/lezio.db aus dem letzten Upgrade-Check.
//
// Gearbeitet wird auf Kopien in e2e/.out/downgrade/; db-settings.json wird wie
// in run.mjs gesichert und immer wiederhergestellt.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DIR = path.join(REPO, 'e2e', '.out', 'downgrade')
const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=').slice(1).join('=')

const main = async () => {
  const exeQuelle = arg('exe')
  const dbQuelle = arg('db') ?? path.join(REPO, 'e2e', '.out', 'upgrade', 'lezio.db')
  if (!exeQuelle || !fs.existsSync(exeQuelle)) throw new Error('Alte Version fehlt: --exe=<pfad zu app.exe>')
  if (!fs.existsSync(dbQuelle)) throw new Error(`Umgestellte DB fehlt: ${dbQuelle} (zuerst upgrade-check laufen lassen)`)

  fs.rmSync(DIR, { recursive: true, force: true })
  // closeApp erkennt den Prozess am Pfad „…\target\debug\app.exe“.
  const exe = path.join(DIR, 'target', 'debug', 'app.exe')
  fs.mkdirSync(path.dirname(exe), { recursive: true })
  fs.copyFileSync(exeQuelle, exe)
  const db = path.join(DIR, 'lezio.db')
  fs.copyFileSync(dbQuelle, db)
  process.env.LEZIO_E2E_EXE = exe
  const { launch, closeApp, isLezioRunning, qAt, app, sleep, SETTINGS } = await import('./lib.mjs')
  if (isLezioRunning()) throw new Error('Lezio läuft bereits — bitte schliessen.')

  const klassen = qAt(db, 'SELECT name FROM dim_klassen ORDER BY name').map((r) => r.name)
  const ergebnisse = []
  const pruefe = (name, ok, detail = '') => {
    ergebnisse.push({ name, ok: !!ok })
    console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`)
  }

  const backup = fs.existsSync(SETTINGS) ? fs.readFileSync(SETTINGS) : null
  try {
    fs.mkdirSync(path.dirname(SETTINGS), { recursive: true })
    fs.writeFileSync(SETTINGS, JSON.stringify({ db_path: db }, null, 2))
    await launch()
    await sleep(4000)
    const p = app.page
    const text = await p.locator('body').innerText()
    pruefe('alte Version öffnet die umgestellte DB ohne Ladefehler', !/Daten konnten nicht geladen werden|konnte nicht geöffnet/.test(text))
    pruefe('alle Klassen sichtbar', klassen.every((k) => text.includes(k)), klassen.join(', '))
    await p.screenshot({ path: path.join(DIR, 'klassen.png'), fullPage: true })
    if (klassen[0]) {
      await p.getByText(klassen[0], { exact: true }).first().click()
      await sleep(1500)
      await p.screenshot({ path: path.join(DIR, 'klasse.png'), fullPage: true })
      pruefe('Klasse lässt sich öffnen', (await p.locator('body').innerText()).includes(klassen[0]))
    }
  } finally {
    await closeApp().catch(() => {})
    if (backup) fs.writeFileSync(SETTINGS, backup)
    else fs.rmSync(SETTINGS, { force: true })
  }
  const integ = qAt(db, 'PRAGMA integrity_check').map((r) => Object.values(r)[0])
  pruefe('integrity_check nach dem Lauf', integ.length === 1 && integ[0] === 'ok', integ.join(', '))
  const failed = ergebnisse.filter((e) => !e.ok)
  console.log(`\n== ${ergebnisse.length - failed.length}/${ergebnisse.length} Checks bestanden — Screenshots: ${DIR}`)
  process.exitCode = failed.length ? 1 : 0
}

main().catch((e) => {
  console.error('\nABBRUCH:', e.message)
  process.exitCode = 2
})
