"use client";

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn, scoreChipClasses, scoreColor } from "@/lib/utils";
import { pctFormel, type StatCounts } from "@/lib/statistik";
import { statusZaehler } from "@/components/analytics/shared";

/**
 * Erreichung in % mit Hover/Fokus-Popover, das die Zusammensetzung zeigt
 * (Anzahlen + Rechenweg). `text` für die Balken-Zeilen, `chip` für die
 * Schüler*innen-Tabelle. Ohne Bewertung steht "–".
 */
export const StatPct = ({
  counts,
  variant = "text",
  bold = false,
}: {
  counts: StatCounts;
  variant?: "text" | "chip";
  bold?: boolean;
}) => {
  const hasData = counts.bewertet > 0;
  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        delay={150}
        className={cn(
          "tabular-nums cursor-help rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          variant === "chip"
            ? cn(
                "inline-flex min-w-12 justify-center px-1.5 py-0.5 text-xs font-medium",
                hasData ? scoreChipClasses(counts.pct) : "text-muted-foreground",
              )
            : cn(
                "text-sm",
                bold && "font-semibold",
                hasData ? scoreColor(counts.pct) : "text-muted-foreground",
              ),
        )}
      >
        {hasData ? `${counts.pct} %` : "–"}
      </PopoverTrigger>
      <PopoverContent side="top" className="w-auto gap-1 px-3 py-2 text-xs">
        <p className="text-muted-foreground">{statusZaehler(counts)}</p>
        <p className="font-medium tabular-nums">{pctFormel(counts)}</p>
        {counts.aFelder > 0 && (
          <p className="tabular-nums text-status-skipped-fg">
            A-Lernziele bearbeitet: {counts.aBearbeitet} von {counts.aFelder} (
            {counts.bearbeitetPct} %)
          </p>
        )}
        {counts.offen > 0 && (
          <p className="text-muted-foreground">
            Beurteilung ausstehend zählt nicht mit (bis zum Nachtragen).
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
};
