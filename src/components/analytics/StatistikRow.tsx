"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { ProgressBar } from "@/components/shared/ProgressBar";
import { StatPct } from "@/components/analytics/StatPct";
import type { StatCounts } from "@/lib/statistik";
import { statusSegmente, statusZaehler } from "@/components/analytics/shared";

const INDENT = ["", "pl-6", "pl-12"] as const;

/**
 * Eine Zeile der Klassen-Statistik: Label, Status-Balken
 * (erreicht / teilweise / nicht erreicht / offen) und Erreichung in %.
 * `depth` rückt Unterebenen (Prüfung, Lernziel, Schüler*in) ein.
 */
export const StatistikRow = ({
  label,
  counts,
  depth = 0,
  showLegend = false,
}: {
  label: ReactNode;
  counts: StatCounts;
  depth?: 0 | 1 | 2;
  showLegend?: boolean;
}) => (
  <div
    className={cn(
      "flex items-center gap-4 py-2",
      INDENT[depth],
      depth === 0 && "pt-4",
    )}
  >
    <div className="min-w-0 flex-1">
      <div
        className={cn(
          "flex items-center gap-2 truncate",
          depth === 0 ? "text-sm font-semibold" : "text-sm text-foreground",
        )}
      >
        {label}
      </div>
      {showLegend && (
        <p className="text-xs text-muted-foreground mt-0.5">
          {statusZaehler(counts)}
        </p>
      )}
    </div>
    <div className="w-32 sm:w-56 shrink-0">
      <ProgressBar
        size={depth === 0 ? "sm" : "xs"}
        segments={statusSegmente(counts)}
      />
    </div>
    <span className="w-12 shrink-0 text-right">
      <StatPct counts={counts} bold={depth === 0} />
    </span>
    <span
      className="w-14 shrink-0 text-right text-xs tabular-nums text-muted-foreground"
      title="Anteil bearbeiteter anspruchsvoller Lernziele"
    >
      {counts.bearbeitetPct == null ? "–" : `A ✓ ${counts.bearbeitetPct} %`}
    </span>
  </div>
);
