"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { useData } from "@/contexts/DataContext";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { EmptyState } from "@/components/shared/EmptyState";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Modal } from "@/components/shared/Modal";
import { FilterDropdown } from "@/components/shared/FilterDropdown";
import { SearchBar } from "@/components/shared/SearchBar";
import { PruefungErstellenModal } from "@/components/pruefungen/PruefungErstellenModal";
import { LeereFelderListe } from "@/components/beurteilung/LeereFelderListe";
import { BeurteilungGrid } from "./BeurteilungGrid";
import { PruefungListRow } from "./PruefungListRow";
import { PruefungListSection } from "./PruefungListSection";
import { PruefungLernzielHinweis } from "./PruefungLernzielHinweis";
import { cn, getFachColor } from "@/lib/utils";
import { PruefungKennzahl } from "./PruefungKennzahl";
import { todayISO } from "@/lib/dates";
import {
  bewertungsZellen,
  groupPruefungenByDringlichkeit,
  pruefungDringlichkeit,
  pruefungFortschritt,
  type PruefungDringlichkeit,
} from "@/lib/pruefungen";
import type { Pruefung } from "@/types/domain";

type Props = {
  klassId: string;
  /** Beim Öffnen direkt diese Lernkontrolle zeigen (z. B. aus dem Berichte-Tab). */
  initialPruefungId?: string | null;
  /** Sprung in den Statistik-Tab, vorgefiltert auf diese Lernkontrolle. */
  onOpenStatistik?: (p: Pruefung) => void;
};

type StatusFilter = "" | PruefungDringlichkeit;

