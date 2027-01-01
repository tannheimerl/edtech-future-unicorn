"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Icon } from "@/components/ui/Icon";
import { IconLink } from "@/components/ui/icon-link";
import { useData } from "@/contexts/DataContext";
import { KlasseStatistikTab } from "@/components/analytics/KlasseStatistikTab";
import { BeurteilungTab } from "@/components/beurteilung/BeurteilungTab";
import { BerichteTab } from "@/components/berichte/BerichteTab";
import { ElterngespraechFlow } from "@/components/berichte/ElterngespraechFlow";
import {
  KlasseTabBar,
  type KlasseTab,
} from "@/components/klassen/KlasseTabBar";
import { SchuelerFormModal } from "@/components/klassen/SchuelerFormModal";
import { SchuelerBearbeitenModal } from "@/components/klassen/SchuelerBearbeitenModal";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
  TableEmpty,
} from "@/components/ui/table";
import { InputModal } from "@/components/shared/InputModal";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { EmptyState } from "@/components/shared/EmptyState";
import { Highlight } from "@/components/shared/Highlight";
import { SearchBar } from "@/components/shared/SearchBar";
import { SortMenu } from "@/components/shared/SortMenu";
import { GefahrenzoneSettings } from "@/components/einstellungen/GefahrenzoneSettings";
import { cn, getFachColor, fullName } from "@/lib/utils";

type SchuelerSortOption =
  | "vorname-asc"
  | "vorname-desc"
  | "nachname-asc"
  | "nachname-desc";
const SCHUELER_SORT_OPTIONS: { value: SchuelerSortOption; label: string }[] = [
  { value: "vorname-asc", label: "Vorname (A–Z)" },
  { value: "vorname-desc", label: "Vorname (Z–A)" },
  { value: "nachname-asc", label: "Nachname (A–Z)" },
  { value: "nachname-desc", label: "Nachname (Z–A)" },
];

// ── Page ──────────────────────────────────────────────────────────────────

