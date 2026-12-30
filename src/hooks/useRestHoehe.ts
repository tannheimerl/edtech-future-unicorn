"use client";

import { useCallback, useState } from "react";

/** Abstand zum unteren Fensterrand (entspricht dem `py-3` des page-container). */
const BOTTOM_GAP = 24;
/** Darunter wird nicht weiter gestaucht — die Seite darf dann scrollen. */
export const MIN_REST_HOEHE = 520;

/**
 * Misst die Höhe vom oberen Rand des Elements bis zum unteren Fensterrand
 * (bei Scroll-Position 0), damit ein Bereich genau den Bildschirm füllt.
 * Callback-Ref statt Effect: gemessen wird beim Einhängen und bei jeder
 * Grössenänderung von Fenster bzw. Seite.
 */
export const useRestHoehe = () => {
  const [hoehe, setHoehe] = useState<number | null>(null);

  const ref = useCallback((el: HTMLElement | null) => {
    if (!el) return;
    const messen = () => {
      const top = el.getBoundingClientRect().top + window.scrollY;
      setHoehe(
        Math.max(
          MIN_REST_HOEHE,
          Math.floor(window.innerHeight - top - BOTTOM_GAP),
        ),
      );
    };
    messen();
    window.addEventListener("resize", messen);
    const observer = new ResizeObserver(messen);
    observer.observe(document.body);
    return () => {
      window.removeEventListener("resize", messen);
      observer.disconnect();
    };
  }, []);

  return [ref, hoehe] as const;
};
