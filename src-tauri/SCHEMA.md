# Lezio – Datenbankschema (aktueller Stand)

> **Quelle der Wahrheit** ist der Code: `src/lib/schema.ts` (`SCHEMA_SQL`,
> `MIGRATION_STATEMENTS`) und `src/lib/drizzle/schema.ts`. Dieses Dokument bei
> jeder Änderung an Schema **oder Bedeutung** einer Spalte nachführen.
>
> Lokale SQLite-Datei (Tauri, `tauri-plugin-sql`), kein Server, eine
> Lehrperson pro Datei. Den Speicherort wählt die Lehrperson; er steht in
> `db-settings.json` im App-Konfigurationsordner (`com.lezio.app`). Die frühere
> Standarddatei `<app_data>/lezio.db` wird nur übernommen, wenn noch gar kein
> Pfad konfiguriert ist. Fehlt die konfigurierte Datei, meldet die App
> „Datenbank nicht gefunden“ – sie legt **keine** neue leere Datei an.
>
> Fremdschlüssel sind auf allen Verbindungen aktiv (sqlx-Default
> `foreign_keys=ON`). `TEXT (JSON)` = JSON-String in einer TEXT-Spalte,
> (de)serialisiert in `src/actions/db-read.ts` / `db-write.ts`.
> `INTEGER (0/1)` sind Booleans.

---

## Übersicht

```
dim_faecher
  └── dim_lernkontrollen        Vorlagen (autor NULL) und Klassen-Kopien (autor 'pruefung:<id>')
        └── dim_lernziele
dim_lehrpersonen
dim_klassen ──────────────── bridge_lp_zuweisungen (→ dim_lehrpersonen)
  ├── dim_schueler
  │     ├── fact_lernziel_status          (→ dim_lernziele)
  │     ├── fact_kommentare               (→ dim_lernziele)
  │     ├── fact_lernkontrolle_kommentare (→ dim_lernkontrollen)
  │     └── fact_pruefung_ergebnisse      (→ fact_pruefungen)
  └── fact_pruefungen (→ dim_faecher)
dim_bericht_icons
```

Naming: `dim_` = Stammdaten · `fact_` = Bewegungsdaten · `bridge_` = Zuordnung.
IDs sind `TEXT PRIMARY KEY` (UUIDs; bei der Vorlagen-Umstellung deterministisch).

---

## Tabellen

### `dim_faecher`
| Spalte | Typ | Bemerkung |
|--------|-----|-----------|
| id | TEXT PK | |
| name | TEXT NOT NULL | z. B. `'Deutsch'` |
| color_index | INTEGER | Index in `FACH_COLORS` (0–7), NULL = positionsbasiert |
| created_at | TEXT | `datetime('now')` |

### `dim_lernkontrollen`
Vorlagen der Bibliothek **und** die Lernkontrollen in den Klassen (Kopien) –
siehe `src/lib/vorlagen.ts`.

| Spalte | Typ | Bemerkung |
|--------|-----|-----------|
| id | TEXT PK | |
| fach_id | TEXT NOT NULL → dim_faecher | ohne CASCADE – `dbDeleteFach` löscht ausdrücklich |
| name | TEXT NOT NULL | |
| typ | TEXT | `'standard'` \| `'rilz'`, Default `'standard'` |
| standard_lernkontrolle_id | TEXT → dim_lernkontrollen | nur RILZ: zugehörige Standard-Lernkontrolle; wird beim Löschen der Standard-LK auf NULL gesetzt |
| faellig_am | TEXT | `YYYY-MM-DD` |
| stufe | TEXT (JSON-Array, int) | Jahrgangsstufen, z. B. `[5, 6]` |
| zyklus | TEXT (JSON-Array, int) | |
| autor | TEXT | `'pruefung:<pruefungId>'` = Kopie einer Vorlage für genau diese Prüfung; NULL = Vorlage. Vorlage bearbeiten/löschen berührt Kopien nie |
| autor_lp_id | TEXT → dim_lehrpersonen | |
| created_at | TEXT | |

