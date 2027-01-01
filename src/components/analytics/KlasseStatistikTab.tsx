"use client";

import { useMemo, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { EmptyState } from "@/components/shared/EmptyState";
import { StatistikFilters } from "@/components/analytics/StatistikFilters";
import { StatistikKlassenListe } from "@/components/analytics/StatistikKlassenListe";
import { StatistikSchuelerTabelle } from "@/components/analytics/StatistikSchuelerTabelle";
import { StatistikDashboardKlasse } from "@/components/analytics/StatistikDashboardKlasse";
import { StatistikDashboardSchueler } from "@/components/analytics/StatistikDashboardSchueler";
import { StatistikDetailsKopf } from "@/components/analytics/StatistikDetailsKopf";
import { ElterngespraechPdfButton } from "@/components/analytics/ElterngespraechPdfButton";
import { useData } from "@/contexts/DataContext";
import { formatDateCH } from "@/lib/dates";
import { buildElterngespraech } from "@/lib/elterngespraech";
import { fullName, getFachColor } from "@/lib/utils";
import {
  collectStatCells,
  ohneKlassenvergleich,
  type StatistikAnsicht,
  type StatistikEbene,
  type StatistikKat,
  type StatistikPersonen,
} from "@/lib/statistik";

/**
 * Statistik-Tab der Klassendetailseite. Ansicht "Dashboard" zeigt Grafiken
 * (ganze Klasse bzw. eine*n Schüler*in mit Klassenschnitt fürs
 * Elterngespräch). Ansicht "Details" hat zwei unabhängige Dimensionen:
 * Ebene (Fach → Prüfung → Lernziel) × Personen (Klasse aggregiert als
 * Balken-Liste, Schüler*innen einzeln als Tabelle). Gezählt wird jede
 * Bewertung pro Prüfung (wie im Bewertungs-Grid).
 */
export const KlasseStatistikTab = ({
  klassId,
  initialSchuelerId,
  initialFachId,
  initialPruefungId,
}: {
  klassId: string;
  /** Vorgewählte*r Schüler*in (Sprung aus dem Schüler-Tab). */
  initialSchuelerId?: string | null;
  /** Vorgewähltes Fach + Lernkontrolle (Sprung aus dem Beurteilungs-Tab). */
  initialFachId?: string | null;
  initialPruefungId?: string | null;
}) => {
  const {
    classes,
    faecher,
    lernziele,
    lernkontrollen,
    getPruefungenForKlasse,
    getStudentsForClass,
  } = useData();

  const [chosenFachId, setChosenFachId] = useState(initialFachId ?? "");
  const [chosenSchuelerId, setChosenSchuelerId] = useState(
    initialSchuelerId ?? "",
  );
  const [chosenPruefungId, setChosenPruefungId] = useState(
    initialPruefungId ?? "",
  );
  const [kat, setKat] = useState<StatistikKat>("all");
  const [ansicht, setAnsicht] = useState<StatistikAnsicht>("dashboard");
  const [ebene, setEbene] = useState<StatistikEbene>("fach");
  const [personen, setPersonen] = useState<StatistikPersonen>("klasse");

  const hatPruefungen = getPruefungenForKlasse(klassId).length > 0;
  // Nur abgeschlossene Lernkontrollen zählen — laufende sind Arbeitsstand
  // der Lehrperson (siehe Beurteilungs-Tab), keine Auswertung.
  const pruefungen = useMemo(
    () =>
      getPruefungenForKlasse(klassId)
        .filter((p) => p.status === "abgeschlossen")
        .sort((a, b) => a.datum.localeCompare(b.datum)),
    [getPruefungenForKlasse, klassId],
  );
  const students = useMemo(
    () =>
      [...getStudentsForClass(klassId)].sort((a, b) =>
        fullName(a).localeCompare(fullName(b), "de"),
      ),
    [getStudentsForClass, klassId],
  );

  const allFachIds = faecher.map((f) => f.id);
  const fachDot = (fachId: string) =>
    getFachColor(
      fachId,
      allFachIds,
      faecher.find((f) => f.id === fachId)?.colorIndex,
    ).dot;

  // ── Filteroptionen (abhängig voneinander, Auswahl wird beim Rendern validiert)

  const fachOptions = faecher
    .filter((f) => pruefungen.some((p) => p.fachId === f.id))
    .map((f) => ({ value: f.id, label: f.name, dot: fachDot(f.id) }));
  const fachId = fachOptions.some((o) => o.value === chosenFachId)
    ? chosenFachId
    : "";

  const schuelerOptions = students.map((s) => ({
    value: s.id,
    label: fullName(s),
  }));
  const schuelerId = schuelerOptions.some((o) => o.value === chosenSchuelerId)
    ? chosenSchuelerId
    : "";

  // RILZ-Prüfungen gehören nicht in die Klassenansicht — nur in die Einzelansicht.
  const pruefungOptions = pruefungen
    .filter((p) => !fachId || p.fachId === fachId)
    .filter((p) => (schuelerId ? p.schuelerIds.includes(schuelerId) : !p.nurRilz))
    .map((p) => ({ value: p.id, label: `${p.name} · ${formatDateCH(p.datum)}` }));
  const pruefungId = pruefungOptions.some((o) => o.value === chosenPruefungId)
    ? chosenPruefungId
    : "";

  // Ohne gewählte Schüler*in: Klassenwerte (RILZ-Kinder zählen in ihrem
  // RILZ-Fach nicht, RILZ-Prüfungen fehlen). Mit gewählter Schüler*in: alles
  // dieses Kindes, auch seine RILZ-Prüfungen.
  const cells = useMemo(
    () =>
      collectStatCells({
        pruefungen,
        students,
        lernziele,
        lernkontrollen,
        fachId,
        schuelerId,
        pruefungId,
        kat,
        klassenwerte: !schuelerId,
      }),
    [pruefungen, students, lernziele, lernkontrollen, fachId, schuelerId, pruefungId, kat],
  );

  // Klassenbasis für den Benchmark im Schüler*innen-Dashboard: gleiche
  // Filter, alle Kinder, nur Klassenwerte.
  const klasseCells = useMemo(
    () =>
      schuelerId
        ? collectStatCells({
            pruefungen,
            students,
            lernziele,
            lernkontrollen,
            fachId,
            schuelerId: "",
            pruefungId,
            kat,
            klassenwerte: true,
          })
        : cells,
    [cells, pruefungen, students, lernziele, lernkontrollen, fachId, schuelerId, pruefungId, kat],
  );

  const student = students.find((s) => s.id === schuelerId);
  const klasseName = classes.find((k) => k.id === klassId)?.name ?? "";
  const auswahl = [
    fachOptions.find((o) => o.value === fachId)?.label ?? "Alle Fächer",
    pruefungOptions.find((o) => o.value === pruefungId)?.label,
    kat === "all" ? "G + A" : kat === "grundlegend" ? "Grundlegend" : "Anspruchsvoll",
  ]
    .filter(Boolean)
    .join(" · ");

  // Elterngespräch-Daten: einmal berechnet für Dashboard und PDF-Export
  const elterngespraech = student
    ? buildElterngespraech({
        kindCells: cells,
        klasseCells,
        faecher,
        pruefungen,
        lernziele,
        ohneVergleich: ohneKlassenvergleich(cells, student, pruefungen),
      })
    : null;

  const resetFilter = () => {
    setChosenFachId("");
    setChosenSchuelerId("");
    setChosenPruefungId("");
    setKat("all");
  };

  const zeigeDetails = (e: StatistikEbene, p: StatistikPersonen) => {
    setAnsicht("details");
    setEbene(e);
    setPersonen(p);
  };

  if (pruefungen.length === 0) {
    return (
      <EmptyState
        size="lg"
        icon={<Icon name="insights" size={24} className="text-accent-foreground" />}
        title={
          !hatPruefungen
            ? "Noch keine Prüfungen in dieser Klasse"
            : "Noch keine abgeschlossene Lernkontrolle"
        }
        description="Die Statistik zählt nur abgeschlossene Lernkontrollen. Sobald eine Lernkontrolle bewertet und abgeschlossen ist, erscheint hier die Auswertung pro Fach."
      />
    );
  }

  return (
    <div className="space-y-2">
      <StatistikFilters
        fachOptions={fachOptions}
        fachId={fachId}
        onFachChange={setChosenFachId}
        schuelerOptions={schuelerOptions}
        schuelerId={schuelerId}
        onSchuelerChange={setChosenSchuelerId}
        pruefungOptions={pruefungOptions}
        pruefungId={pruefungId}
        onPruefungChange={setChosenPruefungId}
        kat={kat}
        onKatChange={setKat}
        onReset={resetFilter}
        ansicht={ansicht}
        onAnsichtChange={setAnsicht}
        right={
          ansicht === "dashboard" &&
          student &&
          elterngespraech &&
          cells.length > 0 && (
            <ElterngespraechPdfButton
              student={student}
              klasseName={klasseName}
              auswahl={auswahl}
              daten={elterngespraech}
            />
          )
        }
      />

      {ansicht === "details" && (
        <StatistikDetailsKopf
          ebene={ebene}
          onEbeneChange={setEbene}
          personen={personen}
          onPersonenChange={setPersonen}
        />
      )}

      {cells.length === 0 ? (
        <EmptyState size="sm" title="Keine Daten für diese Filter" />
      ) : ansicht === "dashboard" ? (
        student && elterngespraech ? (
          <StatistikDashboardSchueler
            name={fullName(student)}
            daten={elterngespraech}
            onAlleLernziele={() => zeigeDetails("lernziel", "schueler")}
          />
        ) : (
          <StatistikDashboardKlasse
            cells={cells}
            faecher={faecher}
            pruefungen={pruefungen}
            lernziele={lernziele}
            students={students}
            fachDot={fachDot}
            onSchuelerWaehlen={setChosenSchuelerId}
            onDetails={zeigeDetails}
          />
        )
      ) : personen === "klasse" ? (
        <StatistikKlassenListe
          cells={cells}
          ebene={ebene}
          faecher={faecher}
          pruefungen={pruefungen}
          lernziele={lernziele}
          fachDot={fachDot}
        />
      ) : (
        <StatistikSchuelerTabelle
          cells={cells}
          ebene={ebene}
          students={students}
          faecher={faecher}
          pruefungen={pruefungen}
          lernziele={lernziele}
          fachDot={fachDot}
          showKlasse={!schuelerId}
          pruefungGefiltert={!!pruefungId}
        />
      )}
    </div>
  );
};
