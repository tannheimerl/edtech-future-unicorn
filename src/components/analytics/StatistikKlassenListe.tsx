"use client";

import { StatistikRow } from "@/components/analytics/StatistikRow";
import { formatDateCH } from "@/lib/dates";
import { categoryChipClasses, cn } from "@/lib/utils";
import {
  countCells,
  groupCells,
  type StatCell,
  type StatistikEbene,
} from "@/lib/statistik";
import type { Fach, Lernziel, Pruefung } from "@/types/domain";

/**
 * Personen = Klasse: aggregierte Balken-Zeilen, je nach Ebene
 * Fach · Fach → Prüfung · Fach → Prüfung → Lernziel.
 */
export const StatistikKlassenListe = ({
  cells,
  ebene,
  faecher,
  pruefungen,
  lernziele,
  fachDot,
}: {
  cells: StatCell[];
  ebene: StatistikEbene;
  faecher: Fach[];
  pruefungen: Pruefung[];
  lernziele: Lernziel[];
  fachDot: (fachId: string) => string;
}) => {
  const fachOrder = faecher.map((f) => f.id);
  const fachGroups = [...groupCells(cells, "fachId")].sort(
    ([a], [b]) => fachOrder.indexOf(a) - fachOrder.indexOf(b),
  );

  return (
    <div className="divide-y divide-border/60 rounded-2xl border border-border bg-card px-4 pb-2">
      {fachGroups.map(([fId, fachCells]) => (
        <div key={fId} className="pb-2">
          <StatistikRow
            showLegend
            counts={countCells(fachCells)}
            label={
              <>
                <span className={cn("size-2.5 shrink-0 rounded-full", fachDot(fId))} />
                <span className="truncate">
                  {faecher.find((f) => f.id === fId)?.name ?? "Unbekanntes Fach"}
                </span>
              </>
            }
          />

          {ebene !== "fach" &&
            [...groupCells(fachCells, "pruefungId")].map(([pId, pCells]) => {
              const p = pruefungen.find((x) => x.id === pId);
              return (
                <div key={pId}>
                  <StatistikRow
                    depth={1}
                    counts={countCells(pCells)}
                    label={
                      <span className="truncate">
                        {p?.name ?? "Prüfung"}
                        {p && (
                          <span className="text-muted-foreground">
                            {" "}· {formatDateCH(p.datum)}
                          </span>
                        )}
                      </span>
                    }
                  />
                  {ebene === "lernziel" &&
                    [...groupCells(pCells, "lernzielId")].map(([lzId, lzCells]) => {
                      const lz = lernziele.find((l) => l.id === lzId);
                      return (
                        <StatistikRow
                          key={lzId}
                          depth={2}
                          counts={countCells(lzCells)}
                          label={
                            <>
                              {lz && (
                                <span
                                  className={cn(
                                    "shrink-0 rounded-sm px-1.5 text-xs font-medium",
                                    categoryChipClasses(lz.kategorie),
                                  )}
                                >
                                  {lz.kategorie === "anspruchsvoll" ? "A" : "G"}
                                </span>
                              )}
                              <span className="truncate">{lz?.label ?? "Lernziel"}</span>
                            </>
                          }
                        />
                      );
                    })}
                </div>
              );
            })}
        </div>
      ))}
    </div>
  );
};