### `dim_lernziele`
| Spalte | Typ | Bemerkung |
|--------|-----|-----------|
| id | TEXT PK | |
| lernkontrolle_id | TEXT NOT NULL → dim_lernkontrollen | ohne CASCADE – `dbDeleteLernkontrolle` löscht ausdrücklich |
| kategorie | TEXT NOT NULL | `'grundlegend'` \| `'anspruchsvoll'` (CHECK) |
| label | TEXT NOT NULL | |
| kriterien | TEXT (JSON-Array) | |
| stufe | TEXT (JSON-Array, int) | |
| beschreibung | TEXT | |
| created_at | TEXT | |

Reihenfolge: Es gibt keine Positionsspalte. Die Anlage-Reihenfolge (`rowid`,
`upsert` behält sie) ist die Reihenfolge der Vorlage; gelesen wird mit
`ORDER BY rowid`, Kopien werden in Vorlagen-Reihenfolge eingefügt. Angezeigt
wird pro Lernkontrolle G vor A (`pruefungLernziele` in `src/lib/pruefungen.ts`).
Der Bearbeiten-Dialog bietet deshalb kein Drag & Drop an (auch kein Wechsel
G ↔ A eines bestehenden Lernziels).

### `dim_lehrpersonen`
| Spalte | Typ | Bemerkung |
|--------|-----|-----------|
| id | TEXT PK | `'lp1'` wird vom Schema angelegt (Altlast für FK-Bezüge) |
| name | TEXT NOT NULL | |
| kuerzel | TEXT NOT NULL | |
| created_at | TEXT | |

### `dim_klassen`
| Spalte | Typ | Bemerkung |
|--------|-----|-----------|
| id | TEXT PK | |
| name | TEXT NOT NULL | z. B. `'5a'` |
| schuljahr | TEXT | |
| vorgaenger_klasse_id | TEXT → dim_klassen | Klassenübergabe (Funktion derzeit ohne UI); ohne ON DELETE – `dbDeleteKlasse` setzt Verweise zuerst auf NULL |
| created_at | TEXT | |

### `bridge_lp_zuweisungen`
| Spalte | Typ | Bemerkung |
|--------|-----|-----------|
| id | TEXT PK | |
| klasse_id | TEXT NOT NULL → dim_klassen (CASCADE) | |
| lp_id | TEXT NOT NULL → dim_lehrpersonen | |
| fach_ids | TEXT (JSON-Array) | |
| rolle | TEXT | `'klassenlehrperson'` \| `'fachlehrperson'` \| `'heilpaedagogin'` |

Constraint: `UNIQUE (klasse_id, lp_id)`.

### `dim_schueler`
| Spalte | Typ | Bemerkung |
|--------|-----|-----------|
| id | TEXT PK | |
| klasse_id | TEXT NOT NULL → dim_klassen (CASCADE) | ältere Datenbanken ohne CASCADE – `dbDeleteKlasse` löscht Schüler*innen darum ausdrücklich |
| vorname, nachname | TEXT NOT NULL | |
| note | TEXT | Freitext-Notiz |
| bvsa | INTEGER (0/1) | Kennzeichnung; wirkt in keiner Berechnung |
| rilz_fach_ids | TEXT (JSON-Array) | Fächer, in denen das Kind RILZ hat (siehe Fachregel RILZ) |
| competency_status | TEXT (JSON) | `Record<kompetenzId, Status>` |
| lernziel_versuche | TEXT (JSON) | `Record<lernzielId, Versuch[]>`, `Versuch = { date, status?, withHelp?, pruefungId }` – `pruefungId` = Prüfung, in der der Versuch erfasst wurde. Der Status eines Lernziels **in einer Prüfung** ist ihr letzter Versuch (`pruefungStatus` in `src/lib/versuche.ts`) |
| progress_history | TEXT (JSON) | |
| created_at | TEXT | |

### `fact_lernziel_status`
| Spalte | Typ | Bemerkung |
|--------|-----|-----------|
| schueler_id | TEXT → dim_schueler (CASCADE) | PK |
| lernziel_id | TEXT → dim_lernziele (CASCADE) | PK |
| status | TEXT NOT NULL | `'not_reached'` \| `'partially_reached'` \| `'reached'` \| `'not_attempted'` (nicht bearbeitet; nur A-Lernziele; zählt in Prozenten wie nicht erreicht). Keine Zeile = Beurteilung ausstehend |
| updated_at | TEXT | nur beim Anlegen gesetzt |

