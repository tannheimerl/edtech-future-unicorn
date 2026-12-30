"use client";

import { useState, type ReactNode } from "react";
import {
  DashboardCard,
  DashboardMehrLink,
} from "@/components/analytics/DashboardCard";
import { DashboardFlaeche } from "@/components/analytics/DashboardFlaeche";
import {
  DashboardKpiDoppel,
  DashboardKpiTile,
  DashboardKpiWert,
} from "@/components/analytics/DashboardKpiTile";
import { DashboardListeZeile } from "@/components/analytics/DashboardListeZeile";
import { ProgressBar } from "@/components/shared/ProgressBar";
import { SegmentedControl } from "@/components/shared/SegmentedControl";
import { bearbeitungSegmente, statusSegmente, statusZaehler } from "@/components/analytics/shared";
import { formatDateCH } from "@/lib/dates";
import { categoryChipClasses, cn, fullName } from "@/lib/utils";
import {
  countCells,
  groupCells,
  klassenKpis,
  schuelerNachBearbeitung,
  schuelerNachErreichung,
  schwierigsteLernziele,
  verteilung,
  type StatCell,
  type StatCounts,
  type StatistikEbene,
  type StatistikPersonen,
} from "@/lib/statistik";
import type { Fach, Lernziel, Pruefung, Schueler } from "@/types/domain";

/** Einträge pro Liste; mehr gibt es in den Details. */
const TOP_N = 5;

/** Farben der Erreichungs-Bänder (folgen den 25/75-Schwellen). */
const BAND_FARBEN = [
  "bg-status-not-reached",
  "bg-status-partial/60",
  "bg-status-partial",
  "bg-status-reached",
];

const Leer = ({ children }: { children: ReactNode }) => (
  <p className="text-sm text-muted-foreground">{children}</p>
);

const Dot = ({ className }: { className: string }) => (
  <span className={cn("size-1 shrink-0 rounded-full", className)} />
);

/**
 * Dashboard der ganzen Klasse (nur für die Lehrperson). Beantwortet auf
 * einen Blick: Wie steht die Klasse? Wie liefen die Prüfungen? Welche
 * Lernziele sitzen nicht? Wer braucht Unterstützung? Füllt genau den
 * Bildschirm; Details gibt es über die "Alle …"-Links.
 */
