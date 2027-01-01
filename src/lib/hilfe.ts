import { openUrl } from "@tauri-apps/plugin-opener";

/** Öffentliche Notion-Seite der Anleitung. Einzige Stelle mit der URL. */
export const HILFE_URL =
  "https://political-monitor-82b.notion.site/Lezio-445b304ea0ee804abdd2f49fb7655c87";

/** Öffnet die Hilfe im Standardbrowser. */
export const openHilfe = async (): Promise<void> => {
  try {
    await openUrl(HILFE_URL);
  } catch {
    // Plain `next dev` im Browser: kein Tauri-Runtime vorhanden.
    window.open(HILFE_URL, "_blank", "noopener");
  }
};
