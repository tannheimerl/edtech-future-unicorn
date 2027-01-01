"use client";

import { useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/shared/Modal";
import { SectionBlock } from "@/components/shared/SectionBlock";
import { useData } from "@/contexts/DataContext";
import {
  BERICHT_ICON_SETS,
  isFilledSymbol,
  loadPresetIcon,
  normalizeIconImage,
} from "@/lib/berichtIcons";
import type { BerichtIconOption } from "@/lib/berichtIcons";
import { toast } from "@/lib/toast";
import { generateBerichtWordTemplateBlob } from "@/lib/berichtWordTemplate";
import { triggerDownload } from "@/lib/berichtUtils";
import { cn } from "@/lib/utils";
import { STATUS_LABELS } from "@/types/domain";
import type { BerichtIcon, BewertungStatus } from "@/types/domain";

// Reihenfolge wie im Bericht: von links nach rechts durch die Statusspalten.
const STATUS_ORDER: BewertungStatus[] = [
  "not_reached",
  "partially_reached",
  "reached",
];

const STATUS_HINTS: Record<BewertungStatus, string> = {
  not_reached: "Spalte «noch nicht erreicht» in beiden Tabellen",
  partially_reached: "Spalte «teilweise erreicht», nur bei anspruchsvollen Lernzielen",
  reached: "Spalte «erreicht» in beiden Tabellen",
};

/** Zeigt ein konfiguriertes Icon so, wie es im Bericht erscheint. */
const IconPreview = ({
  icon,
  size = 24,
}: {
  icon: BerichtIcon;
  size?: number;
}) =>
  icon.kind === "image" ? (
    // Data-URL aus der lokalen DB; next/image kann hier weder optimieren noch ausliefern.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={icon.dataUrl}
      alt=""
      className="object-contain"
      style={{ width: size, height: size }}
    />
  ) : (
    <Icon
      name={icon.name}
      size={size}
      fill={isFilledSymbol(icon.name)}
      className="text-primary"
    />
  );

/** Kachel-Inhalt im Picker: Symbol per <Icon>, Preset als Originalbild. */
const OptionPreview = ({ option }: { option: BerichtIconOption }) =>
  option.kind === "symbol" ? (
    <Icon name={option.name} size={24} fill={isFilledSymbol(option.name)} />
  ) : (
    // Statisches Asset aus public/; next/image ist im Tauri-Export nicht nutzbar.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={option.src} alt={option.label} className="size-6 object-contain" />
  );

export const BerichtIconSettings = () => {
  const { berichtIcons, setBerichtIcon, resetBerichtIcon } = useData();
  const [pickerStatus, setPickerStatus] = useState<BewertungStatus | null>(null);
  const [uploadStatus, setUploadStatus] = useState<BewertungStatus | null>(null);
  const [isGeneratingTemplate, setIsGeneratingTemplate] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const openUpload = (status: BewertungStatus) => {
    setUploadStatus(status);
    fileInputRef.current?.click();
  };

  const handleFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    // Zurücksetzen, damit dieselbe Datei erneut gewählt werden kann.
    e.target.value = "";
    if (!file || !uploadStatus) return;
    try {
      setBerichtIcon(uploadStatus, await normalizeIconImage(file));
      toast.success("Bild übernommen.");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Bild konnte nicht gelesen werden.",
      );
    } finally {
      setUploadStatus(null);
    }
  };

  const activeIcon = pickerStatus ? berichtIcons[pickerStatus] : null;

  const applyOption = async (status: BewertungStatus, option: BerichtIconOption) => {
    if (option.kind === "symbol") {
      setBerichtIcon(status, { kind: "symbol", name: option.name });
      return;
    }
    try {
      setBerichtIcon(status, await loadPresetIcon(option.src));
    } catch {
      toast.error(`Bild «${option.label}» konnte nicht geladen werden.`);
    }
  };

  const handleWordTemplateDownload = async () => {
    setIsGeneratingTemplate(true);
    try {
      const blob = await generateBerichtWordTemplateBlob(berichtIcons);
      // Auf den Speichern-Dialog warten: sonst endet der Ladezustand zu früh und
      // ein Fehler beim Schreiben bliebe unbemerkt. Abbrechen bleibt still.
      if (await triggerDownload(blob, "Bericht_Vorlage.docx")) toast.success("Word-Vorlage gespeichert.");
    } catch (err) {
      console.error("Word-Vorlage fehlgeschlagen:", err);
      toast.error("Die Word-Vorlage konnte nicht erstellt oder gespeichert werden.");
    } finally {
      setIsGeneratingTemplate(false);
    }
  };

  return (
    <SectionBlock
      title="Icons im Bericht"
      description="Legt fest, welches Zeichen im Spaltenkopf der Lernziel-Tabellen für einen Status steht — in der PDF-Vorschau, im Export und in der Word-Vorlage. Die Word-Vorlage ist für Berichte gedacht, die du von Hand in Word ausfüllst."
      className="mb-6"
      action={
        <Button
          variant="secondary"
          onClick={handleWordTemplateDownload}
          disabled={isGeneratingTemplate}
        >
          <Icon
            name={isGeneratingTemplate ? "progress_activity" : "description"}
            size={16}
            className={isGeneratingTemplate ? "animate-spin" : undefined}
          />
          {isGeneratingTemplate ? "Wird erstellt…" : "Word-Vorlage herunterladen"}
        </Button>
      }
    >
      <ul className="divide-y divide-border">
        {STATUS_ORDER.map((status) => (
          <li key={status} className="flex items-center gap-4 py-3 px-2">
            <div className="flex size-8 shrink-0 items-center justify-center">
              <IconPreview icon={berichtIcons[status]} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-medium">{STATUS_LABELS[status]}</p>
              <p className="text-xs text-muted-foreground">
                {STATUS_HINTS[status]}
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap justify-end gap-2">
              <Button variant="secondary" onClick={() => setPickerStatus(status)}>
                Icon wählen
              </Button>
              <Button variant="secondary" onClick={() => openUpload(status)}>
                Bild hochladen
              </Button>
              <Button variant="secondary" onClick={() => resetBerichtIcon(status)}>
                Zurücksetzen
              </Button>
            </div>
          </li>
        ))}
      </ul>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg"
        className="hidden"
        onChange={handleFileChange}
      />

      <Modal
        open={pickerStatus !== null}
        onOpenChange={(open) => { if (!open) setPickerStatus(null) }}
        title={pickerStatus ? `Icon für «${STATUS_LABELS[pickerStatus]}»` : ""}
        description="Jede Reihe zeigt nicht erreicht → teilweise → erreicht. Ein Klick auf ein Symbol setzt nur diesen Status, «Set übernehmen» alle drei."
        size="lg"
      >
        <div className="divide-y divide-border">
          {BERICHT_ICON_SETS.map((set) => (
            <div key={set.name} className="flex flex-wrap items-center gap-x-2 gap-y-1 py-1">
              <p className="w-12 shrink-0 text-sm font-medium">{set.name}</p>
              <div className="flex gap-1">
                {STATUS_ORDER.map((status) => {
                  const option = set.icons[status];
                  const isActive =
                    status === pickerStatus &&
                    option.kind === "symbol" &&
                    activeIcon?.kind === "symbol" &&
                    activeIcon.name === option.name;
                  return (
                    <button
                      key={status}
                      title={`${option.kind === "symbol" ? option.name : option.label} – ${STATUS_LABELS[status]}`}
                      onClick={() => {
                        if (pickerStatus) applyOption(pickerStatus, option);
                        setPickerStatus(null);
                      }}
                      className={cn(
                        "flex size-6 items-center justify-center rounded-lg border transition-colors hover:cursor-pointer",
                        isActive
                          ? "border-primary bg-primary/10 text-primary"
                          : status === pickerStatus
                            ? "border-primary/40 text-foreground/80 hover:bg-muted"
                            : "border-border text-foreground/50 hover:bg-muted",
                      )}
                    >
                      <OptionPreview option={option} />
                    </button>
                  );
                })}
              </div>
              <Button
                variant="secondary"
                className="ml-auto"
                onClick={() => {
                  for (const status of STATUS_ORDER) applyOption(status, set.icons[status]);
                  setPickerStatus(null);
                }}
              >
                Set übernehmen
              </Button>
            </div>
          ))}
        </div>
      </Modal>
    </SectionBlock>
  );
};
