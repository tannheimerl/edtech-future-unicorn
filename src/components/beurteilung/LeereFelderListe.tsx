"use client";

import { Icon } from "@/components/ui/Icon";
import { IconButton } from "@/components/ui/icon-button";
import { categoryChipClasses, cn, fullName } from "@/lib/utils";
import type { BewertungsZellen } from "@/lib/pruefungen";
import type { Lernziel, Schueler } from "@/types/domain";

/**
 * Noch nicht beurteilte Felder einer Lernkontrolle, pro Schüler*in — im
 * Abschliessen-Dialog, damit die Lehrperson sie vor (oder nach) dem
 * Abschluss nachtragen kann. Der Pfeil springt zur Zeile im Raster.
 */
export const LeereFelderListe = ({
  leereFelder,
  students,
  lernziele,
  onSpringen,
}: {
  leereFelder: BewertungsZellen["leereFelder"];
  students: Schueler[];
  lernziele: Lernziel[];
  onSpringen: (schuelerId: string) => void;
}) => {
  // Reihenfolge wie im Raster (BeurteilungGrid sortiert nach Vorname).
  const kinder = students
    .filter((s) => leereFelder.some((f) => f.schuelerId === s.id))
    .sort((a, b) => a.vorname.localeCompare(b.vorname, "de"));

  return (
    <ul className="max-h-56 divide-y divide-border overflow-y-auto rounded-xl border border-border">
      {kinder.map((s) => (
        <li key={s.id} className="flex items-center gap-2 px-3 py-1.5">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">{fullName(s)}</p>
            <div className="mt-0.5 flex flex-wrap gap-1">
              {leereFelder
                .filter((f) => f.schuelerId === s.id)
                .map((f) => {
                  const label =
                    lernziele.find((l) => l.id === f.lernzielId)?.label ?? "Lernziel";
                  return (
                    <span
                      key={f.lernzielId}
                      title={label}
                      className="inline-flex max-w-56 items-center gap-1 rounded-sm bg-muted px-1 text-xs text-muted-foreground"
                    >
                      <span
                        className={cn(
                          "shrink-0 rounded-sm px-0.5 font-medium",
                          categoryChipClasses(f.kategorie),
                        )}
                      >
                        {f.kategorie === "anspruchsvoll" ? "A" : "G"}
                      </span>
                      <span className="truncate">{label}</span>
                    </span>
                  );
                })}
            </div>
          </div>
          <IconButton
            onClick={() => onSpringen(s.id)}
            title="Im Raster zeigen"
            aria-label={`${fullName(s)} im Raster zeigen`}
          >
            <Icon name="arrow_forward" size={16} />
          </IconButton>
        </li>
      ))}
    </ul>
  );
};
