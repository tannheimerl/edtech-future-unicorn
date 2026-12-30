<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.

<!-- END:nextjs-agent-rules -->

# Best practices for agents working in this repo

Lezio is a Tauri desktop app (Next.js frontend, local SQLite via the Tauri SQL
plugin). UI language is German; the domain terms (Klasse, Fach, Thema,
Lernziel, Prüfung/Lernkontrolle, RILZ, bVSA) are used verbatim in code.

## Architecture

- **Data flow:** `DataContext` is a write-through cache — React state is the
  UI's source of truth, every mutation also persists to SQLite. Mutations live
  in `src/hooks/data/*`; read/write queries in `src/actions/`. Data loads
  **asynchronously after mount** (see React rules below).
- **File layout:** a page file in `src/app/**/page.tsx` contains only its page
  component. Subcomponents live in `src/components/<domain>/` (klassen,
  lernziele, berichte, analytics, lernkontrolle, beurteilung, pruefungen).
  `src/components/shared/` holds cross-domain building blocks,
  `src/components/ui/` the primitives. Keep it that way: new helpers go into
  `src/lib/`, new subcomponents get their own file — don't grow page files.
- Domain types live in `src/types/domain.ts`. The DB schema, the meaning of
  every column, the delete cascades, the RILZ rule and the upgrade path are
  documented in `src-tauri/SCHEMA.md` — keep it in sync.
- **Deleting across domains** (Prüfung, Klasse, Schüler*in, Fach, Lernkontrolle,
  Lernziel) goes through the wrappers in `DataContext`, which also clean the
  dependent state (copies, attempts in the student JSON, comments, results).
  Don't call the per-hook delete functions directly.
- **Write errors:** call `notifyDbError(err)` — it shows one toast per burst
  and reloads the stored state (`registerDbResync`). Never swallow errors.
- **Typography scale** (defined in `src/app/globals.css`): `text-xs` (12px) is
  the smallest text allowed anywhere in the app — never go below it (no
  ad-hoc `text-[10px]` etc.). Regular scale: `text-xs` = 12px, `text-sm` =
  14px, `text-base` = 16px. Headings use the dedicated `heading-xs` (16px)
  through `heading-2xl` (40px) tokens instead of ad-hoc `text-Nxl` sizes. The
  exceptions are the react-pdf files (`SchuelerBerichtPDF.tsx`,
  `ElterngespraechPDF.tsx`), whose `fontSize` values are print-layout
  styles, not on-screen text.

## Reuse before you write — these helpers already exist

Check these before re-implementing logic; duplicating them is the most common
mistake in this codebase's history:

