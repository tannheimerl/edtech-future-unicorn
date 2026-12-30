"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/shared/Modal";
import { SchuelerFields } from "@/components/klassen/SchuelerFields";
import type { Schueler, Fach } from "@/types/domain";

// Bearbeitet einen lokalen Entwurf: erst „Speichern“ schreibt Namen, bVSA und
// RILZ-Fächer, „Abbrechen“ verwirft alles. RILZ wirkt auf die Klassenstatistik,
// ein versehentlicher Klick darf darum nicht sofort gespeichert sein.
// Der Aufrufer mountet den Dialog pro Schüler*in neu (`key`), damit der
// Entwurf ohne Reset-Effect mit den aktuellen Werten startet.
export const SchuelerBearbeitenModal = ({
  open,
  onOpenChange,
  studentId,
  students,
  faecher,
  setRilzFach,
  setBvsa,
  updateStudent,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  studentId: string | null;
  students: Schueler[];
  faecher: Fach[];
  setRilzFach: (studentId: string, fachId: string, enabled: boolean) => void;
  setBvsa: (studentId: string, enabled: boolean) => void;
  updateStudent: (
    id: string,
    patch: Partial<Pick<Schueler, "vorname" | "nachname">>,
  ) => void;
}) => {
  const student = students.find((s) => s.id === studentId);
  const [vorname, setVorname] = useState(student?.vorname ?? "");
  const [nachname, setNachname] = useState(student?.nachname ?? "");
  const [bvsa, setBvsaEntwurf] = useState(!!student?.bvsa);
  const [rilzFachIds, setRilzFachIds] = useState<string[]>(student?.rilzFachIds ?? []);

  if (!student) return null;

  const handleSave = () => {
    if (vorname.trim() || nachname.trim()) {
      updateStudent(student.id, {
        vorname: vorname.trim(),
        nachname: nachname.trim(),
      });
    }
    if (bvsa !== !!student.bvsa) setBvsa(student.id, bvsa);
    const vorher = student.rilzFachIds ?? [];
    for (const fachId of rilzFachIds) {
      if (!vorher.includes(fachId)) setRilzFach(student.id, fachId, true);
    }
    for (const fachId of vorher) {
      if (!rilzFachIds.includes(fachId)) setRilzFach(student.id, fachId, false);
    }
    onOpenChange(false);
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Schüler*in bearbeiten"
      size="md"
      footer={
        <div className="flex items-center justify-between w-full gap-2">
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => onOpenChange(false)}>
              Abbrechen
            </Button>
            <Button onClick={handleSave}>Speichern</Button>
          </div>
        </div>
      }
    >
      <SchuelerFields
        vorname={vorname}
        nachname={nachname}
        onVornameChange={setVorname}
        onNachnameChange={setNachname}
        bvsa={bvsa}
        onBvsaChange={setBvsaEntwurf}
        rilzFachIds={rilzFachIds}
        onRilzFachToggle={(fachId, enabled) =>
          setRilzFachIds((prev) =>
            enabled
              ? prev.includes(fachId) ? prev : [...prev, fachId]
              : prev.filter((id) => id !== fachId),
          )
        }
        faecher={faecher}
        onEnter={handleSave}
      />
    </Modal>
  );
};
