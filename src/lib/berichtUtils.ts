import { createElement } from "react";
import type { DocumentProps } from "@react-pdf/renderer";
import type { ReactElement } from "react";
import type { SchuelerBerichtPDFProps } from "@/components/berichte/SchuelerBerichtPDF";
import type { ElterngespraechPDFProps } from "@/components/berichte/ElterngespraechPDF";
import type { BerichtIcons, Fach, Klasse, Lernziel, Pruefung, Schueler } from "@/types/domain";
import { DEFAULT_BERICHT_ICONS } from "@/types/domain";
import { formatDateCH } from "@/lib/dates";
import { fullName } from "@/lib/utils";
import { pruefungBerichtStatus } from "@/lib/versuche";
import {
  resolveBerichtIcons,
  type ResolvedBerichtIcons,
} from "@/lib/berichtIcons";
import { saveBlobToDisk } from "@/lib/tauriFile";

/**
 * Inhalt eines Elternberichts — für Vorschau und Download derselbe, damit die
 * Vorschau genau zeigt, was heruntergeladen wird (Datum = Datum der Prüfung).
 */
export const buildSchuelerBerichtProps = ({
  student,
  klasse,
  fach,
  pruefung,
  lernziele,
  kommentar,
}: {
  student: Schueler;
  klasse: Pick<Klasse, "name">;
  fach: Pick<Fach, "name">;
  pruefung: Pick<Pruefung, "id" | "name" | "datum" | "schuelerIds">;
  lernziele: Lernziel[];
  kommentar: string;
}): SchuelerBerichtPDFProps => ({
  studentName: fullName(student),
  klassenName: klasse.name,
  fachName: fach.name,
  themaName: pruefung.name,
  date: pruefung.datum
    ? formatDateCH(pruefung.datum, { day: "numeric", month: "long", year: "numeric" })
    : "",
  lernziele: lernziele.map((lz) => ({
    label: lz.label,
    kategorie: lz.kategorie,
    status: pruefungBerichtStatus(student, pruefung, lz.id),
  })),
  kommentar: kommentar.trim() ? kommentar : undefined,
});

/**
 * Macht Dateinamen innerhalb eines Stapels eindeutig (zwei „Anna Müller“ →
 * „…Anna_Müller….pdf“ und „…Anna_Müller…_2.pdf“). Windows unterscheidet keine
 * Gross-/Kleinschreibung, darum auch hier nicht.
 */
export const eindeutigeDateinamen = (namen: string[]): string[] => {
  const vergeben = new Set<string>();
  return namen.map((name) => {
    const punkt = name.lastIndexOf(".");
    const stamm = punkt > 0 ? name.slice(0, punkt) : name;
    const endung = punkt > 0 ? name.slice(punkt) : "";
    let kandidat = name;
    for (let n = 2; vergeben.has(kandidat.toLowerCase()); n++) kandidat = `${stamm}_${n}${endung}`;
    vergeben.add(kandidat.toLowerCase());
    return kandidat;
  });
};

// Die `*WithResolved`-Varianten nehmen bereits gerasterte Icons entgegen,
// damit downloadBerichte für einen ganzen Stapel nur einmal rastern muss statt
// einmal pro Schüler/in. Die exportierten Funktionen darunter erledigen das
// Auflösen selbst und bleiben für Einzelaufrufe bequem.
const renderSingle = async (
  props: SchuelerBerichtPDFProps,
  statusIcons: ResolvedBerichtIcons,
): Promise<Blob> => {
  const [{ pdf }, { SchuelerBerichtPDF }] = await Promise.all([
    import("@react-pdf/renderer"),
    import("@/components/berichte/SchuelerBerichtPDF"),
  ]);
  const el = createElement(SchuelerBerichtPDF, {
    ...props,
    statusIcons,
  }) as unknown as ReactElement<DocumentProps>;
  return pdf(el).toBlob();
};

