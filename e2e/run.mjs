// Lehrpersonen-Flow gegen die echte Lezio-App.
//   npm run test:e2e                 → alle Schritte (App muss gebaut sein)
//   npm run test:e2e -- --build      → vorher Debug-Build mit eingebettetem Frontend
//   npm run test:e2e -- --only=06,07 → nur diese Schritte (setzen den Stand der vorherigen voraus,
//                                     daher zusammen mit --keep-db nach einem vollen Lauf)
//   npm run test:e2e -- --skip=08    → Mengentest auslassen (~3 min)
import { execSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import {
  OUT, SHOTS, EXE, REPO, SETTINGS, TEST_DB,
  launch, closeApp, isLezioRunning, results, setFlow, check, shot,
} from './lib.mjs'

const FLOWS = [
  ['01', 'Klasse + 10 Schüler*innen', './flows/01-klasse-schueler.mjs'],
  ['02', 'Vorlage → Lernkontrolle → Bewertungen', './flows/02-vorlage-lk-bewertung.mjs'],
  ['03', 'Bearbeiten, Versuche, Abschliessen', './flows/03-bearbeiten-versuche-abschluss.mjs'],
  ['04', 'Import .lezio', './flows/04-import.mjs'],
  ['05', 'RILZ, Statistik, Berichte', './flows/05-rilz-statistik-berichte.mjs'],
  ['06', 'Schüler*in löschen', './flows/06-schueler-loeschen.mjs'],
  ['07', 'Lernkontrolle, Vorlage, Fach löschen', './flows/07-lk-vorlage-fach-loeschen.mjs'],
  ['08', 'Mengentest 30 Schüler*innen / 180 Bewertungen', './flows/08-menge.mjs'],
  ['09', 'Klasse löschen', './flows/09-klasse-loeschen.mjs'],
  ['10', 'Status «nicht bearbeitet»', './flows/10-nicht-bearbeitet.mjs'],
  ['11', 'Datenbank-Datei fehlt', './flows/11-db-datei-fehlt.mjs'],
]

const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}`))
const list = (name) => arg(name)?.split('=')[1]?.split(',') ?? null
const only = list('only')
const skip = list('skip') ?? []
const keepDb = !!arg('keep-db')

const main = async () => {
  if (process.platform !== 'win32') throw new Error('Die E2E-Suite läuft nur unter Windows (WebView2).')
  if (isLezioRunning()) throw new Error('Lezio läuft bereits — bitte schliessen (Daten sichern), dann erneut starten.')
  if (arg('build')) execSync('npx tauri build --debug --no-bundle', { cwd: REPO, stdio: 'inherit' })
  if (!fs.existsSync(EXE)) throw new Error(`${EXE} fehlt — mit --build starten.`)

  fs.mkdirSync(SHOTS, { recursive: true })
  for (const f of fs.readdirSync(SHOTS)) fs.rmSync(path.join(SHOTS, f))

  // Echte Datenbank schützen: Einstellung sichern, auf Test-DB umbiegen, im finally zurück.
  const backup = fs.existsSync(SETTINGS) ? fs.readFileSync(SETTINGS) : null
  try {
    if (!keepDb) for (const s of ['', '-wal', '-shm', '-journal']) fs.rmSync(TEST_DB + s, { force: true })
    // Lezio öffnet nur eine vorhandene Datei (eine fehlende gilt als "nicht gefunden",
    // z. B. Laufwerk getrennt). 0 Byte = gültige leere SQLite-Datenbank.
    if (!fs.existsSync(TEST_DB)) fs.writeFileSync(TEST_DB, '')
    fs.mkdirSync(path.dirname(SETTINGS), { recursive: true })
    fs.writeFileSync(SETTINGS, JSON.stringify({ db_path: TEST_DB }, null, 2))

    await launch()
    for (const [id, title, file] of FLOWS) {
      if (only && !only.includes(id)) continue
      if (skip.includes(id)) continue
      console.log(`\n# ${id} – ${title}`)
      setFlow(id)
      const t0 = Date.now()
      try {
        const { default: flow } = await import(file)
        await flow()
      } catch (e) {
        const line = e.stack?.match(/flows[\\/](\d\d-[\w-]+\.mjs):(\d+)/)
        check(`Schritt ${id} lief ohne Abbruch durch`, false, `${e.message.split('\n')[0]}${line ? ` @${line[1]}:${line[2]}` : ''}`)
        await shot(`FAIL-${id}`)
        await closeApp()
        await launch()
      }
      console.log(`  (${Math.round((Date.now() - t0) / 1000)} s)`)
    }
  } finally {
    await closeApp().catch(() => {})
    if (backup) fs.writeFileSync(SETTINGS, backup)
    else fs.rmSync(SETTINGS, { force: true })
  }

  const failed = results.filter((r) => !r.ok)
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ date: new Date().toISOString(), results }, null, 2))
  console.log(`\n== ${results.length - failed.length}/${results.length} Checks bestanden`)
  for (const f of failed) console.log(`   FAIL [${f.flow}] ${f.name}${f.detail ? '  — ' + f.detail : ''}`)
  console.log(`   Screenshots + report.json: ${OUT}`)
  process.exitCode = failed.length ? 1 : 0
}

main().catch((e) => {
  console.error('\nABBRUCH:', e.message)
  process.exitCode = 2
})