„Offizieller“ Stand = letzter Versuch über alle Prüfungen. Grid, Statistik,
Berichte und Elterngespräch lesen dagegen den Stand der jeweiligen Prüfung aus
`lernziel_versuche`. Status entstehen nur aus Versuchen.

### `fact_kommentare`
Kommentar pro Schüler*in × Lernziel. In der Oberfläche derzeit nicht genutzt.

| Spalte | Typ | Bemerkung |
|--------|-----|-----------|
| schueler_id | TEXT → dim_schueler (CASCADE) | PK |
| lernziel_id | TEXT → dim_lernziele (CASCADE) | PK |
| text | TEXT NOT NULL | |
| created_at | TEXT NOT NULL | wird bei jeder Änderung überschrieben |

### `fact_lernkontrolle_kommentare`
Kommentar pro Schüler*in × Lernkontrolle. In der Oberfläche derzeit nicht genutzt.

| Spalte | Typ | Bemerkung |
|--------|-----|-----------|
| schueler_id | TEXT → dim_schueler (CASCADE) | PK |
| lernkontrolle_id | TEXT → dim_lernkontrollen (CASCADE) | PK |
| text | TEXT NOT NULL | |
| updated_at | TEXT NOT NULL | |

### `fact_pruefungen`
Eine Lernkontrolle einer Klasse (im Code „Prüfung“).

| Spalte | Typ | Bemerkung |
|--------|-----|-----------|
| id | TEXT PK | |
| klasse_id | TEXT NOT NULL → dim_klassen (CASCADE) | |
| fach_id | TEXT NOT NULL → dim_faecher | |
| name | TEXT NOT NULL | |
| datum | TEXT NOT NULL | `YYYY-MM-DD`, Fälligkeit; im Dialog Pflicht |
| lernziel_ids | TEXT (JSON-Array) | Lernziele der **eigenen Kopie**. Verwaiste IDs aus Altdaten (Lernziel früher gelöscht) bleiben stehen und werden überall ignoriert |
| erstellt_von_id | TEXT → dim_lehrpersonen | |
| status | TEXT NOT NULL | `'laufend'` \| `'abgeschlossen'`. Statistik und Elterngespräch zählen nur abgeschlossene |
| typ | TEXT NOT NULL | Prüfungstyp, Default `'pruefung_schriftlich'` |
| nur_rilz | INTEGER (0/1) | RILZ-Lernkontrolle (nur RILZ-Kinder, A-Lernziele zählen) |
| schueler_ids | TEXT (JSON-Array) | Teilnehmende. Berichte gibt es nur für sie |
| created_at | TEXT | |

### `fact_pruefung_ergebnisse`
| Spalte | Typ | Bemerkung |
|--------|-----|-----------|
| id | TEXT PK | |
| pruefung_id | TEXT → fact_pruefungen (CASCADE) | |
| schueler_id | TEXT → dim_schueler (CASCADE) | |
| kommentar | TEXT | = Grid-Kommentar = Elternbericht-Kommentar |
| status | TEXT | Altlast (Gesamt-Status früherer Versionen): wird mitgespeichert, aber nicht mehr auf Lernziele verteilt |
| anzahl_versuche, zweiter_versuch_ausstehend, abgeschlossen | INTEGER | |
| versuch_snapshots | TEXT (JSON) | `VersuchSnapshot[]` |
| created_at | TEXT | |

Constraint: `UNIQUE (pruefung_id, schueler_id)`.

### `dim_bericht_icons`
Konfigurierbare Status-Icons für die Spaltenköpfe im Bericht (PDF, Vorschau,
Word-Vorlage). Höchstens drei Zeilen, eine je Status; fehlt eine, gilt
`DEFAULT_BERICHT_ICONS` aus `src/types/domain.ts`.

