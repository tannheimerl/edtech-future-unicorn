// Klasse löschen (Einstellungen → Gefahrenzone): Klasse mit allem Zubehör weg,
// andere Klasse und Vorlagen unberührt.
import { app, restart, q, check, shot, sleep, tab, openKlasse, openLK, gridZeile, chips, confirmDelete, orphanReport } from '../lib.mjs'
import { KLASSE_NEU, VORLAGE } from './data.mjs'
import { KLASSE_2, erwartet } from './08-menge.mjs'

const vorlagen = () => q("SELECT COUNT(*) n FROM dim_lernkontrollen WHERE autor IS NULL OR autor NOT LIKE 'pruefung:%'")[0].n

const flow = async () => {
  const klasseId = q('SELECT id FROM dim_klassen WHERE name = ?', KLASSE_NEU)[0].id
  const pruefIds = q('SELECT id FROM fact_pruefungen WHERE klasse_id = ?', klasseId).map((r) => r.id)
  const vorlagenVorher = vorlagen()
  const klasse2 = q('SELECT COUNT(*) n FROM dim_schueler s JOIN dim_klassen k ON k.id = s.klasse_id WHERE k.name = ?', KLASSE_2)[0].n

  await openKlasse(KLASSE_NEU)
  await tab('Einstellungen')
  await app.page.getByRole('button', { name: 'Klasse löschen' }).click()
  await confirmDelete()
  await app.page.getByRole('heading', { name: 'Deine Klassen' }).waitFor()
  await sleep(1500)
  await restart()
  const p = app.page

  await p.getByRole('heading', { name: 'Deine Klassen' }).waitFor()
  check('Klasse nicht mehr in „Deine Klassen“', await p.getByText(KLASSE_NEU, { exact: true }).count() === 0)
  await p.evaluate((id) => { location.href = `/klassen/detail?klassId=${id}` }, klasseId)
  await p.getByText('Klasse nicht gefunden.').waitFor({ timeout: 5000 }).catch(() => {})
  check('alte Klassen-URL → „Klasse nicht gefunden.“', await p.getByText('Klasse nicht gefunden.').count() > 0)
  await p.getByRole('link', { name: 'Zur Übersicht' }).click().catch(() => {})
  await sleep(1000)

  // andere Klasse unberührt (gibt es nur, wenn Schritt 08 gelaufen ist)
  if (klasse2 > 0) {
    await openKlasse(KLASSE_2)
    check(`Klasse ${KLASSE_2}: alle 30 Schüler*innen noch da`, klasse2 === 30 && await p.getByText('Test', { exact: true }).count() === 30)
    await openLK(VORLAGE)
    const t = await chips(gridZeile('Kind01 Test')).evaluateAll((els) => els.map((e) => e.title))
    check(`Klasse ${KLASSE_2}: Bewertungen unberührt`, t.every((x, li) => x === erwartet(0, li)), JSON.stringify(t))
  }
  await shot('09-nach-klasse-loeschen')

  // DB
  check('DB: Klasse weg', q('SELECT 1 FROM dim_klassen WHERE id = ?', klasseId).length === 0)
  check('DB: Schüler*innen der Klasse weg', q('SELECT COUNT(*) n FROM dim_schueler WHERE klasse_id = ?', klasseId)[0].n === 0)
  check('DB: Lernkontrollen der Klasse weg', q('SELECT COUNT(*) n FROM fact_pruefungen WHERE klasse_id = ?', klasseId)[0].n === 0)
  check('DB: LP-Zuweisungen der Klasse weg', q('SELECT COUNT(*) n FROM bridge_lp_zuweisungen WHERE klasse_id = ?', klasseId)[0].n === 0)
  const kopien = pruefIds.filter((id) => q('SELECT 1 FROM dim_lernkontrollen WHERE autor = ?', `pruefung:${id}`).length)
  check('DB: Vorlagen-Kopien der gelöschten Lernkontrollen weg', kopien.length === 0, `${kopien.length} von ${pruefIds.length} übrig`)
  check('DB: Vorlagen bleiben erhalten', vorlagen() === vorlagenVorher, `${vorlagenVorher} → ${vorlagen()}`)
  const o = orphanReport()
  check('DB: keine Fremdschlüssel-Verletzungen', o.fremdschluessel === 0, JSON.stringify(o))
  check('DB: keine Leichen-Referenzen (Teilnehmende, Lernziele, Kopien, Versuche)',
    o.pruefungSchuelerIds + o.pruefungLernzielIds + o.kopienOhnePruefung + o.versucheOhnePruefung + o.versucheOhneLernziel === 0, JSON.stringify(o))
}

export default flow
