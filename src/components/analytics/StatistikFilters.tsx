"use client";

import type { ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { FilterDropdown } from "@/components/shared/FilterDropdown";
import { SegmentedControl } from "@/components/shared/SegmentedControl";
import { StatistikErklaerung } from "@/components/analytics/StatistikErklaerung";
import type { StatistikAnsicht, StatistikKat } from "@/lib/statistik";

type Option = { value: string; label: string; dot?: string };

const ANSICHT_OPTIONS: { key: StatistikAnsicht; label: string }[] = [
  { key: "dashboard", label: "Dashboard" },
  { key: "details", label: "Details" },
];

const KAT_OPTIONS: Option[] = [
  { value: "", label: "G + A" },
  { value: "grundlegend", label: "Grundlegend", dot: "bg-category-grundlegend" },
  { value: "anspruchsvoll", label: "Anspruchsvoll", dot: "bg-category-anspruchsvoll" },
];

/**
 * Einzeilige Werkzeugleiste des Statistik-Tabs, in beiden Ansichten gleich:
 * Ansicht (Dashboard / Details) · Filter (Fach, Schüler*in, Prüfung, G/A) ·
 * Zurücksetzen · rechts die Erklärung und ein optionaler Slot (z. B. PDF).
 * Wie die Details-Liste aufgebaut ist, steuert `StatistikDetailsKopf`.
 */
export const StatistikFilters = ({
  fachOptions,
  fachId,
  onFachChange,
  schuelerOptions,
  schuelerId,
  onSchuelerChange,
  pruefungOptions,
  pruefungId,
  onPruefungChange,
  kat,
  onKatChange,
  onReset,
  ansicht,
  onAnsichtChange,
  right,
}: {
  fachOptions: Option[];
  fachId: string;
  onFachChange: (v: string) => void;
  schuelerOptions: Option[];
  schuelerId: string;
  onSchuelerChange: (v: string) => void;
  pruefungOptions: Option[];
  pruefungId: string;
  onPruefungChange: (v: string) => void;
  kat: StatistikKat;
  onKatChange: (k: StatistikKat) => void;
  onReset: () => void;
  ansicht: StatistikAnsicht;
  onAnsichtChange: (v: StatistikAnsicht) => void;
  right?: ReactNode;
}) => {
  const filterAktiv = !!fachId || !!schuelerId || !!pruefungId || kat !== "all";

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <SegmentedControl<StatistikAnsicht>
        size="sm"
        value={ansicht}
        onChange={onAnsichtChange}
        options={ANSICHT_OPTIONS}
      />
      <span className="mx-1 h-3 w-px bg-border" aria-hidden />
      <FilterDropdown
        label="Fach"
        allLabel="Alle"
        value={fachId}
        options={[{ value: "", label: "Alle" }, ...fachOptions]}
        onChange={onFachChange}
      />
      <FilterDropdown
        label="Schüler*in"
        allLabel="Alle"
        value={schuelerId}
        options={[{ value: "", label: "Alle" }, ...schuelerOptions]}
        onChange={onSchuelerChange}
        showSearch
      />
      <FilterDropdown
        label="Prüfung"
        allLabel="Alle"
        value={pruefungId}
        options={[{ value: "", label: "Alle" }, ...pruefungOptions]}
        onChange={onPruefungChange}
        showSearch
        popoverClassName="w-72"
      />
      <FilterDropdown
        label="Kategorie"
        allLabel="G + A"
        value={kat === "all" ? "" : kat}
        options={KAT_OPTIONS}
        onChange={(v) => onKatChange((v || "all") as StatistikKat)}
      />
      {filterAktiv && (
        <button
          type="button"
          onClick={onReset}
          className="flex items-center gap-0.5 rounded-sm text-xs text-muted-foreground hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Icon name="close" size={16} />
          Zurücksetzen
        </button>
      )}
      <div className="ml-auto flex items-center gap-2">
        <StatistikErklaerung />
        {right}
      </div>
    </div>
  );
};