| Spalte | Typ | Bemerkung |
|--------|-----|-----------|
| status | TEXT PK | `'not_reached'` \| `'partially_reached'` \| `'reached'` |
| kind | TEXT NOT NULL | `'symbol'` \| `'image'` |
| value | TEXT NOT NULL | `symbol`: Material-Symbols-Name; `image`: PNG-Data-URL (128×128, max. 256 KB) |
| updated_at | TEXT | |

---

## Löschen – was hängt woran

| Aktion | Datenbank | App-State (DataContext) |
|---|---|---|
| Schüler*in | Zeile weg → Status, Kommentare, Ergebnisse per CASCADE | Schüler*in, Kommentare, Ergebnisse |
| Prüfung | Prüfung (→ Ergebnisse), ihre Kopie-Lernkontrollen samt Lernzielen (→ Status), ihre Versuche im JSON der Schüler*innen | dasselbe |
| Klasse | zuerst alle Prüfungen samt Kopien, dann Vorgänger-Verweise auf NULL, Schüler*innen, Klasse | dasselbe |
| Lernkontrolle / Lernziel | Lernziele (→ Status, Kommentare), RILZ-Verweise entkoppelt, Versuche im JSON | dasselbe |
| Fach | **gesperrt**, solange Prüfungen von Klassen das Fach nutzen (`pruefungenMitFach`); sonst Vorlagen samt Lernzielen und das Fach aus `rilz_fach_ids` | dasselbe |

Mehrschritt-Löschungen laufen ohne Transaktion (der Pool von tauri-plugin-sql
erlaubt keine verlässliche). Die Reihenfolge ist so gewählt, dass der Schritt,
der am Fremdschlüssel scheitern könnte, zuerst kommt. Scheitert ein Write,
lädt die App den gespeicherten Stand neu (`notifyDbError` → `reloadData`).

## Fachregel RILZ

RILZ gilt pro Fach (`dim_schueler.rilz_fach_ids`). RILZ-Kinder haben in diesem
Fach eigene RILZ-Lernkontrollen (`nur_rilz = 1`) und laufen parallel zur Klasse.

- **Klassenwerte** (Klassen-Dashboard, Klassen-Listen, Klassenschnitt im
  Elterngespräch): ohne RILZ-Prüfungen und ohne Felder von Kindern in ihrem
  RILZ-Fach (`zaehltFuerKlasse`, `collectStatCells({ klassenwerte: true })`).
  In anderen Fächern zählen RILZ-Kinder normal.
- **Einzelansicht** (Kind im Statistik-Filter gewählt): alles des Kindes,
  auch RILZ-Prüfungen – ohne Klassenvergleich, sobald sein RILZ-Fach oder
  eine RILZ-Prüfung dabei ist (`ohneKlassenvergleich`). Ebenso das
  Elterngespräch im RILZ-Fach.
- In regulären Prüfungen zählen A-Lernziele des RILZ-Fachs für das Kind nicht
  (`isLZSkipped`), ausser in einer RILZ-Prüfung.

---

## Migrationen und Upgrade

Beim Öffnen (`openDb` in `src/lib/db.ts`) laufen in dieser Reihenfolge:

1. **Tabellen-Umbau** (`src-tauri/src/db_migrate.rs`, Command `migrate_db`),
   bevor der Pool geöffnet wird. Eigene Verbindung, Backup per `VACUUM INTO`
   (`<name>.vor-status-umstellung-<datum>-<zeit>.db`, geprüft),
   `integrity_check`, `BEGIN IMMEDIATE`, Zeilenzahl-Kontrolle, bei jedem Fehler
   ROLLBACK – die Datei bleibt dann unverändert. Ein Fehlschlag ist nicht
   fatal (der Status «nicht bearbeitet» wird ausgeblendet, beim nächsten Start
   erneut versucht). Tests: `cargo test --lib db_migrate`.
2. **Schema** (`SCHEMA_STATEMENTS`, alles `IF NOT EXISTS`) und
   **Spalten-Migrationen** (`MIGRATION_STATEMENTS`): SQLite kennt kein
   `ADD/DROP COLUMN IF (NOT) EXISTS`, darum dürfen sie einzeln fehlschlagen; auf
   einer aktuellen Datenbank schlagen alle fehl und werden übersprungen.
