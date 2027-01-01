"use client";

import { PillTabs } from "@/components/shared/PillTabs";
import { SegmentedControl } from "@/components/shared/SegmentedControl";
import type { StatistikEbene, StatistikPersonen } from "@/lib/statistik";

const EBENE_OPTIONS: { key: StatistikEbene; label: string }[] = [
  { key: "fach", label: "Fächer" },
  { key: "pruefung", label: "Prüfungen" },
  { key: "lernziel", label: "Lernziele" },
];

const PERSONEN_OPTIONS: { key: StatistikPersonen; label: string }[] = [
  { key: "klasse", label: "Klasse" },
  { key: "schueler", label: "Schüler*innen" },
];

/**
 * Kopf der Details-Ansicht: wie die Liste darunter aufgebaut ist — Ebene
 * (Fach → Prüfung → Lernziel) links, Personen (Klasse aggregiert /
 * Schüler*innen einzeln) rechts.
 */
export const StatistikDetailsKopf = ({
  ebene,
  onEbeneChange,
  personen,
  onPersonenChange,
}: {
  ebene: StatistikEbene;
  onEbeneChange: (v: StatistikEbene) => void;
  personen: StatistikPersonen;
  onPersonenChange: (v: StatistikPersonen) => void;
}) => (
  <div className="flex flex-wrap items-end justify-between gap-2">
    <PillTabs<StatistikEbene>
      variant="underline"
      size="sm"
      value={ebene}
      onChange={onEbeneChange}
      options={EBENE_OPTIONS}
    />
    <SegmentedControl<StatistikPersonen>
      size="sm"
      value={personen}
      onChange={onPersonenChange}
      options={PERSONEN_OPTIONS}
      className="pb-1"
    />
  </div>
);
