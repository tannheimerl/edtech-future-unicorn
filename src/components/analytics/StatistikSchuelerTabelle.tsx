"use client";

import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { StatusIcon, STATUS_LABEL } from "@/components/shared/StatusCell";
import { StatPct } from "@/components/analytics/StatPct";
import { formatDateCH } from "@/lib/dates";
import {
  categoryChipClasses,
  cn,
  fullName,
  statusChipClasses,
} from "@/lib/utils";
import {
  bearbeitungsSchnitt,
  columnKeyOf,
  countCells,
  statColumns,
  type StatCell,
  type StatColumn,
  type StatistikEbene,
} from "@/lib/statistik";
import type { Fach, Lernziel, Pruefung, Schueler } from "@/types/domain";

/** Ab so vielen Lernziel-Spalten ohne Prüfungs-Filter erscheint ein Tipp. */
const TIPP_AB_SPALTEN = 12;

/** Aufeinanderfolgende Spalten mit gleichem Schlüssel → eine Kopfzelle mit colSpan. */
const spans = (columns: StatColumn[], keyOf: (c: StatColumn) => string) => {
  const out: { key: string; col: StatColumn; span: number }[] = [];
  for (const col of columns) {
    const key = keyOf(col);
    const last = out[out.length - 1];
    if (last && last.key === key) last.span++;
    else out.push({ key, col, span: 1 });
  }
  return out;
};

const STICKY = "sticky left-0 z-10";
const COL_W = "min-w-24 max-w-32";

/**
 * Personen = Schüler*innen: Matrix mit einer Zeile pro Schüler*in (plus
 * "Ø Klasse") und einer Spalte pro Fach, Prüfung oder Lernziel. Die Tabelle
 * scrollt horizontal in ihrer Card; die Namensspalte bleibt stehen.
 */