3. **Vorlagen-Umstellung** (`src/actions/vorlagen-umstellung.ts`, Plan in
   `planVorlagenUmstellung`, `src/lib/vorlagen.ts`), nach dem Laden der Daten:
   Prüfungen, die noch auf Vorlagen-Lernziele zeigen (Daten bis 0.2.9), bekommen
   je Vorlage eine eigene Kopie; ihre Versuche und Status wandern mit.
   - Vorher Backup neben der DB (`<name>.vor-umstellung-<datum>-<zeit>.db`).
   - Reihenfolge der Writes: Kopie-Lernkontrollen → Kopie-Lernziele →
     Schüler*innen (Versuche) → Status → Prüfungen. Deterministische IDs; ein
     Abbruch an jeder Stelle endet nach dem nächsten Start im selben Ergebnis.
   - Test und Nachprüfung aus derselben Vorlage teilten sich in 0.2.9 die
     Versuche: Jede dieser Prüfungen bekommt alle bisherigen Versuche
     (`assignLegacyVersuche`) und zeigt nach dem Update genau dasselbe wie
     vorher. Danach sind sie getrennt.
   - Selbsttest: `npx tsx scripts/check-umstellung.ts` (inkl. jedes
     Abbruchpunkts). Gegen echte Datenbanken: `node e2e/upgrade-check.mjs
     --source=<kopie>` bzw. `--fixture`.

**Import und „Bestehende Datenbank laden“** prüfen die Datei vorher
(`validate_db_file` in `src-tauri/src/db_settings.rs`: lesbar, `integrity_check`,
Pflichttabellen). Der Import sichert die aktuelle Datenbank als
`<name>.vor-import-<datum>-<zeit>.db` und ersetzt sie erst danach (Temp-Datei +
Umbenennen). Datenbanken bis v0.2.5 (`dim_themen`, `dim_lernziele.thema_id`)
werden mit Hinweis abgewiesen – sie lassen sich seit 0.2.6 nicht mehr öffnen.

**Abwärtskompatibilität:** Seit 0.2.9 gibt es keine neue Spalte und keine neue
Tabelle. Eine umgestellte Datenbank lässt sich mit 0.2.9 öffnen (dort
erscheinen die Kopien zusätzlich in der Bibliothek); Notfallweg ist trotzdem
die automatische Sicherung.

### Bisherige Migrationen

- **Status «nicht bearbeitet».** CHECK von `fact_lernziel_status.status` um
  `'not_attempted'` erweitert (Tabellen-Umbau, s. o.). `fact_pruefung_ergebnisse.status`
  und `dim_bericht_icons.status` behalten ihren CHECK – der Wert wird dort nie
  geschrieben. In `lernziel_versuche` und `versuch_snapshots` steht er ohne Umbau.
- **Eigene Vorlagen-Kopie je Prüfung** (Daten-Umstellung, s. o.).
- **Punkte / Noten / Anhänge entfernt.** Gestrichen: `fact_pruefungen.max_punkte`,
  `punkte_enabled`, `note_enabled`, `anhang_enabled`,
  `fact_pruefung_ergebnisse.punkte`, `note`, `anhang_urls` sowie
  `dim_klassen.settings`.
- **Teilnehmende explizit.** `fact_pruefungen.rilz_schueler_ids` → `schueler_ids`.
  Backfill: bei `nur_rilz = 1` die bisherigen RILZ-Schüler*innen, sonst alle
  Kinder der Klasse ohne RILZ in diesem Fach. Die Backfill-UPDATEs referenzieren
  `rilz_schueler_ids` und können nach dessen DROP nicht erneut feuern.
- **0.2.6:** `dim_themen` → `dim_lernkontrollen` (u. a. `thema_id` →
  `lernkontrolle_id`) ohne Daten-Migration; entfernte Tabellen
  `bridge_klasse_themen`, `fact_rilz_lernziele`, `dim_tag_kategorien`
  (wird per `DROP TABLE IF EXISTS` aufgeräumt).
