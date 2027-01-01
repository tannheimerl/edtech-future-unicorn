"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/Icon";
import {
  generateElterngespraechPdfBlob,
  sanitizeFilename,
  triggerDownload,
} from "@/lib/berichtUtils";
import { formatDateCH, todayISO } from "@/lib/dates";
import { toast } from "@/lib/toast";
import { fullName } from "@/lib/utils";
import type { ElterngespraechDaten } from "@/lib/elterngespraech";
import type { Schueler } from "@/types/domain";

/** Exportiert das Schüler*innen-Dashboard (gleiche Daten) als PDF fürs Elterngespräch. */
export const ElterngespraechPdfButton = ({
  student,
  klasseName,
  auswahl,
  daten,
}: {
  student: Schueler;
  klasseName: string;
  /** Beschreibung der aktiven Filter, z. B. "Mathematik · G + A". */
  auswahl: string;
  daten: ElterngespraechDaten;
}) => {
  const [exporting, setExporting] = useState(false);

  const exportPdf = async () => {
    const name = fullName(student);
    setExporting(true);
    try {
      const blob = await generateElterngespraechPdfBlob({
        schuelerName: name,
        klasseName,
        datum: formatDateCH(todayISO()),
        auswahl,
        daten,
      });
      const saved = await triggerDownload(
        blob,
        `Elterngespraech_${sanitizeFilename(name)}_${todayISO()}.pdf`,
      );
      if (saved) toast.success("PDF gespeichert.");
    } catch (err) {
      console.error(err);
      toast.error("PDF konnte nicht erstellt werden.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <Button onClick={exportPdf} disabled={exporting} className="h-4 px-2 text-xs">
      <Icon name="picture_as_pdf" size={16} />
      {exporting ? "Wird erstellt…" : "PDF für Elterngespräch"}
    </Button>
  );
};