const renderCombined = async (
  berichte: SchuelerBerichtPDFProps[],
  statusIcons: ResolvedBerichtIcons,
): Promise<Blob> => {
  const [{ pdf }, { GesamtBerichtPDF }] = await Promise.all([
    import("@react-pdf/renderer"),
    import("@/components/berichte/SchuelerBerichtPDF"),
  ]);
  const el = createElement(GesamtBerichtPDF, {
    berichte,
    statusIcons,
  }) as unknown as ReactElement<DocumentProps>;
  return pdf(el).toBlob();
};

export const generatePdfBlob = async (
  props: SchuelerBerichtPDFProps,
  icons: BerichtIcons = DEFAULT_BERICHT_ICONS,
): Promise<Blob> => renderSingle(props, await resolveBerichtIcons(icons));

// Ein einzelnes PDF mit allen übergebenen Berichten, je Schüler/in eigene Seite(n).
export const generateCombinedPdfBlob = async (
  berichte: SchuelerBerichtPDFProps[],
  icons: BerichtIcons = DEFAULT_BERICHT_ICONS,
): Promise<Blob> => renderCombined(berichte, await resolveBerichtIcons(icons));

// PDF für das Elterngespräch (Statistik-Dashboard einer Schülerin / eines Schülers).
export const generateElterngespraechPdfBlob = async (
  props: ElterngespraechPDFProps,
): Promise<Blob> => {
  const [{ pdf }, { ElterngespraechPDF }] = await Promise.all([
    import("@react-pdf/renderer"),
    import("@/components/berichte/ElterngespraechPDF"),
  ]);
  const el = createElement(
    ElterngespraechPDF,
    props,
  ) as unknown as ReactElement<DocumentProps>;
  return pdf(el).toBlob();
};

const renderCombinedElterngespraeche = async (
  berichte: ElterngespraechPDFProps[],
): Promise<Blob> => {
  const [{ pdf }, { GesamtElterngespraechPDF }] = await Promise.all([
    import("@react-pdf/renderer"),
    import("@/components/berichte/ElterngespraechPDF"),
  ]);
  const el = createElement(GesamtElterngespraechPDF, {
    berichte,
  }) as unknown as ReactElement<DocumentProps>;
  return pdf(el).toBlob();
};

// Unterordner für die Einzel-PDFs im ZIP, wenn ein Gesamt-PDF mitgeliefert wird.
const EINZELBERICHTE_FOLDER = "Einzelberichte";

export const downloadZip = async (
  entries: Array<{ filename: string; blob: Blob }>,
  zipName: string,
  combined?: { filename: string; blob: Blob },
  folderName: string = EINZELBERICHTE_FOLDER,
): Promise<string | null> => {
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();
  if (combined) {
    // Gesamt-PDF sichtbar auf oberster Ebene, Einzel-PDFs sauber in einem Unterordner.
    zip.file(combined.filename, combined.blob);
    const folder = zip.folder(folderName)!;
    for (const { filename, blob } of entries) {
      folder.file(filename, blob);
    }
  } else {
    for (const { filename, blob } of entries) {
      zip.file(filename, blob);
    }
  }
  const zipBlob = await zip.generateAsync({
    type: "blob",
    compression: "DEFLATE",
  });
  return triggerDownload(zipBlob, zipName);
};

// Gibt den gewählten Zielpfad zurück bzw. null, wenn der Speichern-Dialog
// abgebrochen wurde — Aufrufer sollen einen Abbruch nicht als Erfolg werten.
export const triggerDownload = async (
  blob: Blob,
  filename: string,
): Promise<string | null> => {
  const extension = filename.includes(".")
    ? filename.split(".").pop()
    : undefined;
  return saveBlobToDisk(
    blob,
    filename,
    extension
      ? [{ name: extension.toUpperCase(), extensions: [extension] }]
      : undefined,
  );
};

