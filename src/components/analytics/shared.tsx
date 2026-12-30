/*
  Gemeinsame Bausteine der Statistik: Segmente und Zählertext der
  Status-Balken (Dashboard, Klassen-Liste, Schüler-Tabelle).
*/

import type { ProgressSegment } from "@/components/shared/ProgressBar";
import type { StatCounts } from "@/lib/statistik";

// ── Statistik-Balken ───────────────────────────────────────────────────────

/** Segmente eines Statistik-Balkens: erreicht · teilweise · nicht erreicht · nicht bearbeitet · ausstehend. */
export const statusSegmente = (c: StatCounts): ProgressSegment[] => [
  { value: c.reached, className: "bg-status-reached" },
  { value: c.partial, className: "bg-status-partial" },
  { value: c.notReached, className: "bg-status-not-reached" },
  { value: c.nichtBearbeitet, className: "bg-status-skipped" },
  { value: c.offen, className: "bg-status-none-soft" },
];

/** Balken der Bearbeitungsquote: bearbeitet gegen nicht bearbeitet (nur A-Felder). */
export const bearbeitungSegmente = (c: StatCounts): ProgressSegment[] => [
  { value: c.aBearbeitet, className: "bg-primary/60" },
  { value: c.aFelder - c.aBearbeitet, className: "bg-status-skipped" },
];

/** Zählertext passend zu `statusSegmente`, z. B. "4 erreicht · 0 teilweise · 1 nicht erreicht · 1 nicht bearbeitet". */
export const statusZaehler = (c: StatCounts, nichtErreichtLabel = "nicht erreicht"): string =>
  `${c.reached} erreicht · ${c.partial} teilweise · ${c.notReached} ${nichtErreichtLabel}` +
  (c.nichtBearbeitet > 0 ? ` · ${c.nichtBearbeitet} nicht bearbeitet` : "") +
  (c.offen > 0 ? ` · ${c.offen} ausstehend` : "");