export const StatistikSchuelerTabelle = ({
  cells,
  ebene,
  students,
  faecher,
  pruefungen,
  lernziele,
  fachDot,
  showKlasse,
  pruefungGefiltert,
}: {
  cells: StatCell[];
  ebene: StatistikEbene;
  students: Schueler[];
  faecher: Fach[];
  pruefungen: Pruefung[];
  lernziele: Lernziel[];
  fachDot: (fachId: string) => string;
  /** Ø-Klasse-Zeile zeigen (aus, wenn nur eine Schüler*in gefiltert ist). */
  showKlasse: boolean;
  pruefungGefiltert: boolean;
}) => {
  const columns = statColumns(cells, ebene, faecher.map((f) => f.id));

  const byColumn = new Map<string, StatCell[]>();
  const byStudentColumn = new Map<string, StatCell[]>();
  for (const c of cells) {
    const col = columnKeyOf(c, ebene);
    byColumn.set(col, [...(byColumn.get(col) ?? []), c]);
    const sc = `${c.schuelerId}|${col}`;
    byStudentColumn.set(sc, [...(byStudentColumn.get(sc) ?? []), c]);
  }
  const rows = students.filter((s) => cells.some((c) => c.schuelerId === s.id));

  const headerRows = ebene === "fach" ? 1 : ebene === "pruefung" ? 2 : 3;
  const fachSpans = spans(columns, (c) => c.fachId);
  const pruefungSpans = spans(columns, (c) => c.pruefungId ?? "");

  const renderCell = (sCells: StatCell[] | undefined) => {
    if (!sCells?.length) {
      return (
        <span
          className="text-muted-foreground/50"
          title="Nimmt nicht teil oder zählt nicht (RILZ)"
        >
          ·
        </span>
      );
    }
    if (ebene === "lernziel") {
      const status = sCells[0].status;
      return (
        <span
          title={STATUS_LABEL[status ?? "none"]}
          className={cn(
            "inline-flex size-6 items-center justify-center rounded-md",
            statusChipClasses(status),
          )}
        >
          <StatusIcon status={status} />
        </span>
      );
    }
    const counts = countCells(sCells);
    return (
      <span className="inline-flex flex-col items-center">
        <StatPct variant="chip" counts={counts} />
        {counts.aFelder > counts.aBearbeitet && (
          <span
            className="text-xs tabular-nums text-status-skipped-fg"
            title="Bearbeitete anspruchsvolle Lernziele"
          >
            {counts.aBearbeitet}/{counts.aFelder} A
          </span>
        )}
      </span>
    );
  };

  const quote = (v: number | null) => (v == null ? "–" : `${v} %`);
  const BEARBEITET_TD = "border-l border-border whitespace-nowrap text-xs tabular-nums";

  return (
    <div className="space-y-2">
      <Table containerClassName="max-w-full">
        <thead className="bg-muted select-none">
          <tr className="border-b border-border">
            <th
              rowSpan={headerRows}
              className={cn(
                STICKY,
                "bg-muted px-3 py-2 text-left align-bottom text-sm font-semibold border-r border-border",
              )}
            >
              Schüler*in
            </th>
            {fachSpans.map(({ key, span }) => (
              <th
                key={key}
                colSpan={span}
                className="px-3 py-2 text-left text-sm font-semibold whitespace-nowrap border-l border-border"
              >
                <span className="flex items-center gap-2">
                  <span className={cn("size-2.5 shrink-0 rounded-full", fachDot(key))} />
                  {faecher.find((f) => f.id === key)?.name ?? "Fach"}
                </span>
              </th>
            ))}
            <th
              rowSpan={headerRows}
              title="Anteil bearbeiteter anspruchsvoller Lernziele"
              className="px-3 py-2 text-center align-bottom text-xs font-semibold whitespace-nowrap border-l border-border"
            >
              A bearbeitet
            </th>
          </tr>
          {ebene !== "fach" && (
            <tr className="border-b border-border">
              {pruefungSpans.map(({ key, col, span }) => {
                const p = pruefungen.find((x) => x.id === col.pruefungId);
                return (
                  <th
                    key={key}
                    colSpan={span}
                    title={p?.name}
                    className={cn(
                      "px-3 py-1.5 text-left text-xs font-medium border-l border-border",
                      span === 1 && COL_W,
                    )}
                  >
                    <span className="block truncate">{p?.name ?? "Prüfung"}</span>
                    {p && (
                      <span className="block text-muted-foreground font-normal">
                        {formatDateCH(p.datum)}
                      </span>
                    )}
                  </th>
                );
              })}
            </tr>
          )}
          {ebene === "lernziel" && (
            <tr className="border-b border-border">
              {columns.map((col) => {
                const lz = lernziele.find((l) => l.id === col.lernzielId);
                return (
                  <th
                    key={col.key}
                    title={lz?.label}
                    className={cn(
                      COL_W,
                      "px-3 py-1.5 text-left text-xs font-normal align-top border-l border-border",
                    )}
                  >
                    {lz && (
                      <span
                        className={cn(
                          "mb-0.5 inline-block rounded-sm px-1.5 font-medium",
                          categoryChipClasses(lz.kategorie),
                        )}
                      >
                        {lz.kategorie === "anspruchsvoll" ? "A" : "G"}
                      </span>
                    )}
                    <span className="line-clamp-2">{lz?.label ?? "Lernziel"}</span>
                  </th>
                );
              })}
            </tr>
          )}
        </thead>
        <TableBody>
          {showKlasse && (
            <TableRow className="bg-muted/40">
              <TableCell
                className={cn(
                  STICKY,
                  "bg-muted font-semibold whitespace-nowrap border-r border-border",
                )}
              >
                Ø Klasse
              </TableCell>
              {columns.map((col) => (
                <TableCell key={col.key} align="center" className="border-l border-border/60">
                  <StatPct variant="chip" counts={countCells(byColumn.get(col.key) ?? [])} />
                </TableCell>
              ))}
              <TableCell align="center" className={cn(BEARBEITET_TD, "font-semibold")}>
                {quote(bearbeitungsSchnitt(cells))}
              </TableCell>
            </TableRow>
          )}
          {rows.map((s) => (
            <TableRow key={s.id}>
              <TableCell
                className={cn(STICKY, "bg-card whitespace-nowrap border-r border-border")}
              >
                {fullName(s)}
              </TableCell>
              {columns.map((col) => (
                <TableCell key={col.key} align="center" className="border-l border-border/60">
                  {renderCell(byStudentColumn.get(`${s.id}|${col.key}`))}
                </TableCell>
              ))}
              <TableCell align="center" className={BEARBEITET_TD}>
                {quote(countCells(cells.filter((c) => c.schuelerId === s.id)).bearbeitetPct)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <p className="text-xs text-muted-foreground">
        · = nimmt an der Prüfung nicht teil · – = Beurteilung ausstehend
        {ebene === "lernziel" &&
          columns.length > TIPP_AB_SPALTEN &&
          !pruefungGefiltert &&
          " · Tipp: Prüfung wählen, um die Tabelle einzugrenzen."}
      </p>
    </div>
  );
};
