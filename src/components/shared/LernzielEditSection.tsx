"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import type { LernzielKategorie } from "@/types/domain";

export type LernzielDraft = {
  id: string;
  label: string;
  kategorie: LernzielKategorie;
};

type Row = LernzielDraft & { isPending: boolean };

/**
 * Schritt „Lernziele" der Lernkontrolle-Erstellung/-Bearbeitung: Lernziele
 * nach Kategorie gruppiert anzeigen, inline anlegen, umbenennen und löschen.
 *
 * Bewusst ohne Drag & Drop: Die Reihenfolge ist die Anlage-Reihenfolge (keine
 * Positionsspalte, siehe SCHEMA.md), ein Griff zum Umsortieren würde etwas
 * versprechen, das nicht gespeichert wird. Die Kategorie eines bestehenden
 * Lernziels lässt sich hier nicht ändern — löschen und in der anderen
 * Kategorie neu anlegen.
 *
 * Rein lokal über value/onChange gesteuert — nichts wird hier persistiert;
 * der Aufrufer entscheidet, wann (z. B. beim Klick auf „Fertig") die
 * Änderungen tatsächlich gespeichert werden.
 *
 * Jede Kategorie rendert ihre Lernziele plus genau eine leere "pending"
 * Zeile am Ende. Beim ersten Zeichen wird diese Zeile Teil von `value`
 * (gleiche id, damit React den Input als dasselbe Element behandelt und der
 * Fokus erhalten bleibt) und eine neue leere Zeile mit frischer id folgt.
 */
export const LernzielEditSection = ({
  value,
  onChange,
}: {
  value: LernzielDraft[];
  onChange: (next: LernzielDraft[]) => void;
}) => {
  const grundlegend = value.filter((lz) => lz.kategorie === "grundlegend");
  const anspruchsvoll = value.filter((lz) => lz.kategorie === "anspruchsvoll");

  const [pendingGId, setPendingGId] = useState(() => crypto.randomUUID());
  const [pendingGLabel, setPendingGLabel] = useState("");
  const [pendingAId, setPendingAId] = useState(() => crypto.randomUUID());
  const [pendingALabel, setPendingALabel] = useState("");

  const grundlegendRows: Row[] = [
    ...grundlegend.map((lz) => ({ ...lz, isPending: false })),
    {
      id: pendingGId,
      label: pendingGLabel,
      kategorie: "grundlegend" as const,
      isPending: true,
    },
  ];
  const anspruchsvollRows: Row[] = [
    ...anspruchsvoll.map((lz) => ({ ...lz, isPending: false })),
    {
      id: pendingAId,
      label: pendingALabel,
      kategorie: "anspruchsvoll" as const,
      isPending: true,
    },
  ];

  const handleRowChange = (
    row: Row,
    kategorie: LernzielKategorie,
    label: string,
  ) => {
    if (!row.isPending) {
      onChange(value.map((lz) => (lz.id === row.id ? { ...lz, label } : lz)));
      return;
    }
    const setPendingId =
      kategorie === "grundlegend" ? setPendingGId : setPendingAId;
    const setPendingLabel =
      kategorie === "grundlegend" ? setPendingGLabel : setPendingALabel;
    onChange([...value, { id: row.id, label, kategorie }]);
    setPendingId(crypto.randomUUID());
    setPendingLabel("");
  };

  const handleDelete = (id: string) => {
    onChange(value.filter((lz) => lz.id !== id));
  };

  const handleBlur = (row: Row) => {
    if (row.isPending) return;
    if (!row.label.trim()) handleDelete(row.id);
  };

  const renderRow = (row: Row, idx: number, kategorie: LernzielKategorie) => {
    return (
      <div
        key={row.id}
        className="flex items-center gap-2 py-1.5 hover:bg-accent/20 transition-colors px-1"
      >
        <span className="w-4 shrink-0 text-center text-xs text-muted-foreground">
          {idx + 1}
        </span>
        <Input
          value={row.label}
          onChange={(e) => handleRowChange(row, kategorie, e.target.value)}
          onBlur={() => handleBlur(row)}
          placeholder={
            row.isPending
              ? kategorie === "grundlegend"
                ? "Grundlegendes Lernziel…"
                : "Anspruchsvolles Lernziel…"
              : undefined
          }
          className="h-6 text-xs flex-1 px-1.5"
        />
        {!row.isPending && (
          <IconButton onClick={() => handleDelete(row.id)} aria-label="Löschen">
            <Icon name="delete" size={16} />
          </IconButton>
        )}
      </div>
    );
  };

  return (
    <div>
      {/* Grundlegend */}
      <div className="border-b border-border/40">
        <div className="py-1 bg-muted/20 px-1">
          <span className="text-xs font-semibold tracking-wide text-category-grundlegend-fg">
            Grundlegend
          </span>
        </div>
        <div className="divide-y divide-border/30">
          {grundlegendRows.map((row, i) => renderRow(row, i, "grundlegend"))}
        </div>
      </div>

      {/* Anspruchsvoll */}
      <div>
        <div className="py-1 bg-muted/20 px-1">
          <span className="text-xs font-semibold tracking-wide text-category-anspruchsvoll-fg">
            Anspruchsvoll
          </span>
        </div>
        <div className="divide-y divide-border/30">
          {anspruchsvollRows.map((row, i) =>
            renderRow(row, i, "anspruchsvoll"),
          )}
        </div>
      </div>
    </div>
  );
};
