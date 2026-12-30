# Lezio 0.3.0 – Review-Leitfaden

Branch `beurteilung-updates`. Er basiert auf `v0.2.9` und enthält `origin/main` (Merge-Commit `cf22f3a`). Lokal ist alles committet, gepusht ist nichts.
Umfang: 147 Dateien, +12'328 / −2'928 Zeilen gegenüber `origin/main`.

## Kurzfassung

- **Teil A** enthält den bisher unveröffentlichten Arbeitsstand seit 0.2.9: Beurteilung-Tab, Statistik-Tab, Elterngespräch-PDF, Versuche pro Prüfung und Vorlagen-Kopien. Er ist thematisch auf Commits verteilt, der Code ist dabei unverändert geblieben.
- **Teil B** enthält die Fixes aus einem Audit, ein Commit pro Thema.
- **Leitplanke für das ganze Release: kein Schemaumbau.** Es gibt keine neuen Tabellen und keine neuen Spalten. Eine umgestellte Datenbank lädt deshalb weiter in 0.2.9. Die Downgrade-Probe hat das bestätigt, siehe Tests.
- Beim ersten Start schreibt nur der Upgrade-Pfad in die Datenbank, und vor jedem seiner Schritte wird eine Sicherung angelegt. Alle anderen Fixes ändern Daten nur, wenn die Lehrperson selbst etwas tut.
- Alle automatischen Prüfungen sind grün, auch gegen vier echte Datenbank-Kopien (Stand 0.2.9).

## Commits

Jede Nachricht folgt dem Schema *Warum / Für Lehrpersonen / Daten / Getestet*.

**Teil A – Arbeitsstand seit 0.2.9.** Der Code ist unverändert, er wurde nur nach Thema sortiert. Diese Commits bauen nicht einzeln, erst ab `862b03e` ist der Stand vollständig.

| Commit | Inhalt |
|---|---|
| `07f5d8c` | Abhängigkeiten: recharts, plugin-opener, sqlx, test:e2e-Script |
| `27a4665` | Datenbank: geordnete Writes (`writeChain`), Backups, Status «nicht bearbeitet» (Rust-Migration) |
| `3139054` | Prüfungen: eigene Vorlagen-Kopie und Versuche pro Prüfung, inkl. Umstellung der Altdaten |
| `d9fd65a` | Beurteilung-Tab |
| `bb66bd9` | Statistik-Tab |
| `2bda9f8` | Berichte, Elterngespräch-PDF, Bericht-Icons |
| `de9c6f3` | Klassen-Seite und UI |
| `a256b5e` | E2E-Suite (echte App über CDP) |
| `862b03e` | AGENTS.md |

**Teil B – Fixes.**

