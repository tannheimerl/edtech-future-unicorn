"use client";

/*
  Gemeinsame Bausteine von ClassAnalytics und StudentAnalytics:
  Filter-Typen, KPI-Kacheln, Sektions-Label und der aggregierte
  Lernziel-Statusbalken.
*/

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { SegmentedControl } from "@/components/shared/SegmentedControl";
import { ProgressBar, type ProgressSegment } from "@/components/shared/ProgressBar";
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

// ── Filter types ───────────────────────────────────────────────────────────

export type KatFilter = "all" | "grundlegend" | "anspruchsvoll";
export type StatView = "gesamt" | "fach" | "thema" | "pruefungen";

export const KAT_LABELS: Record<KatFilter, string> = {
  all: "G + A",
  grundlegend: "Grundlegend",
  anspruchsvoll: "Anspruchsvoll",
};

export const VIEW_OPTIONS: { key: StatView; label: string }[] = [
  { key: "gesamt", label: "Gesamt" },
  { key: "fach", label: "Fach" },
  { key: "thema", label: "Lernkontrolle" },
  { key: "pruefungen", label: "Lernkontrollen" },
];

// ── Filter bar ─────────────────────────────────────────────────────────────

export const FilterBar = ({
  katFilter,
  onKatChange,
}: {
  katFilter: KatFilter;
  onKatChange: (k: KatFilter) => void;
}) => {
  return (
    <SegmentedControl<KatFilter>
      label="Lernziel-Kategorie"
      value={katFilter}
      onChange={onKatChange}
      options={[
        { key: "all", label: KAT_LABELS.all },
        {
          key: "grundlegend",
          label: KAT_LABELS.grundlegend,
          activeClass:
            "bg-category-grundlegend text-white hover:bg-category-grundlegend/90",
        },
        {
          key: "anspruchsvoll",
          label: KAT_LABELS.anspruchsvoll,
          activeClass:
            "bg-category-anspruchsvoll text-white hover:bg-category-anspruchsvoll/90",
        },
      ]}
    />
  );
};

// ── Section label ──────────────────────────────────────────────────────────

export const SectionLabel = ({ label }: { label: string }) => {
  return (
    <div className="pb-1 border-b border-border/40">
      <span className="text-xs font-semibold tracking-widest text-muted-foreground/70">
        {label}
      </span>
    </div>
  );
};

// ── KPI tile ───────────────────────────────────────────────────────────────

export const KpiTile = ({
  label,
  value,
  sub,
  valueClass,
  surface = "card",
}: {
  label: string;
  value: string | number;
  /** Zusatzzeile unter dem Wert, z. B. der Klassenschnitt als Benchmark. */
  sub?: ReactNode;
  valueClass?: string;
  /** "card" (default, white card) or "flat" (matches the page background). */
  surface?: "card" | "flat";
}) => {
  return (
    <div
      className={cn(
        "border border-border rounded-md px-4 py-3",
        surface === "flat" ? "bg-background" : "bg-card",
      )}
    >
      <p className="text-xs text-muted-foreground mb-2">{label}</p>
      <p
        className={cn(
          "text-2xl font-bold leading-none",
          valueClass ?? "text-foreground",
        )}
      >
        {value}
      </p>
      {sub && <div className="mt-2 text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
};

// ── LZ aggregate status bar ────────────────────────────────────────────────

export const LZStatusBar = ({
  reached,
  partial,
  notReached,
}: {
  reached: number;
  partial: number;
  notReached: number;
}) => (
  <ProgressBar
    size="sm"
    rounded={false}
    segments={[
      { value: reached, className: "bg-status-reached" },
      { value: partial, className: "bg-status-partial" },
      { value: notReached, className: "bg-status-none-soft" },
    ]}
    legend={[
      { label: `${reached} erreicht`, className: "bg-status-reached" },
      { label: `${partial} teilweise`, className: "bg-status-partial" },
      {
        label: `${notReached} nicht erreicht`,
        className: "bg-status-none-soft",
      },
    ]}
    emptyFallback={null}
  />
);
