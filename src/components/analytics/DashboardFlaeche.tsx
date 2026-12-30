"use client";

import type { CSSProperties, ReactNode } from "react";
import { useRestHoehe } from "@/hooks/useRestHoehe";
import { cn } from "@/lib/utils";

/**
 * Rahmen eines Statistik-Dashboards: füllt ab `lg` genau die Höhe bis zum
 * unteren Fensterrand (kein Seiten-Scroll). Kinder mit `flex-1 min-h-0`
 * teilen sich den Platz; darunter wird normal gestapelt. Mit `wachsen` ist
 * die Fensterhöhe nur die Mindesthöhe: passt der Inhalt nicht hinein, wird
 * die Fläche höher und die Seite scrollt.
 */
export const DashboardFlaeche = ({
  wachsen = false,
  children,
}: {
  wachsen?: boolean;
  children: ReactNode;
}) => {
  const [ref, hoehe] = useRestHoehe();
  return (
    <div
      ref={ref}
      className={cn(
        "flex flex-col gap-2",
        wachsen ? "lg:min-h-(--rest-h)" : "lg:h-(--rest-h)",
      )}
      style={
        hoehe == null
          ? undefined
          : ({ "--rest-h": `${hoehe}px` } as CSSProperties)
      }
    >
      {children}
    </div>
  );
};
