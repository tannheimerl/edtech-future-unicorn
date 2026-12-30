"use client";

import { categoryChipClasses, cn, scoreColor } from "@/lib/utils";
import type { ElterngespraechLernziel } from "@/lib/elterngespraech";

/** Liste der Lernziele mit Kind-% und Klassenschnitt (Stärken bzw. Lücken). */
export const StaerkenLueckenListe = ({
  rows,
  leer,
}: {
  rows: ElterngespraechLernziel[];
  leer: string;
}) => {
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">{leer}</p>;
  }
  return (
    <ul className="divide-y divide-border/60">
      {rows.map((r) => (
        <li key={r.key} className="flex items-start gap-3 py-2">
          <span
            className={cn(
              "shrink-0 rounded-sm px-1.5 text-xs font-medium",
              categoryChipClasses(r.kategorie),
            )}
          >
            {r.kategorie === "anspruchsvoll" ? "A" : "G"}
          </span>
          <span className="min-w-0 flex-1">
            <span className="line-clamp-2 text-sm" title={r.label}>
              {r.label}
            </span>
            {r.kontext && (
              <span className="block truncate text-xs text-muted-foreground">
                {r.kontext}
              </span>
            )}
          </span>
          <span
            className={cn(
              "w-12 shrink-0 text-right text-sm font-semibold tabular-nums",
              scoreColor(r.kind),
            )}
          >
            {r.kind} %
          </span>
          {r.schnitt !== null && (
            <span className="w-16 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
              Ø {r.schnitt} %
            </span>
          )}
        </li>
      ))}
    </ul>
  );
};
