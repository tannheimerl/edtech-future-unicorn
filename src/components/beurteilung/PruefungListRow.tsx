"use client";

import { Icon } from "@/components/ui/Icon";
import { IconButton } from "@/components/ui/icon-button";
import { Highlight } from "@/components/shared/Highlight";
import { ProgressBar } from "@/components/shared/ProgressBar";
import { cn } from "@/lib/utils";
import { daysUntil, formatDateCH, formatRelativeDays } from "@/lib/dates";
import { pruefungTypLabel, type PruefungFortschritt } from "@/lib/pruefungen";
import type { Fach, Pruefung } from "@/types/domain";

type Props = {
  pruefung: Pruefung;
  fach: Fach | undefined;
  fachDot: string;
  fortschritt: PruefungFortschritt;
  /** Leere Felder (Beurteilung ausstehend) — bei abgeschlossenen Lernkontrollen angezeigt. */
  ausstehend: number;
  today: string;
  search: string;
  /** Fach-Spalte zeigen (aus, wenn bereits nach Fach gruppiert). */
  showFach: boolean;
  /** Status-Chip zeigen (an, wenn nicht nach Status gruppiert). */
  showStatus: boolean;
  onOpen: () => void;
  onEdit: () => void;
  onToggleComplete: () => void;
  onDelete: () => void;
  /** Sprung in die vorgefilterte Statistik — nur bei abgeschlossenen gesetzt. */
  onStatistik?: () => void;
};

export const PruefungListRow = ({
  pruefung: p,
  fach,
  fachDot,
  fortschritt,
  ausstehend,
  today,
  search,
  showFach,
  showStatus,
  onOpen,
  onEdit,
  onToggleComplete,
  onDelete,
  onStatistik,
}: Props) => {
  const abgeschlossen = p.status === "abgeschlossen";
  const days = daysUntil(p.datum, today);
  const fertig = fortschritt.total > 0 && fortschritt.pct === 100;
  const ueberfaellig = !abgeschlossen && days < 0 && !fertig;

  return (
    <div className="group relative flex items-center gap-3 px-3 py-2.5 select-none hover:bg-accent/20 transition-colors">
      {/* `before:inset-0` stretches the hit area over the whole row, so the
          entire row opens the Lernkontrolle (actions sit above it). */}
      <button
        type="button"
        onClick={onOpen}
        className="flex items-center gap-3 flex-1 min-w-0 text-left before:absolute before:inset-0 before:content-['']"
      >
        {showFach && (
          <span className="hidden md:flex w-32 shrink-0 items-center gap-2 text-sm text-muted-foreground min-w-0">
            <span className={cn("size-2 rounded-full shrink-0", fachDot)} />
            <span className="truncate">{fach?.name ?? "–"}</span>
          </span>
        )}

        <span className="flex-1 min-w-0">
          <span className="flex items-center gap-2 min-w-0">
            {showFach && (
              <span
                className={cn("md:hidden size-2 rounded-full shrink-0", fachDot)}
              />
            )}
            <span className="min-w-0 break-words text-sm font-medium text-foreground">
              <Highlight text={p.name} query={search} />
            </span>
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {pruefungTypLabel(p.typ)}
            {p.nurRilz && " · nur RILZ"}
          </span>
        </span>

        <span className="w-36 shrink-0 text-sm">
          <span className="block text-foreground">{formatDateCH(p.datum)}</span>
          <span
            className={cn(
              "flex items-center gap-1 text-xs",
              ueberfaellig
                ? "text-status-not-reached font-medium"
                : "text-muted-foreground",
            )}
          >
            {ueberfaellig && <Icon name="warning" size={16} />}
            {abgeschlossen ? "fällig " : ""}
            {formatRelativeDays(days)}
          </span>
        </span>

        <span className="hidden sm:block w-36 shrink-0 space-y-1">
          <span
            className={cn(
              "block text-xs",
              fertig ? "text-status-reached font-medium" : "text-muted-foreground",
            )}
          >
            {fortschritt.bewertet}/{fortschritt.total} bewertet
          </span>
          {abgeschlossen && ausstehend > 0 && (
            <span className="block text-xs font-medium text-status-partial-fg">
              {ausstehend === 1
                ? "1 Beurteilung ausstehend"
                : `${ausstehend} Beurteilungen ausstehend`}
            </span>
          )}
          <ProgressBar
            segments={[
              {
                value: fortschritt.pct,
                className: fertig ? "bg-status-reached" : "bg-primary",
              },
            ]}
            total={100}
            size="xs"
          />
        </span>

        {showStatus && (
          <span className="hidden md:flex w-28 shrink-0 justify-end">
            <span
              className={cn(
                "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
                abgeschlossen
                  ? "bg-secondary text-muted-foreground"
                  : "bg-status-reached-soft text-status-reached-fg",
              )}
            >
              {abgeschlossen ? "Abgeschlossen" : "Laufend"}
            </span>
          </span>
        )}
      </button>

      {/* Actions — immer sichtbar. Ohne Statistik-Knopf hält ein Platzhalter
          die Breite, damit die Status-Chips aller Zeilen bündig stehen. */}
      <div className="relative flex items-center gap-0.5 shrink-0">
        {onStatistik ? (
          <IconButton
            onClick={onStatistik}
            title="Statistik anzeigen"
            aria-label="Statistik anzeigen"
          >
            <Icon name="insights" size={16} />
          </IconButton>
        ) : (
          <span aria-hidden className="size-6 shrink-0" />
        )}
        <IconButton
          onClick={onToggleComplete}
          title={abgeschlossen ? "Abschluss aufheben" : "Abschliessen"}
          aria-label={
            abgeschlossen
              ? "Abschluss der Lernkontrolle aufheben"
              : "Lernkontrolle abschliessen"
          }
        >
          <Icon name={abgeschlossen ? "undo" : "check"} size={16} />
        </IconButton>
        <IconButton
          onClick={onEdit}
          title="Bearbeiten"
          aria-label="Lernkontrolle bearbeiten"
        >
          <Icon name="edit" size={16} />
        </IconButton>
        <IconButton
          onClick={onDelete}
          title="Löschen"
          aria-label="Lernkontrolle löschen"
        >
          <Icon name="delete" size={16} />
        </IconButton>
      </div>
    </div>
  );
};