export const BeurteilungTab = ({
  klassId,
  initialPruefungId = null,
  onOpenStatistik,
}: Props) => {
  const {
    getPruefungenForKlasse,
    getStudentsForClass,
    lernziele,
    lernkontrollen,
    faecher,
    deletePruefung,
    updatePruefung,
  } = useData();

  const pruefungen = getPruefungenForKlasse(klassId);
  const students = getStudentsForClass(klassId);
  const today = todayISO();

  // Seed aus einem Prop (nicht aus Context-Daten); der Aufrufer remountet per key.
  const [activePruefungId, setActivePruefungId] = useState<string | null>(
    initialPruefungId,
  );
  const [createOpen, setCreateOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmCompleteId, setConfirmCompleteId] = useState<string | null>(
    null,
  );
  // Zeile im Raster, zu der aus dem Abschliessen-Dialog gesprungen wurde.
  const [fokusSchuelerId, setFokusSchuelerId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filterFachId, setFilterFachId] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<StatusFilter>("");
  // Nur explizit umgeschaltete Abschnitte stehen hier — Default: aufgeklappt.
  const [collapsedOverride, setCollapsedOverride] = useState<
    Record<string, boolean>
  >({});

  // Zeigt bei gelöschter/unbekannter Prüfung automatisch wieder die Liste —
  // abgeleitet statt setState während des Renderns.
  const activePruefung = activePruefungId
    ? (pruefungen.find((p) => p.id === activePruefungId) ?? null)
    : null;
  const editPruefung = editId
    ? (pruefungen.find((p) => p.id === editId) ?? null)
    : null;
  const completePruefung = confirmCompleteId
    ? (pruefungen.find((p) => p.id === confirmCompleteId) ?? null)
    : null;

  const fortschrittFor = (p: Pruefung) =>
    pruefungFortschritt(p, students, lernziele, lernkontrollen);

  const allFachIds = faecher.map((f) => f.id);
  const fachDot = (fachId: string) => {
    const fach = faecher.find((f) => f.id === fachId);
    return getFachColor(fachId, allFachIds, fach?.colorIndex).dot;
  };

  const pruefungenFachIds = new Set(pruefungen.map((p) => p.fachId));
  const filterableFaecher = faecher.filter((f) => pruefungenFachIds.has(f.id));

  const q = search.trim().toLowerCase();

  const filteredPruefungen = pruefungen
    .filter((p) => filterFachId === null || p.fachId === filterFachId)
    .filter(
      (p) =>
        filterStatus === "" || pruefungDringlichkeit(p, today) === filterStatus,
    )
    .filter((p) => !q || p.name.toLowerCase().includes(q));

  const zellenFor = (p: Pruefung) =>
    bewertungsZellen(p, students, lernziele, lernkontrollen);

  // Leere Felder der abzuschliessenden Prüfung — blockieren den Abschluss
  // nicht; sie bleiben danach „Beurteilung ausstehend“.
  const leereFelder = completePruefung ? zellenFor(completePruefung).leereFelder : [];

  const zurListe = () => {
    setActivePruefungId(null);
    setFokusSchuelerId(null);
  };

  // ── KPIs (ungefiltert, über die ganze Klasse) ────────────────────────────
  const groups = groupPruefungenByDringlichkeit(pruefungen, today);
  const zuBeurteilendeSchueler = [...groups.zuBeurteilen, ...groups.geplant]
    .map(fortschrittFor)
    .reduce((sum, f) => sum + (f.total - f.bewertet), 0);
  const abgeschlossenCount = groups.abgeschlossen.length;

  const filterKachel = (status: PruefungDringlichkeit) =>
    setFilterStatus(status);

  const isCollapsed = (key: string) => collapsedOverride[key] ?? false;
  const toggleSection = (key: string) =>
    setCollapsedOverride((prev) => ({ ...prev, [key]: !isCollapsed(key) }));

  const handleToggleComplete = (p: Pruefung) => {
    if (p.status === "abgeschlossen") {
      updatePruefung(p.id, { status: "laufend" });
    } else {
      setConfirmCompleteId(p.id);
    }
  };

  // Statistik zählt nur abgeschlossene; „nur RILZ“ fehlt in der Klassenansicht.
  const statistikFor = (p: Pruefung) =>
    onOpenStatistik && p.status === "abgeschlossen" && !p.nurRilz
      ? () => onOpenStatistik(p)
      : undefined;

  const renderRow = (p: Pruefung) => (
    <PruefungListRow
      key={p.id}
      pruefung={p}
      fach={faecher.find((f) => f.id === p.fachId)}
      fachDot={fachDot(p.fachId)}
      fortschritt={fortschrittFor(p)}
      ausstehend={zellenFor(p).leereFelder.length}
      today={today}
      search={search}
      showFach={false}
      showStatus
      onOpen={() => {
        setActivePruefungId(p.id);
        setFokusSchuelerId(null);
      }}
      onEdit={() => setEditId(p.id)}
      onToggleComplete={() => handleToggleComplete(p)}
      onDelete={() => setConfirmDeleteId(p.id)}
      onStatistik={statistikFor(p)}
    />
  );

  // ── Abschnitte ───────────────────────────────────────────────────────────
  const sections = faecher.map((fach) => ({
    key: `fach:${fach.id}`,
    title: (
      <>
        <span
          className={cn("size-2 rounded-full shrink-0", fachDot(fach.id))}
        />
        {fach.name}
      </>
    ),
    // Innerhalb eines Fachs: neueste Fälligkeit zuerst.
    items: filteredPruefungen
      .filter((p) => p.fachId === fach.id)
      .sort((a, b) => b.datum.localeCompare(a.datum)),
  }));

  // ── Dialoge (Liste und Detailansicht) ────────────────────────────────────
  const dialogs = (
    <>
      <PruefungErstellenModal
        open={createOpen}
        onOpenChange={setCreateOpen}
        klassId={klassId}
        onCreated={(id) => setActivePruefungId(id)}
      />
      {editPruefung && (
        <PruefungErstellenModal
          open
          onOpenChange={(o) => {
            if (!o) setEditId(null);
          }}
          klassId={klassId}
          editPruefung={editPruefung}
        />
      )}
      <ConfirmDialog
        open={confirmDeleteId !== null}
        onOpenChange={(v) => {
          if (!v) setConfirmDeleteId(null);
        }}
        title="Lernkontrolle löschen?"
        description="Alle Ergebnisse dieser Lernkontrolle werden unwiderruflich gelöscht."
        confirmLabel="Löschen"
        onConfirm={() => {
          if (confirmDeleteId) {
            deletePruefung(confirmDeleteId);
            setConfirmDeleteId(null);
          }
        }}
      />
      <Modal
        open={completePruefung !== null}
        onOpenChange={(o) => {
          if (!o) setConfirmCompleteId(null);
        }}
        title="Lernkontrolle abschliessen?"
        description="Die Lernkontrolle wird als abgeschlossen markiert. Du kannst den Abschluss jederzeit wieder aufheben."
        size={leereFelder.length > 0 ? "md" : "sm"}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setConfirmCompleteId(null)}
            >
              Abbrechen
            </Button>
            <Button
              onClick={() => {
                if (completePruefung) {
                  updatePruefung(completePruefung.id, {
                    status: "abgeschlossen",
                  });
                }
                setConfirmCompleteId(null);
              }}
            >
              <Icon name="check" size={16} /> Abschliessen
            </Button>
          </>
        }
      >
        {leereFelder.length > 0 && completePruefung && (
          <div className="space-y-2">
            <div className="flex items-start gap-2 rounded-xl bg-status-partial-soft px-3 py-2 text-sm text-status-partial-fg">
              <Icon name="warning" size={16} className="mt-0.5 shrink-0" />
              <p>
                {leereFelder.length === 1
                  ? "1 Feld ist noch nicht beurteilt. Es bleibt „Beurteilung ausstehend“ und zählt nicht, bis du es nachträgst."
                  : `${leereFelder.length} Felder sind noch nicht beurteilt. Sie bleiben „Beurteilung ausstehend“ und zählen nicht, bis du sie nachträgst.`}{" "}
                Du kannst trotzdem abschliessen.
              </p>
            </div>
            <LeereFelderListe
              leereFelder={leereFelder}
              students={students}
              lernziele={lernziele}
              onSpringen={(schuelerId) => {
                setActivePruefungId(completePruefung.id);
                setFokusSchuelerId(schuelerId);
                setConfirmCompleteId(null);
              }}
            />
          </div>
        )}
      </Modal>
    </>
  );

  // ── Detailansicht: Prüfungs-Grid ─────────────────────────────────────────
  if (activePruefung) {
    const openStatistik = statistikFor(activePruefung);
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <nav className="flex items-center gap-1.5 text-sm">
              <button
                type="button"
                onClick={zurListe}
                className="flex items-center gap-1 text-muted-foreground hover:text-foreground transition-colors"
              >
                <Icon name="chevron_left" size={16} />
                Beurteilungen
              </button>
              <span className="text-muted-foreground/40">/</span>
              <span className="font-semibold text-foreground">
                {activePruefung.name}
              </span>
            </nav>
          </div>
          <div className="flex items-center gap-2">
            {openStatistik && (
              <IconButton
                onClick={openStatistik}
                title="Statistik anzeigen"
                aria-label="Statistik anzeigen"
              >
                <Icon name="insights" size={16} />
              </IconButton>
            )}
            <IconButton
              onClick={() => setEditId(activePruefung.id)}
              title="Lernkontrolle bearbeiten"
              aria-label="Lernkontrolle bearbeiten"
            >
              <Icon name="edit" size={16} />
            </IconButton>
            <IconButton
              onClick={() => setConfirmDeleteId(activePruefung.id)}
              title="Lernkontrolle löschen"
              aria-label="Lernkontrolle löschen"
            >
              <Icon name="delete" size={16} />
            </IconButton>
            {activePruefung.status === "abgeschlossen" ? (
              <Button
                variant="secondary"
                onClick={() =>
                  updatePruefung(activePruefung.id, { status: "laufend" })
                }
              >
                <Icon name="undo" size={16} /> Abschluss aufheben
              </Button>
            ) : (
              <Button onClick={() => setConfirmCompleteId(activePruefung.id)}>
                <Icon name="check" size={16} /> Lernkontrolle abschliessen
              </Button>
            )}
          </div>
        </div>
        <PruefungLernzielHinweis pruefung={activePruefung} />
        <BeurteilungGrid
          pruefungId={activePruefung.id}
          klassId={klassId}
          fokusSchuelerId={fokusSchuelerId}
        />
        {dialogs}
      </div>
    );
  }

  // ── Listenansicht ─────────────────────────────────────────────────────────
  const visibleSections = sections.filter((s) => s.items.length > 0);

  return (
    <div className="space-y-4">
      {/* KPIs */}
      {pruefungen.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <PruefungKennzahl
            label="Abgeschlossen"
            value={`${abgeschlossenCount} / ${pruefungen.length}`}
            valueClass={
              abgeschlossenCount === pruefungen.length
                ? "text-status-reached"
                : undefined
            }
            onClick={() => filterKachel("abgeschlossen")}
            disabled={abgeschlossenCount === 0}
            title="Nur abgeschlossene Lernkontrollen anzeigen"
          />
          <PruefungKennzahl
            label="Zu beurteilen"
            value={groups.zuBeurteilen.length}
            valueClass={
              groups.zuBeurteilen.length > 0
                ? "text-status-not-reached"
                : undefined
            }
            onClick={() => filterKachel("zuBeurteilen")}
            disabled={groups.zuBeurteilen.length === 0}
            title="Nur fällige Lernkontrollen anzeigen"
          />
          <PruefungKennzahl
            label="Offene Beurteilungen (Schüler*innen)"
            value={zuBeurteilendeSchueler}
          />
        </div>
      )}

      <div className="space-y-2">
        {/* Suche + Neue Lernkontrolle */}
        {pruefungen.length > 0 && (
          <div className="flex items-center gap-2">
            <SearchBar
              value={search}
              onChange={setSearch}
              placeholder="Suchen …"
              className="flex-1"
            />
            <Button onClick={() => setCreateOpen(true)}>
              <Icon name="add" size={16} /> Neue Lernkontrolle
            </Button>
          </div>
        )}

        {/* Filter-Leiste */}
        {pruefungen.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <FilterDropdown
              label="Fach"
              value={filterFachId ?? ""}
              onChange={(v) => setFilterFachId(v === "" ? null : v)}
              options={[
                { value: "", label: "Alle" },
                ...filterableFaecher.map((f) => ({
                  value: f.id,
                  label: f.name,
                  dot: fachDot(f.id),
                })),
              ]}
            />
            <FilterDropdown
              label="Status"
              value={filterStatus}
              onChange={(v) => setFilterStatus(v as StatusFilter)}
              options={[
                { value: "", label: "Alle" },
                { value: "zuBeurteilen", label: "Zu beurteilen" },
                { value: "geplant", label: "Geplant" },
                { value: "abgeschlossen", label: "Abgeschlossen" },
              ]}
            />
            {(q || filterFachId !== null || filterStatus !== "") && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setFilterFachId(null);
                  setFilterStatus("");
                }}
                className="flex items-center gap-1 text-xs text-primary hover:text-foreground transition-colors"
              >
                <Icon name="close" size={16} /> Filter zurücksetzen
              </button>
            )}
          </div>
        )}
      </div>

      {/* Abschnitte oder EmptyState */}
      {pruefungen.length === 0 ? (
        <EmptyState
          icon={
            <Icon
              name="assignment"
              size={24}
              className="text-muted-foreground"
            />
          }
          title="Noch keine Lernkontrollen"
          description="Erstelle eine Lernkontrolle aus den Lernzielen dieser Klasse."
          action={
            <Button onClick={() => setCreateOpen(true)} className="gap-1.5">
              <Icon name="add" size={16} /> Neue Lernkontrolle
            </Button>
          }
        />
      ) : visibleSections.length === 0 ? (
        <p className="text-sm text-muted-foreground text-center py-8">
          Keine Lernkontrollen für die gewählten Filter.
        </p>
      ) : (
        <div className="space-y-6">
          {visibleSections.map((s) => (
            <PruefungListSection
              key={s.key}
              title={s.title}
              count={s.items.length}
              collapsed={isCollapsed(s.key)}
              onToggle={() => toggleSection(s.key)}
            >
              {s.items.map(renderRow)}
            </PruefungListSection>
          ))}
        </div>
      )}

      {dialogs}
    </div>
  );
};