| Commit | Inhalt |
|---|---|
| `f9c3dd0` | `scripts/seed.ts` verlangt `--db=`. Vorher hat das Skript die gerade konfigurierte **echte** DB geleert. |
| `0e60db6` | Upgrade-Check (`e2e/upgrade-check.mjs`) und 0.2.9-Fixture; der E2E-Harness legt eine leere Test-DB an. |
| `d4f1182` | **Upgrade:** Test und Nachprüfung aus derselben Vorlage behalten beide ihre Bewertungen (Details unten). |
| `ca8a063` | Beim Speichern eines Kommentars werden keine Lernziel-Status mehr auf alle Lernziele der Prüfung kopiert. |
| `45f0c12` | **DB-Datei:** Import und „Bestehende laden“ prüfen die Datei vorher, der Import sichert die alte DB zuerst. Fehlt die DB-Datei, kommt eine Meldung statt einer stillen leeren Ersatz-DB. |
| `7fb915f` | Updater: Vor `install()` werden alle ausstehenden Writes gespeichert. |
| `867900c` | **Löschen:** Ein Fach, das noch verwendet wird, ist gesperrt. Klasse, Schüler*in, Prüfung und Lernkontrolle räumen State und DB konsistent auf. Ein fehlgeschlagener Write lädt den gespeicherten Stand neu. |
| `40a001c` | **RILZ:** RILZ-Kinder zählen in ihrem RILZ-Fach nicht in Klassenwerten. Ihr Elterngespräch in diesem Fach erscheint ohne Klassenvergleich. |
| `85f4d56` | Berichte: nur Teilnehmende der Prüfung, Vorschau gleich Download, eindeutige Dateinamen, Rückmeldung per Toast |
| `4eea594` | Formulare und Grid: Datum ist Pflicht. Drag & Drop wechselt nur noch G↔A. Der `.lezio`-Import wird validiert. Bearbeiten-Dialoge speichern erst beim Speichern. Ein offener Kommentar wird beim Verlassen gespeichert. |
| `fffd7aa` | Texte: Anführungszeichen, Seitentitel, „Schliessen“ |
| `a4f460f` | E2E-Flows an die aktuelle Oberfläche angepasst |
| `85374d4` | Vorlagen-Export: sichere, eindeutige Dateinamen und Rückmeldung (nicht automatisch getestet, siehe unten) |
| `69ebe41` | Toter Code entfernt (alte Schüler-Analytics, ungenutzte KPI-Helfer, `ui/select`, `ui/avatar`) |
| `e34a272` | `src-tauri/SCHEMA.md` neu geschrieben (echtes Schema, Löschregeln, RILZ, Upgrade-Pfad); AGENTS.md aktualisiert |
| `b17f632` | Version 0.3.0 in `tauri.conf.json`. Vorher stand dort 0.2.7, damit hätte der Updater das Release nie angeboten. |
| `cf22f3a` | Merge `origin/main` (Tag-Versions-Prüfung in `release.yml`), Version 0.3.0 behalten |
| `c9073d3` | Downgrade-Probe (`e2e/downgrade-check.mjs`) |

## Was beim ersten Start bei den Lehrpersonen passiert

1. **Status-Tabelle umbauen** in Rust (`src-tauri/src/db_migrate.rs`). Vorher wird mit `VACUUM INTO` eine Sicherung `<db>.vor-status-umstellung-<zeit>.db` angelegt, und ihre Integrität wird geprüft. Der Umbau selbst läuft in einer Transaktion.
2. **Alte Versuche zuordnen** (`assignLegacyVersuche`, `src/lib/versuche.ts`, wird beim Laden aufgerufen). In 0.2.9 hatten Versuche noch keine `pruefungId`.
   - **Neu:** Ein solcher Versuch wird *jeder* Prüfung der Klasse zugeordnet, die das Lernziel und die Schüler*in enthält. Bisher bekam ihn nur die älteste Prüfung.
   - Grund: Test und Nachprüfung aus derselben Vorlage teilen sich in 0.2.9 die Bewertungen. Ohne den Fix hätte die Nachprüfung danach leer gewirkt. Auf einer echten Kopie hätten so 34 Bewertungen gefehlt.
3. **Vorlagen-Umstellung** (`src/actions/vorlagen-umstellung.ts`, Plan in `planVorlagenUmstellung`, `src/lib/vorlagen.ts`).
   - Vorher wird eine Sicherung `<db>.vor-umstellung-<zeit>.db` angelegt.
   - Jede Prüfung bekommt eine eigene Kopie ihrer Vorlage (`autor = 'pruefung:<id>'`), ihre Versuche wandern dorthin.
   - Die IDs sind deterministisch, und die Schreibreihenfolge lautet Lernkontrollen → Lernziele → Schüler*innen → Status → Prüfungen. Bricht der Lauf an beliebiger Stelle ab, kommt der nächste Start zum gleichen Ergebnis. Ein vollständig umgestellter Stand löst keine weiteren Writes aus.

**Sichtbare Folge:** Alte Versuche zählen in der neuen Statistik in beiden Prüfungen (Test *und* Nachprüfung). Das ist so gewollt, die Prüfungen zeigen genau dasselbe wie in 0.2.9.

## Review-Schwerpunkte