export const StatistikDashboardKlasse = ({
  cells,
  faecher,
  pruefungen,
  lernziele,
  students,
  fachDot,
  onSchuelerWaehlen,
  onDetails,
}: {
  cells: StatCell[];
  faecher: Fach[];
  /** Chronologisch sortiert. */
  pruefungen: Pruefung[];
  lernziele: Lernziel[];
  students: Schueler[];
  fachDot: (fachId: string) => string;
  onSchuelerWaehlen: (schuelerId: string) => void;
  onDetails: (ebene: StatistikEbene, personen: StatistikPersonen) => void;
}) => {
  const gesamt = countCells(cells);
  const kpis = klassenKpis(cells);
  // Zählung je Kachel: gesamt und pro Anspruchsniveau.
  const kpiCounts = {
    gesamt,
    grundlegend: countCells(cells.filter((c) => c.kategorie === "grundlegend")),
    anspruchsvoll: countCells(cells.filter((c) => c.kategorie === "anspruchsvoll")),
  };
  const fachName = (id: string) =>
    faecher.find((f) => f.id === id)?.name ?? "Fach";

  const fachGroups = groupCells(cells, "fachId");
  const fachZeilen = faecher.filter((f) => fachGroups.has(f.id));
  const pruefungGroups = groupCells(cells, "pruefungId");
  const pruefungZeilen = pruefungen.filter((p) => pruefungGroups.has(p.id));

  const lzZeilen = schwierigsteLernziele(cells, TOP_N);
  const kinder = schuelerNachErreichung(cells);
  const wenigBearbeitet = schuelerNachBearbeitung(cells);
  // Welche Kinder die Liste der Karte «Schüler*innen» zeigt.
  const [liste, setListe] = useState<"erreichung" | "bearbeitung">("erreichung");
  const listeModus = wenigBearbeitet.length > 0 ? liste : "erreichung";
  const listeKinder = listeModus === "bearbeitung" ? wenigBearbeitet : kinder;
  const baender = verteilung(cells);

  return (
    <DashboardFlaeche>
      <div className="grid shrink-0 grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((k) => {
          const zaehlerZeile = (c: StatCounts) => (
            <span className="block space-y-0.5">
              <ProgressBar segments={statusSegmente(c)} />
              <span className="block">{statusZaehler(c, "nicht")}</span>
            </span>
          );
          if (k.key === "bearbeitet") return null; // steckt in der Doppelkachel
          if (k.key === "anspruchsvoll") {
            const bearbeitet = kpis.find((x) => x.key === "bearbeitet");
            return (
              <DashboardKpiDoppel
                key={k.key}
                titel="Anspruchsvolle Lernziele"
                hinweis="Erreichung: wie gut (teilweise = ½, nicht erreicht und nicht bearbeitet = 0) · Bearbeitet: versucht, also alles ausser violett"
                links={
                  <DashboardKpiWert
                    kpi={k}
                    label="Erreichung Ø"
                    sub={zaehlerZeile(kpiCounts.anspruchsvoll)}
                  />
                }
                rechts={
                  bearbeitet && (
                    <DashboardKpiWert
                      kpi={bearbeitet}
                      label="Bearbeitet Ø"
                      sub={
                        <span className="block space-y-0.5">
                          <ProgressBar segments={bearbeitungSegmente(gesamt)} />
                          <span className="block">
                            {gesamt.aFelder > 0
                              ? `${gesamt.aBearbeitet} von ${gesamt.aFelder} bearbeitet` +
                                (gesamt.aFelder > gesamt.aBearbeitet
                                  ? ` · ${gesamt.aFelder - gesamt.aBearbeitet} nicht bearbeitet`
                                  : "")
                              : "Keine beurteilten A-Lernziele"}
                          </span>
                        </span>
                      }
                    />
                  )
                }
              />
            );
          }
          return (
            <DashboardKpiTile
              key={k.key}
              kpi={k}
              titel={k.key === "gesamt" ? "Alle Lernziele" : k.key === "grundlegend" ? "Grundlegende Lernziele" : undefined}
              label={k.key === "gesamt" || k.key === "grundlegend" ? "Erreichung Ø" : undefined}
              sub={k.key === "gesamt" || k.key === "grundlegend" ? zaehlerZeile(kpiCounts[k.key]) : undefined}
            />
          );
        })}
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-2 lg:grid-cols-3">
        <DashboardCard
          fill
          scroll
          title="Prüfungen"
          hint="Erreichung je Prüfung, chronologisch"
          action={
            <DashboardMehrLink
              label="Alle Prüfungen"
              onClick={() => onDetails("pruefung", "klasse")}
            />
          }
        >
          {fachZeilen.length > 1 && (
            <ul className="mb-1 border-b border-border/60 pb-1">
              {fachZeilen.map((f) => (
                <DashboardListeZeile
                  key={f.id}
                  label={
                    <>
                      <Dot className={fachDot(f.id)} />
                      <span className="truncate font-semibold">{f.name}</span>
                    </>
                  }
                  counts={countCells(fachGroups.get(f.id) ?? [])}
                />
              ))}
            </ul>
          )}
          <ul>
            {pruefungZeilen.map((p) => (
              <DashboardListeZeile
                key={p.id}
                label={
                  <>
                    <Dot className={fachDot(p.fachId)} />
                    <span className="truncate">{p.name}</span>
                  </>
                }
                sub={`${formatDateCH(p.datum)} · ${fachName(p.fachId)}`}
                counts={countCells(pruefungGroups.get(p.id) ?? [])}
              />
            ))}
          </ul>
        </DashboardCard>

        <DashboardCard
          fill
          scroll
          title="Schwierigste Lernziele"
          hint="Tiefste Erreichung der Klasse, Kandidaten zum Repetieren"
          action={
            <DashboardMehrLink
              label="Alle Lernziele"
              onClick={() => onDetails("lernziel", "klasse")}
            />
          }
        >
          {lzZeilen.length === 0 ? (
            <Leer>Noch keine Bewertungen.</Leer>
          ) : (
            <ul>
              {lzZeilen.map((r) => {
                const p = pruefungen.find((x) => x.id === r.pruefungId);
                return (
                  <DashboardListeZeile
                    key={r.key}
                    label={
                      <>
                        <span
                          className={cn(
                            "shrink-0 rounded-sm px-0.5 text-xs font-medium",
                            categoryChipClasses(r.kategorie),
                          )}
                        >
                          {r.kategorie === "anspruchsvoll" ? "A" : "G"}
                        </span>
                        <span className="truncate">
                          {lernziele.find((l) => l.id === r.lernzielId)
                            ?.label ?? "Lernziel"}
                        </span>
                      </>
                    }
                    sub={[
                      fachName(r.fachId),
                      p?.name,
                      `${r.counts.notReached} von ${r.counts.bewertet} nicht erreicht`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                    counts={r.counts}
                  />
                );
              })}
            </ul>
          )}
        </DashboardCard>

        <DashboardCard
          fill
          scroll
          title="Schüler*innen"
          hint="Verteilung der Klasse; Klick öffnet das Dashboard des Kindes"
          action={
            <DashboardMehrLink
              label="Alle Schüler*innen"
              onClick={() => onDetails("fach", "schueler")}
            />
          }
        >
          {kinder.length === 0 ? (
            <Leer>Noch keine Bewertungen.</Leer>
          ) : (
            <>
              {/* Die Verteilung gilt der Erreichung; im Modus «A bearbeitet» weg, damit die Liste Platz hat. */}
              {listeModus === "erreichung" && (
                <>
                <ProgressBar
                  size="sm"
                  segments={baender.map((b, i) => ({
                    value: b.count,
                    className: BAND_FARBEN[i],
                  }))}
                />
                <div className="mt-1 flex flex-wrap gap-x-2 text-xs text-muted-foreground">
                  {baender.map((b, i) => (
                    <span key={b.label} className="flex items-center gap-0.5">
                      <Dot className={BAND_FARBEN[i]} />
                      {b.label}:{" "}
                      <span className="font-medium text-foreground">{b.count}</span>
                    </span>
                  ))}
                </div>
                </>
              )}
              <div className={cn("flex flex-wrap items-center justify-between gap-1", listeModus === "erreichung" && "mt-2")}>
                <p className="text-xs font-medium text-muted-foreground">
                  {listeModus === "bearbeitung"
                    ? "Bearbeiten am wenigsten A-Lernziele"
                    : "Brauchen am meisten Unterstützung"}
                </p>
                {wenigBearbeitet.length > 0 && (
                  <SegmentedControl
                    options={[
                      { key: "erreichung", label: "Erreichung" },
                      { key: "bearbeitung", label: "A bearbeitet" },
                    ]}
                    value={listeModus}
                    onChange={setListe}
                  />
                )}
              </div>
              <ul>
                {listeKinder.slice(0, TOP_N).map(({ schuelerId, counts }) => {
                  const s = students.find((x) => x.id === schuelerId);
                  return (
                    <DashboardListeZeile
                      key={schuelerId}
                      label={
                        <span className="truncate">
                          {s ? fullName(s) : "Schüler*in"}
                        </span>
                      }
                      counts={counts}
                      modus={listeModus}
                      onClick={() => onSchuelerWaehlen(schuelerId)}
                    />
                  );
                })}
              </ul>
            </>
          )}
        </DashboardCard>
      </div>
    </DashboardFlaeche>
  );
};
