"use client";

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
import { StaerkenLueckenListe } from "@/components/analytics/StaerkenLueckenListe";
import { BenchmarkBalkenChart } from "@/components/analytics/charts/BenchmarkBalkenChart";
import { cn } from "@/lib/utils";
import type { ElterngespraechDaten } from "@/lib/elterngespraech";

/** Im Dashboard sichtbare Stärken bzw. Lücken; das PDF zeigt alle aus `daten`. */
const DASHBOARD_LZ = 3;

/**
 * Dashboard einer Schülerin / eines Schülers fürs Elterngespräch: eigene
 * Werte neben dem Klassenschnitt. Zeigt bewusst keine Namen oder
 * Einzelwerte anderer Kinder. Füllt genau den Bildschirm; der PDF-Export
 * (gleiche Daten) sitzt in der Werkzeugleiste (`ElterngespraechPdfButton`).
 */
export const StatistikDashboardSchueler = ({
  name,
  daten,
  onAlleLernziele,
}: {
  name: string;
  daten: ElterngespraechDaten;
  /** Wechselt in die Details (Lernziele · Schüler*innen). */
  onAlleLernziele: () => void;
}) => {
  const alleAnzeigen = (anzahl: number) =>
    anzahl > DASHBOARD_LZ ? (
      <DashboardMehrLink
        label="Alle Lernziele anzeigen"
        onClick={onAlleLernziele}
      />
    ) : undefined;

  return (
    // `wachsen`: bei knapper Fensterhöhe wird das Dashboard höher und die
    // Seite scrollt, statt dass die Lernziel-Listen zusammengedrückt werden.
    <DashboardFlaeche wachsen>
      <div className="grid shrink-0 grid-cols-2 gap-2 lg:grid-cols-5">
        {daten.kpis.map((k) => {
          if (k.key === "bearbeitet") return null; // steckt in der Doppelkachel
          const bearbeitet = daten.kpis.find((x) => x.key === "bearbeitet");
          if (k.key === "anspruchsvoll" && bearbeitet) {
            return (
              <DashboardKpiDoppel
                key={k.key}
                titel="Anspruchsvolle Lernziele"
                links={<DashboardKpiWert kpi={k} label="Erreichung" />}
                rechts={<DashboardKpiWert kpi={bearbeitet} label="Bearbeitet" />}
                hinweis="Bearbeitet = versucht (alles ausser violett)"
              />
            );
          }
          const titel =
            k.key === "gesamt"
              ? "Alle Lernziele"
              : k.key === "grundlegend"
                ? "Grundlegende Lernziele"
                : k.key === "offen"
                  ? "Noch nicht erreicht"
                  : undefined;
          return (
            <DashboardKpiTile
              key={k.key}
              kpi={k}
              titel={titel}
              label={k.key === "offen" ? "Anzahl Lernziele" : titel ? "Erreichung" : undefined}
            />
          );
        })}
      </div>

      <div className="grid flex-1 grid-cols-1 gap-2 lg:grid-cols-2">
        {daten.vergleich.length > 0 && (
          <DashboardCard
            fill
            scroll
            title={daten.vergleichTitel}
            hint="Vergleich mit dem Klassenschnitt, nur aus Prüfungen, an denen das Kind teilgenommen hat"
          >
            <BenchmarkBalkenChart data={daten.vergleich} kindLabel={name} />
          </DashboardCard>
        )}

        <div
          className={cn(
            "grid min-w-0 grid-cols-1 gap-2",
            daten.vergleich.length === 0
              ? "lg:col-span-2 lg:grid-cols-2"
              : "lg:grid-rows-[auto_auto]",
          )}
        >
          <DashboardCard
            fill
            title="Stärken"
            hint="Erreichte Lernziele mit dem grössten Vorsprung zum Klassenschnitt"
            footer={alleAnzeigen(daten.staerken.length)}
          >
            <StaerkenLueckenListe
              rows={daten.staerken.slice(0, DASHBOARD_LZ)}
              leer="Noch keine Stärken erkennbar."
            />
          </DashboardCard>
          <DashboardCard
            fill
            title="Hier gibt es noch Potenzial"
            hint="Lernziele unter 75 % mit dem grössten Abstand zum Klassenschnitt"
            footer={alleAnzeigen(daten.luecken.length)}
          >
            <StaerkenLueckenListe
              rows={daten.luecken.slice(0, DASHBOARD_LZ)}
              leer="Keine offenen Lernziele."
            />
          </DashboardCard>
        </div>
      </div>
    </DashboardFlaeche>
  );
};