1. **Upgrade-Pfad, höchstes Risiko:** `src/lib/versuche.ts` (`assignLegacyVersuche`), `src/lib/vorlagen.ts` (`planVorlagenUmstellung`, Guard `kopieHatSie`), `src/actions/vorlagen-umstellung.ts` (Reihenfolge und Backup). Den Selbsttest dazu enthält `scripts/check-umstellung.ts`.
2. **DB-Datei:** `src-tauri/src/db_settings.rs`.
   - `validate_db_file`: Integritätsprüfung, Pflichttabellen, Ablehnung von Strukturen bis 0.2.5.
   - `import_file`: Quelle prüfen → Backup per `VACUUM INTO` → Kopie in eine Temp-Datei → Temp prüfen → `-wal`/`-shm`/`-journal` entfernen → `rename`.
   - `choose_db_path`: kein stilles Zurückfallen mehr auf die Legacy-Datei, wenn der konfigurierte Pfad fehlt.
   - `set_db_path(create_if_missing)` überschreibt mit `create_new` keine bestehende Datei.
   - Frontend dazu: `src/lib/db-settings.ts`, `src/lib/db.ts` (`DB_FILE_MISSING`), `src/components/shared/DbLoadError.tsx`.
3. **Löschen und Cache:** die Wrapper in `src/contexts/DataContext.tsx` (`deletePruefung`, `deleteClass`, `deleteStudent`, `deleteFach` …) und `notifyDbError` in `src/lib/toast.ts` (ein Toast pro Fehlerserie, danach ein entprellter Reload).
   - Achtung bei `deleteClass`: Es löscht zuerst die Prüfungen samt Kopien und ruft dabei bewusst *kein* `entferneVersuche` auf. Sonst würden Schüler*innen geschrieben, die die DB gleich danach löscht (FK-Fehler).
4. **RILZ-Regel:** `zaehltFuerKlasse` und `ohneKlassenvergleich` in `src/lib/statistik.ts`, `src/lib/elterngespraech.ts`. Für reguläre Kinder ändern sich keine Zahlen.

## Tests und Ergebnisse

| Prüfung | Befehl | Ergebnis |
|---|---|---|
| TypeScript | `npx tsc --noEmit` | OK |
| ESLint | `npx eslint` | 6 Fehler, alles bekannte Altlasten (setState in Reset-Effects alter Modals; vorher 10), 12 Warnungen |
| Build | `npm run build` | OK |
| Rust | `cd src-tauri && cargo test --lib` | 14 passed, 2 ignored |
| Umstellung, Selbsttest | `npx tsx scripts/check-umstellung.ts` | grün; alle 61 einfachen und 3'721 doppelten Abbruchpunkte enden im selben Ergebnis |
| E2E (echte App, Flows 01–11) | `npm run test:e2e -- --build` | 151/151 |
| Upgrade-Check, Fixture | `node e2e/upgrade-check.mjs --fixture` | 22/22 |
| Upgrade-Check, 4 echte DB-Kopien | `node e2e/upgrade-check.mjs --source=<kopie>` | 22/22, 21/21, 29/29, 24/24 |
| Downgrade-Probe | `node e2e/downgrade-check.mjs --exe=<0.2.9 app.exe>` | 4/4: lädt ohne Fehler, alle Klassen sichtbar, `integrity_check` ok |

- Der Upgrade-Check vergleicht pro Prüfung Teilnehmende, Lernziele, Versuchsfolgen und Kommentare zwischen 0.2.9-Logik und neuer Logik. Die App startet dabei zweimal, und der zweite Start darf nichts mehr schreiben. Zusätzlich geprüft: Zeilenzahlen, `integrity_check`, `foreign_key_check`, Waisen und Sicherungen. Am Ende bestätigt ein Hash-Vergleich, dass die Quelle unverändert ist.
- Die echten Kopien enthalten Schülernamen und liegen deshalb **nicht** im Repo. Zum Nachprüfen eine eigene Kopie angeben.
- Alle Werkzeuge sichern `%APPDATA%\com.lezio.app\db-settings.json` und stellen die Datei danach wieder her.
- Nach `862b03e` kompiliert jeder Commit für sich (`tsc`).

**Nicht automatisch getestet:**
- Vorlagen-Export (Dateidialog), im Pilot kurz prüfen.
- macOS-Builds: alle Tests liefen unter Windows.
- Der echte Updater-Ablauf (Download → Install).

