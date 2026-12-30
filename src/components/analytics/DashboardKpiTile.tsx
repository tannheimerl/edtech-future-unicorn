"use client";

import type { ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { cn, scoreColor } from "@/lib/utils";
import type { DashboardKpi } from "@/lib/statistik";

/** Unterschiede unter dieser Schwelle gelten als "im Schnitt". */
const NEUTRAL_DIFF = 3;

const fmt = (v: number, einheit: DashboardKpi["einheit"]) =>
  einheit === "%" ? `${v} %` : String(v);

/** Rahmen einer Dashboard-Kachel (wie `KpiTile` in analytics/shared). */
const KACHEL = "border border-border rounded-md px-4 py-3 bg-card";

/**
 * Inhalt einer KPI: Label, Wert und — mit `kpi.schnitt` — der Klassenschnitt
 * als Benchmark samt Abweichung (▲ besser / ▼ schlechter).
 */
export const DashboardKpiWert = ({
  kpi,
  sub,
  label,
}: {
  kpi: DashboardKpi;
  /** Eigene Zusatzzeile; ersetzt die Benchmark-Zeile. */
  sub?: ReactNode;
  /** Ersetzt `kpi.label`, z. B. kurz innerhalb einer Doppelkachel. */
  label?: string;
}) => {
  const { wert, schnitt, einheit, hoeherBesser } = kpi;
  const diff = wert != null && schnitt != null ? wert - schnitt : null;
  const besser =
    diff == null || Math.abs(diff) < NEUTRAL_DIFF
      ? null
      : hoeherBesser === diff > 0;

  const zeile =
    sub ??
    (schnitt === undefined ? undefined : (
      <span className="flex items-center gap-2">
        <span>Klasse Ø {schnitt == null ? "–" : fmt(schnitt, einheit)}</span>
        {diff != null && (
          <span
            className={cn(
              "inline-flex items-center rounded-sm pr-1 font-medium tabular-nums",
              besser === true && "bg-status-reached-soft text-status-reached-fg",
              besser === false &&
                "bg-status-not-reached-soft text-status-not-reached-fg",
              besser === null && "bg-muted px-1 text-muted-foreground",
            )}
          >
            {besser === null ? (
              "≈"
            ) : (
              <>
                <Icon
                  name={diff > 0 ? "arrow_drop_up" : "arrow_drop_down"}
                  size={16}
                />
                {diff > 0 ? "+" : "−"}
                {fmt(Math.abs(diff), einheit)}
              </>
            )}
          </span>
        )}
      </span>
    ));

  return (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground mb-2">{label ?? kpi.label}</p>
      <p
        className={cn(
          "text-2xl font-bold leading-none",
          wert == null
            ? "text-muted-foreground"
            : einheit === "%" && kpi.skala !== "neutral"
              ? scoreColor(wert)
              : "text-foreground",
        )}
      >
        {wert == null ? "–" : fmt(wert, einheit)}
      </p>
      {zeile && <div className="mt-2 text-xs text-muted-foreground">{zeile}</div>}
    </div>
  );
};

/**
 * Fette Titelzeile einer Kachel, optional mit ⓘ-Erklärung als Tooltip (damit
 * die Kachelreihe nicht höher wird). Einzel- und Doppelkachel teilen sie.
 */
const KachelTitel = ({ titel, hinweis }: { titel: string; hinweis?: string }) => (
  <p className="mb-2 flex h-4 items-center gap-1 text-xs font-semibold text-foreground">
    {titel}
    {hinweis && (
      <span title={hinweis} aria-label={hinweis} className="cursor-help text-muted-foreground">
        <Icon name="info" size={16} />
      </span>
    )}
  </p>
);

/** KPI-Kachel des Statistik-Dashboards. Mit `titel` im Aufbau wie `DashboardKpiDoppel`. */
export const DashboardKpiTile = ({
  kpi,
  sub,
  titel,
  label,
}: {
  kpi: DashboardKpi;
  /** Eigene Zusatzzeile; ersetzt die Benchmark-Zeile. */
  sub?: ReactNode;
  /** Fette Überschrift über dem Label. */
  titel?: string;
  /** Ersetzt `kpi.label`. */
  label?: string;
}) => (
  <div className={KACHEL}>
    {titel && <KachelTitel titel={titel} />}
    <DashboardKpiWert kpi={kpi} sub={sub} label={label} />
  </div>
);

/**
 * Breite Kachel für zwei zusammengehörige KPIs (z. B. Erreichung und
 * Bearbeitung der anspruchsvollen Lernziele): gemeinsamer Titel, zwei Spalten.
 * Belegt im KPI-Raster zwei Spalten.
 */
export const DashboardKpiDoppel = ({
  titel,
  hinweis,
  links,
  rechts,
}: {
  titel: string;
  /** Erklärung, als Tooltip am Titel. */
  hinweis?: string;
  links: ReactNode;
  rechts: ReactNode;
}) => (
  <div className={cn(KACHEL, "sm:col-span-2")}>
    <KachelTitel titel={titel} hinweis={hinweis} />
    <div className="grid grid-cols-2 gap-4">
      {links}
      <div className="min-w-0 border-l border-border pl-4">{rechts}</div>
    </div>
  </div>
);