const VERBOTEN_IN_DATEINAMEN = '\\/:*?"<>|';

// Entfernt, was unter Windows in Dateinamen verboten ist (inkl. Steuerzeichen
// und Punkt/Leerzeichen am Ende); Leerzeichen im Namen bleiben.
export const bereinigeDateiname = (name: string): string =>
  [...name]
    .filter((c) => c.charCodeAt(0) >= 32 && !VERBOTEN_IN_DATEINAMEN.includes(c))
    .join("")
    .trim()
    .replace(/[. ]+$/, "");

// Entfernt Pfad-/Sonderzeichen aus Namensbestandteilen (Schüler- und
// Themennamen sind Freitext) und ersetzt Whitespace durch Unterstriche.
export const sanitizeFilename = (name: string): string =>
  bereinigeDateiname(name).replace(/\s+/g, "_");

/**
 * Erzeugt einen Stapel PDFs und lädt ihn in genau einem Speichern-Dialog
 * herunter: bei einer/einem Schüler/in das einzelne PDF direkt, sonst ein ZIP
 * mit dem Gesamt-PDF zuoberst und den Einzel-PDFs in einem Unterordner.
 * Gibt den gewählten Speicherort zurück, `null` bei Abbruch des Dialogs.
 */
const downloadStapel = async <P,>(
  items: Array<{ filename: string; props: P }>,
  renderOne: (props: P) => Promise<Blob>,
  renderAll: (props: P[]) => Promise<Blob>,
  zipName: string,
  combinedFilename: string,
  folderName?: string,
): Promise<string | null> => {
  if (items.length === 0) return null;
  // Gleiche Namen (z. B. zwei „Anna Müller“) würden sich im ZIP überschreiben.
  const filenames = eindeutigeDateinamen(items.map(({ filename }) => filename));
  // Bei einer/einem Schüler/in wäre das Gesamt-PDF eine Kopie des
  // Einzel-PDFs — dann lohnt sich weder der Umweg über ein ZIP noch die
  // zweite Rendering-Runde.
  const withCombined = items.length > 1;
  const [entries, combinedBlob] = await Promise.all([
    Promise.all(
      items.map(async ({ props }, i) => ({
        filename: filenames[i],
        blob: await renderOne(props),
      })),
    ),
    withCombined ? renderAll(items.map(({ props }) => props)) : null,
  ]);
  if (!combinedBlob) {
    return triggerDownload(entries[0].blob, entries[0].filename);
  }
  return downloadZip(
    entries,
    zipName,
    { filename: combinedFilename, blob: combinedBlob },
    folderName,
  );
};

/** Berichte einer Lernkontrolle (siehe `downloadStapel`). */
export const downloadBerichte = async (
  berichte: Array<{ filename: string; props: SchuelerBerichtPDFProps }>,
  zipName: string,
  combinedFilename: string,
  icons: BerichtIcons = DEFAULT_BERICHT_ICONS,
): Promise<string | null> => {
  if (berichte.length === 0) return null;
  // Einmal rastern für den ganzen Stapel; die Data-URLs leben nur bis zum Ende
  // dieser Funktion und werden nirgends gespeichert.
  const statusIcons = await resolveBerichtIcons(icons);
  return downloadStapel(
    berichte,
    (props) => renderSingle(props, statusIcons),
    (all) => renderCombined(all, statusIcons),
    zipName,
    combinedFilename,
  );
};

/** Elterngespräch-Dokumente mehrerer Kinder (siehe `downloadStapel`). */
export const downloadElterngespraeche = (
  berichte: Array<{ filename: string; props: ElterngespraechPDFProps }>,
  zipName: string,
  combinedFilename: string,
): Promise<string | null> =>
  downloadStapel(
    berichte,
    generateElterngespraechPdfBlob,
    renderCombinedElterngespraeche,
    zipName,
    combinedFilename,
    "Einzeldokumente",
  );