| Need                                   | Use                                                                                                                                                                                      |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Today as `YYYY-MM-DD`                  | `todayISO()` from `lib/dates` — **never** `new Date().toISOString().slice(0, 10)`; that is UTC and yields yesterday before ~2:00 local time                                              |
| Format an ISO date                     | `formatDateCH(iso, opts?)` from `lib/dates` (parses timezone-safe, `de-CH`)                                                                                                              |
| Status → 1 / 0.5 / 0                   | `sv()` from `lib/utils`                                                                                                                                                                  |
| Avg % over statuses / counts           | `statusAvgPct(statuses)` / `weightedPct(reached, partial, total)` from `lib/utils`                                                                                                       |
| Color for a progress %                 | `scoreColor` (text), `scoreBarColor` (bg), `scoreChipClasses` (chip) — all use the canonical **75 / 25** thresholds; do not invent new ones                                              |
| "Vorname Nachname"                     | `fullName(s)` from `lib/utils`                                                                                                                                                           |
| RILZ rules                             | `isLZSkipped` (A-LZ in a regular Prüfung don't count for the child) from `lib/student-kpis`; class values via `collectStatCells({ klassenwerte: true })` / `zaehltFuerKlasse`, single-child views without class comparison via `ohneKlassenvergleich` from `lib/statistik` — see SCHEMA.md › Fachregel RILZ |
| Statistik / Elterngespräch numbers     | `collectStatCells` → `countCells` / `klassenSchnitt` / `schuelerKpis` from `lib/statistik`; `buildElterngespraech` from `lib/elterngespraech` (same object for dashboard and PDF). Status in a Prüfung = `pruefungStatus` from `lib/versuche` (last attempt of that Prüfung) |
| Bewertet / Fortschritt of a Prüfung    | `isPruefungStudentBewertet` (`lib/student-kpis`), `pruefungFortschritt`, `bewertungsZellen` (`lib/pruefungen`) |
| PDF/ZIP report download                | `buildSchuelerBerichtProps` (same content for preview and download), `downloadBerichte` (returns the saved path or `null` on cancel; unique file names), `sanitizeFilename` from `lib/berichtUtils` |
| Lezio file import flow                 | `useLezioImport()` hook + `<LezioImportModal imp={…}/>` — never re-implement the parse/Zuordnung/feedback pipeline                                                                       |
| Vorlage vs. Klassen-Kopie             | `isVorlage`, `kopienDerPruefung`, `buildVorlageKopie`, `pruefungenMitFach` from `lib/vorlagen` — a Prüfung never points at Vorlagen-Lernziele; it gets its own copy (marker `autor = 'pruefung:<id>'`). Filter Vorlagen views with `isVorlage`. A Fach used by Prüfungen can't be deleted |
| Status cell / picker                   | `StatusCell`, `HoverStatusPicker`, `STATUS_LABEL` from `components/shared/StatusCell` |
| Modal dropdown option list             | `ModalOptionList` (inside `ModalRow`)                                                                                                                                                    |
| Lernziel add/edit/delete step          | `LernzielEditSection` (Lernkontrolle edit modal); deliberately no drag & drop — order is the creation order (no position column), and the Kategorie of an existing Lernziel can't be changed there |
| Statistik bars / counters              | `statusSegmente`, `bearbeitungSegmente`, `statusZaehler` from `components/analytics/shared.tsx`; dashboard tiles `DashboardKpiTile` |
| Segmented/stacked progress bar         | `ProgressBar` from `components/shared/ProgressBar` (segments API)                                                                                                                        |
| Icon                                   | `Icon` from `components/ui/Icon` (Material Symbols glyph) — `size` is in px and must land on the **16px ladder in 8px steps** (16, 24, 32, …), never an arbitrary value like 10/12/14/20 |

## React rules (the ESLint config enforces these as errors)

- **No `setState` inside effect bodies** and **no components defined during
  render** — derive values at render time instead. Example pattern used here:
  a "choice with default" is stored as `chosenX` state initialized to `null`
  and resolved at render (`const x = chosenX ?? data[0]?.id ?? null`).
- **Data is empty on first render.** Never seed `useState` initializers from
  context data (`useState(pruefungen[0]?.id)` stays stale forever) — derive
  the fallback at render or key the component so it remounts.
- Don't read `ref.current` during render; bind refs to DOM elements via a
  plain local variable (destructure first if the ref arrives inside an object).
- Prefer arrow functions (`const x = () => {}`) everywhere.

## Workflow

- **Files may change under you.** Parallel sessions and editor
  format-on-save are common here. Re-check a file's current content right
  before editing; don't trust reads from earlier in the session. Quote style
  is per-file (some files are prettier-formatted with double quotes +
  semicolons, others use single quotes) — match the file you're in.
- **Verify with:** `npx tsc --noEmit`, `npx eslint <changed files>`, and
  `npm run build` for the final check. Lint has some pre-existing errors
  (setState-in-effect in old modal reset effects, unescaped quotes in German
  text) — don't add new ones, but don't block on the legacy ones either.
- A plain `next dev` browser preview shows the load-error state because data
  comes from the Tauri SQLite plugin; real smoke tests need
  `npm run tauri:dev`.
- **Tests that touch real behaviour:** `npm run test:e2e -- --build` (real
  desktop app against its own test DB, see `e2e/README.md`),
  `npx tsx scripts/check-umstellung.ts` (upgrade logic incl. every crash
  point), `node e2e/upgrade-check.mjs --fixture` / `--source=<copy>`
  (0.2.9 database → current build, must stay all PASS), `cargo test --lib`
  in `src-tauri`.
- **Never point a dev tool at a real database:** `npm run seed` requires
  `--db=<path>` and wipes that file; the e2e scripts swap
  `db-settings.json` and restore it. Real teacher databases (student names)
  never go into the repo — only copies outside it.