## Release-Ablauf

1. Review (Codex und Cofounder), danach `beurteilung-updates` → `main` mergen.
2. Auf `main` das Tag `v0.3.0` setzen und pushen. `release.yml` prüft, ob Tag und `tauri.conf.json` übereinstimmen (0.3.0), und legt das Release als **Entwurf** an.
3. **Pilot:** Solange das Release ein Entwurf ist, bekommt niemand das Update.
   - Den Installer aus dem Entwurf auf *einem* Gerät mit echten Daten installieren. Vorher die DB-Datei von Hand kopieren.
   - 1–2 Tage nutzen. Prüfen, ob die Sicherungen `*.vor-status-umstellung-*` und `*.vor-umstellung-*` neben der DB liegen, und eine Test-und-Nachprüfung-Kombination, die Statistik und ein Elterngespräch-PDF anschauen.
4. Erst dann „Publish release“. Ab dann liefert `releases/latest/download/latest.json` das Update an alle aus. Das sollte mit genug Abstand zu den Elterngesprächen passieren.
5. **Notfall:**
   - 0.2.9 neu installieren. Die umgestellte DB lädt dort weiter. In der Vorlagen-Bibliothek von 0.2.9 erscheinen die Prüfungs-Kopien dann zusätzlich, das ist kosmetisch.
   - Oder die Sicherung `*.vor-status-umstellung-*` zurückkopieren.

## Release-Notiz für Lehrpersonen (Entwurf)

> **Lezio 0.3.0**
> - Neu: Beurteilung-Tab mit Versuchen und «nicht bearbeitet», Statistik für Klasse und Schüler*in, Elterngespräch als PDF.
> - Beim ersten Start stellt Lezio deine Datenbank einmalig um. Vorher legt es automatisch eine Sicherung neben deiner Datei an (Name enthält „vor-status-umstellung“ bzw. „vor-umstellung“). Bitte diese Dateien vorerst nicht löschen.
> - Hast du einen Test und eine Nachprüfung aus derselben Vorlage, zeigen beide weiterhin deine bisherigen Bewertungen. Ab jetzt werden sie getrennt geführt. In der Statistik zählen die alten Bewertungen bei beiden.
> - Kinder mit RILZ zählen in ihrem RILZ-Fach nicht mehr in den Klassenwerten. Ihr Elterngespräch in diesem Fach zeigt ihre Werte ohne Klassenvergleich.
> - Ein Fach, das noch in Lernkontrollen verwendet wird, kann nicht mehr versehentlich gelöscht werden.
> - Beim Importieren einer Datenbank wird die bisherige vorher gesichert („vor-import“). Ist die Datenbank-Datei nicht erreichbar (z. B. OneDrive getrennt), zeigt Lezio eine Meldung statt einer leeren Datenbank.

## Bewusst nicht in diesem Release

- Transaktionen für Mehrschritt-Writes in Rust: grosser Umbau des Schreibpfads, mit Risiko von Sperrkonflikten neben dem Plugin-Pool.
- Umbau der Spalten-Migrationen: Auf allen 0.2.9-DBs sind sie bereits angewendet, jede Änderung am Startcode wäre reines Risiko.
- CSP, Capabilities, Binär-IPC: Eine CSP bricht sehr wahrscheinlich die PDF-Vorschau (Blob-iframes) und die Inline-Skripte von Next. Das braucht eine eigene Testrunde.
- Button- und Token-Refactor, Begriffe Prüfung/Lernkontrolle, die Lint-Altlasten in Modal-Resets: rein strukturell und über viele Dateien verteilt.
- Gespeicherte Lernziel-Reihenfolge: bräuchte eine neue Spalte.
- Verwaiste Kopien aus früheren Klassen-Löschungen aufräumen: Sie sind unsichtbar und harmlos, eine Lösch-Aktion beim Start wäre unnötig riskant.
- Migration für DBs bis 0.2.5: Alle Lehrpersonen arbeiten auf ≥ 0.2.6, solche Dateien werden mit klarer Meldung abgelehnt.
