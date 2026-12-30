# E2E: Lehrpersonen-Flow

Klickt die **echte Desktop-App** durch wie eine Lehrperson im Schuljahr. Nach jedem Schritt wird die
App über das Fenster-X geschlossen und neu gestartet. Geprüft wird dann zweimal: im Frontend und
direkt in der SQLite-Datei.

## Ausführen

```sh
npm run test:e2e -- --build   # Debug-Build mit eingebettetem Frontend, dann alle Schritte
npm run test:e2e              # ohne Build (src-tauri/target/debug/app.exe muss aktuell sein)
npm run test:e2e -- --skip=08 # ohne Mengentest (spart ~3 min)
```

- Läuft nur unter **Windows** (WebView2 + CDP-Port 9222). Ein voller Lauf dauert ca. 10 min.
- **Lezio vorher schliessen.** Der Runner bricht sonst ab.
- Deine echte Datenbank wird nicht angefasst. Der Runner sichert `%APPDATA%\com.lezio.app\db-settings.json`
  und zeigt auf eine frische `e2e/.out/lezio-test.db`. Die Einstellung wird danach immer wiederhergestellt,
  auch bei Abbruch.
- Ergebnis: PASS/FAIL je Check, Exit-Code 1 bei FAIL. Screenshots und `report.json` liegen in `e2e/.out/`.
- `--only=06,07 --keep-db` wiederholt einzelne Schritte auf der Test-DB eines vorherigen vollen Laufs.

## Schritte

| # | Inhalt |
|---|---|
| 01 | Klasse anlegen, 10 Schüler*innen → Neustart |
| 02 | Fach + Vorlage mit Lernzielen → Lernkontrolle der Klasse → Bewertungen + Kommentar → Neustart |
| 03 | Sofort schliessen ohne Wartezeit, Bearbeiten (Klasse, Schüler*in, bVSA, Vorlage), Versuche, Abschliessen/Aufheben |
| 04 | Import: alte `.lezio`, mehrere Dateien, ZIP, ungültige Datei |
| 05 | RILZ (Vorauswahl), Statistik, Berichte: Elternbericht-Kommentar = Grid-Kommentar (vorbefüllt, gespeichert, beidseitig) |
| 06 | Schüler*in löschen → überall weg (Liste, Lernkontrollen, KPIs, Statistik, Berichte, Teilnehmende, DB) |
| 07 | Lernkontrolle, Vorlage, Fach löschen → überall weg, Rest unberührt |
| 08 | Mengentest: 30 Schüler*innen, alle Lernziele bewertet (180), Ladezeit |
| 09 | Klasse löschen → Klasse samt Zubehör weg, andere Klasse + Vorlagen unberührt, Waisen-Check |
| 10 | Status «nicht bearbeitet» (nur A-Lernziele, Reihenfolge, Statistik) |
| 11 | DB-Datei fehlt → Meldung mit Pfad, keine leere Ersatz-DB, nach „Erneut laden“ alles wieder da |

Bekannte Bugs sind normale Checks und bleiben rot, bis sie behoben sind (siehe Ausgabe/`report.json`).

## Upgrade-Check (0.2.9 → aktuelle Version)

Öffnet eine Datenbank aus der veröffentlichten Version mit dem aktuellen Build und prüft, dass
jede Prüfung danach exakt dieselben Versuche, Teilnehmenden, Lernziele und Kommentare zeigt.

```sh
npx tauri build --debug --no-bundle                 # aktueller Stand als app.exe
node e2e/upgrade-check.mjs --fixture                # künstliche 0.2.9-DB (e2e/fixtures/v029-db.mjs)
node e2e/upgrade-check.mjs --source="C:\…\kopie.db" # echte DB – nur eine KOPIE angeben
```

- Die Quelle wird nur gelesen und kopiert (Hash-Vergleich am Ende). Gearbeitet wird auf
  `e2e/.out/upgrade/lezio.db`; die App startet zweimal (der 2. Start darf nichts mehr schreiben).
- Geprüft werden zusätzlich: Zeilenzahlen, Anzahl Vorlagen, Status-Umstellung, `integrity_check`,
  Fremdschlüssel, Waisen, Sicherungen neben der DB.
- Ergebnis: PASS/FAIL pro Prüfung; Details in `e2e/.out/upgrade/` (`vorher.json`, `nachher.json`,
  `abweichungen.json`). Echte Datenbanken enthalten Schülernamen — `e2e/.out` ist ignoriert, die
  Quelle selbst gehört nie ins Repo.
- Downgrade-Probe (Notfall „zurück auf die alte Version“): nach einem Upgrade-Check
  `node e2e/downgrade-check.mjs --exe="<pfad>\app.exe"` – öffnet die umgestellte Kopie mit der
  alten Version (z. B. der installierten 0.2.9; sie wird nur kopiert) und prüft Laden, Klassen,
  `integrity_check`. Screenshots in `e2e/.out/downgrade/`.

## Neue Checks schreiben

- Bausteine stehen in `e2e/lib.mjs`: `openKlasse`, `openLK`, `createVorlage`, `createKlassenLK`,
  `setStatus`, `confirmDelete`, `q()` für die DB, `orphanReport()` …
- Die aktuelle Seite immer über `app.page` holen, denn sie ist nach jedem `restart()` neu.
- Status-Chips öffnen ihr Auswahlmenü beim **Hover**. Darum immer `setStatus()` nutzen, nicht `click()`.