const KlasseDetailPage = () => {
  const searchParams = useSearchParams();
  const klassId = searchParams.get("klassId") ?? "";
  const router = useRouter();
  const {
    getClass,
    updateClass,
    deleteClass,
    getStudentsForClass,
    createStudent,
    updateStudent,
    deleteStudent,
    faecher,
    setRilzFach,
    setBvsa,
  } = useData();

  const klasse = getClass(klassId);
  const students = getStudentsForClass(klassId);

  const [tab, setTab] = useState<KlasseTab>("schueler");
  // Lernkontrolle, die der Beurteilungs-Tab direkt öffnen soll (Sprung aus „Berichte“).
  const [beurteilungPruefungId, setBeurteilungPruefungId] = useState<
    string | null
  >(null);
  // Vorfilter des Statistik-Tabs (Sprung aus „Schüler“ oder „Beurteilung“).
  const [statistikFilter, setStatistikFilter] = useState<{
    schuelerId?: string;
    fachId?: string;
    pruefungId?: string;
  } | null>(null);
  const changeTab = (next: KlasseTab) => {
    setBeurteilungPruefungId(null);
    setStatistikFilter(null);
    setTab(next);
  };
  const openBeurteilung = (pruefungId: string) => {
    setBeurteilungPruefungId(pruefungId);
    setTab("beurteilung");
  };
  const openStatistik = (filter: NonNullable<typeof statistikFilter>) => {
    setStatistikFilter(filter);
    setTab("statistik");
  };
  const [editingName, setEditingName] = useState(false);
  const [adminSearch, setAdminSearch] = useState("");
  const [sort, setSort] = useState<SchuelerSortOption>("vorname-asc");
  const [editStudentId, setEditStudentId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteStudentId, setDeleteStudentId] = useState<string | null>(null);

  const sortedStudents = [...students]
    .filter(
      (s) =>
        !adminSearch.trim() ||
        (s.vorname + " " + s.nachname)
          .toLowerCase()
          .includes(adminSearch.trim().toLowerCase()),
    )
    .sort((a, b) => {
      if (sort === "vorname-asc")
        return a.vorname.localeCompare(b.vorname, "de");
      if (sort === "vorname-desc")
        return b.vorname.localeCompare(a.vorname, "de");
      if (sort === "nachname-asc")
        return a.nachname.localeCompare(b.nachname, "de");
      return b.nachname.localeCompare(a.nachname, "de");
    });

  if (!klasse) {
    return (
      <div className="page-container py-8 text-muted-foreground text-sm">
        Klasse nicht gefunden.{" "}
        <IconLink href="/klassen">Zur Übersicht</IconLink>
      </div>
    );
  }

  return (
    <div className="page-container py-3">
      {/* Bei Berichten und Zusammenzug für EG gibt die Tab-Linie die Breite
          vor: das Grid schrumpft auf die Tab-Leiste, der Inhalt
          (w-0 min-w-full) füllt sie aus, ohne sie selbst zu verbreitern. */}
      <div
        className={
          tab === "berichte" || tab === "elterngespraech"
            ? "grid w-fit max-w-full"
            : undefined
        }
      >
        <KlasseTabBar
          active={tab}
          onChange={changeTab}
          title={klasse.name}
          onEditTitle={() => setEditingName(true)}
        />

        {/* Berichte tab */}
        {tab === "berichte" && (
          <div className="w-0 min-w-full">
            <BerichteTab klassId={klassId} onOpenBeurteilung={openBeurteilung} />
          </div>
        )}

        {/* Zusammenzug für EG tab */}
        {tab === "elterngespraech" && (
          <div className="w-0 min-w-full">
            <ElterngespraechFlow klassId={klassId} />
          </div>
        )}

        <InputModal
          open={editingName}
          onOpenChange={setEditingName}
          title="Klasse umbenennen"
          label="Klassenname"
          placeholder="z. B. 205"
          initialValue={klasse.name}
          submitLabel="Speichern"
          onSubmit={(name) => updateClass(klassId, name)}
        />
      </div>

      {/* Schüler tab */}
      {tab === "schueler" && (
        <>
          {students.length === 0 && (
            <EmptyState
              icon={
                <Icon
                  name="person"
                  size={24}
                  className="text-accent-foreground"
                />
              }
              title="Noch keine Schüler*innen"
              description="Füge Schüler*innen zu dieser Klasse hinzu."
              action={
                <Button onClick={() => setCreateOpen(true)}>
                  Erste*n Schüler*in hinzufügen
                </Button>
              }
            />
          )}
          {students.length > 0 && (
            <>
              {/* Toolbar */}
              <SearchBar
                value={adminSearch}
                onChange={setAdminSearch}
                placeholder="Suchen …"
                className="mb-3"
                right={
                  <Button
                    className="h-auto"
                    onClick={() => setCreateOpen(true)}
                  >
                    <Icon name="add" size={16} />
                    Neue*r Schüler*in
                  </Button>
                }
              />

              <div className="flex items-center justify-end mb-3">
                <SortMenu
                  label="Sortieren"
                  value={sort}
                  options={SCHUELER_SORT_OPTIONS}
                  onChange={setSort}
                />
              </div>

              {/* Admin table */}
              <Table>
                <TableHeader>
                  <TableHead className="w-24">Vorname</TableHead>
                  <TableHead className="w-24">Nachname</TableHead>
                  <TableHead className="w-full">Kategorie</TableHead>
                  <TableHead className="w-28" />
                </TableHeader>

                <TableBody>
                  {sortedStudents.length === 0 && (
                    <TableEmpty colSpan={6}>
                      Keine Schüler*innen gefunden für „{adminSearch}“
                    </TableEmpty>
                  )}
                  {sortedStudents.map((student) => {
                    return (
                      <TableRow key={student.id}>
                        {/* Vorname */}
                        <TableCell>
                          <span className="font-medium truncate block">
                            <Highlight
                              text={student.vorname}
                              query={adminSearch}
                            />
                          </span>
                        </TableCell>

                        {/* Nachname */}
                        <TableCell>
                          <span className="text-muted-foreground truncate block">
                            <Highlight
                              text={student.nachname}
                              query={adminSearch}
                            />
                          </span>
                        </TableCell>

                        {/* Kategorie */}
                        <TableCell>
                          <div className="flex items-center gap-1.5 min-w-0 overflow-hidden">
                            {(() => {
                              const badges: {
                                key: string;
                                node: React.ReactNode;
                              }[] = [];
                              if (student.bvsa)
                                badges.push({
                                  key: "bvsa",
                                  node: (
                                    <Badge
                                      variant="bvsa"
                                      className="font-semibold"
                                    >
                                      bVSA
                                    </Badge>
                                  ),
                                });
                              for (const fachId of student.rilzFachIds ?? []) {
                                const fach = faecher.find(
                                  (f) => f.id === fachId,
                                );
                                if (fach) {
                                  const fc = getFachColor(
                                    fach.id,
                                    faecher.map((f) => f.id),
                                    fach.colorIndex,
                                  );
                                  badges.push({
                                    key: fachId,
                                    node: (
                                      <span
                                        className={cn(
                                          "rounded px-1.5 py-0.5 text-xs font-semibold shrink-0",
                                          fc.bg,
                                          fc.text,
                                        )}
                                      >
                                        RILZ {fach.name}
                                      </span>
                                    ),
                                  });
                                }
                              }
                              if (badges.length === 0) return null;
                              return (
                                <>
                                  {badges.map((b) => (
                                    <span key={b.key} className="contents">
                                      {b.node}
                                    </span>
                                  ))}
                                </>
                              );
                            })()}
                          </div>
                        </TableCell>

                        {/* Actions */}
                        <TableCell align="right">
                          <div className="flex items-center justify-end gap-1">
                            <IconButton
                              onClick={(e) => {
                                e.stopPropagation();
                                openStatistik({ schuelerId: student.id });
                              }}
                              aria-label="Statistik anzeigen"
                              title="Statistik anzeigen"
                            >
                              <Icon name="insights" size={16} />
                            </IconButton>
                            <IconButton
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditStudentId(student.id);
                              }}
                              aria-label="Schüler*in bearbeiten"
                            >
                              <Icon name="edit" size={16} />
                            </IconButton>
                            <IconButton
                              onClick={(e) => {
                                e.stopPropagation();
                                setDeleteStudentId(student.id);
                              }}
                              aria-label="Schüler*in löschen"
                            >
                              <Icon name="delete" size={16} />
                            </IconButton>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </>
          )}
        </>
      )}

      {/* Beurteilung tab */}
      {tab === "beurteilung" && (
        <BeurteilungTab
          key={beurteilungPruefungId ?? "liste"}
          klassId={klassId}
          initialPruefungId={beurteilungPruefungId}
          onOpenStatistik={(p) =>
            openStatistik({ fachId: p.fachId, pruefungId: p.id })
          }
        />
      )}


      {/* Statistik tab */}
      {tab === "statistik" && (
        <KlasseStatistikTab
          key={
            statistikFilter?.schuelerId ??
            statistikFilter?.pruefungId ??
            "klasse"
          }
          klassId={klassId}
          initialSchuelerId={statistikFilter?.schuelerId}
          initialFachId={statistikFilter?.fachId}
          initialPruefungId={statistikFilter?.pruefungId}
        />
      )}

      {/* Einstellungen tab */}
      {tab === "einstellungen" && (
        <GefahrenzoneSettings
          klassName={klasse.name}
          onDelete={() => {
            deleteClass(klassId);
            router.push("/klassen");
          }}
        />
      )}

      {/* Modals */}
      {/* key: Entwurf startet pro Schüler*in neu mit den gespeicherten Werten. */}
      {editStudentId !== null && (
        <SchuelerBearbeitenModal
          key={editStudentId}
          open
          onOpenChange={(v) => {
            if (!v) setEditStudentId(null);
          }}
          studentId={editStudentId}
          students={students}
          faecher={faecher}
          setRilzFach={setRilzFach}
          setBvsa={setBvsa}
          updateStudent={updateStudent}
        />
      )}
      <ConfirmDialog
        open={deleteStudentId !== null}
        onOpenChange={(v) => {
          if (!v) setDeleteStudentId(null);
        }}
        title="Schüler*in löschen?"
        description={
          deleteStudentId
            ? `${fullName(students.find((s) => s.id === deleteStudentId)!)} wird unwiderruflich gelöscht.`
            : ""
        }
        confirmLabel="Löschen"
        onConfirm={() => {
          if (deleteStudentId) deleteStudent(deleteStudentId);
          setDeleteStudentId(null);
        }}
      />
      <SchuelerFormModal
        open={createOpen}
        onOpenChange={setCreateOpen}
        faecher={faecher}
        onSubmit={(vorname, nachname, patch) =>
          createStudent(klassId, vorname, nachname, patch)
        }
      />
    </div>
  );
};

export default function Page() {
  return (
    <Suspense fallback={null}>
      <KlasseDetailPage />
    </Suspense>
  );
}
