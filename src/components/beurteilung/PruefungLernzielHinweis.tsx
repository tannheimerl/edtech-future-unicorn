"use client";

import { Icon } from "@/components/ui/Icon";
import { useData } from "@/contexts/DataContext";
import { verwaisteLernzielIds } from "@/lib/pruefungen";
import type { Pruefung } from "@/types/domain";

type Props = {
  pruefung: Pruefung;
};

// Hinweis, wenn Lernziele dieser Lernkontrolle nicht mehr existieren (Altdaten:
// Vorlage gelöscht, bevor Lernkontrollen eigene Kopien hatten) — sonst fehlen
// sie im Grid kommentarlos.
export const PruefungLernzielHinweis = ({ pruefung }: Props) => {
  const { lernziele } = useData();
  const verwaist = verwaisteLernzielIds(pruefung, lernziele).length;
  if (verwaist === 0) return null;

  return (
    <div className="flex items-center gap-3 rounded-xl bg-status-partial-soft px-3 py-2 text-sm text-status-partial-fg">
      <Icon name="info" size={16} className="shrink-0" />
      <p className="flex-1 min-w-48">
        {verwaist === 1
          ? "1 Lernziel dieser Lernkontrolle existiert nicht mehr"
          : `${verwaist} Lernziele dieser Lernkontrolle existieren nicht mehr`}{" "}
        — die zugehörige Vorlage wurde gelöscht, bevor Lernkontrollen
        eigenständig waren. Diese Lernziele können nicht bewertet werden.
      </p>
    </div>
  );
};
