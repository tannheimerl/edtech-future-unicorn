"use client";

import type { ReactNode } from "react";
import { ProgressBar } from "@/components/shared/ProgressBar";
import { StatPct } from "@/components/analytics/StatPct";
import { cn, scoreColor } from "@/lib/utils";
import type { StatCounts } from "@/lib/statistik";
import { bearbeitungSegmente, statusSegmente } from "@/components/analytics/shared";

/**
 * Kompakte Listenzeile im Statistik-Dashboard: Label + Unterzeile, schmaler
 * Status-Balken und Erreichung in % (gleiche Zahl wie in den Details).
 * Mit `onClick` ist die ganze Zeile ein Button — dann ohne Hover-Popover,
 * weil `StatPct` selbst ein Button ist.
 */
export const DashboardListeZeile = ({
  label,
  sub,
  counts,
  onClick,
  modus = "erreichung",
}: {
  label: ReactNode;
  sub?: ReactNode;
  counts: StatCounts;
  onClick?: () => void;
  /** `bearbeitung`: Bearbeitungsquote der A-Lernziele statt Erreichung (neutral gefärbt). */
  modus?: "erreichung" | "bearbeitung";
}) => {
  const bearbeitung = modus === "bearbeitung";
  const inhalt = (
    <>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1 text-sm">{label}</span>
        {sub && (
          <span className="block truncate text-xs text-muted-foreground">
            {sub}
          </span>
        )}
      </span>
      <span className="w-10 shrink-0">
        <ProgressBar
          segments={bearbeitung ? bearbeitungSegmente(counts) : statusSegmente(counts)}
        />
      </span>
      <span className="w-6 shrink-0 text-right">
        {bearbeitung ? (
          <span className="text-sm font-semibold tabular-nums text-foreground">
            {counts.bearbeitetPct == null ? "–" : `${counts.bearbeitetPct} %`}
          </span>
        ) : onClick ? (
          <span
            className={cn(
              "text-sm font-semibold tabular-nums",
              counts.bewertet > 0
                ? scoreColor(counts.pct)
                : "text-muted-foreground",
            )}
          >
            {counts.bewertet > 0 ? `${counts.pct} %` : "–"}
          </span>
        ) : (
          <StatPct counts={counts} bold />
        )}
      </span>
    </>
  );

  const zeile = "flex items-center gap-2 py-1 text-left";
  return (
    <li>
      {onClick ? (
        <button
          type="button"
          onClick={onClick}
          className={cn(
            zeile,
            "-mx-1 w-[calc(100%+16px)] rounded-sm px-1 transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          )}
        >
          {inhalt}
        </button>
      ) : (
        <div className={cn(zeile, "w-full")}>{inhalt}</div>
      )}
    </li>
  );
};
