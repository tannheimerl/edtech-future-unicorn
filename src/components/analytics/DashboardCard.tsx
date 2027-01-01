"use client";

import type { ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { cn } from "@/lib/utils";

/**
 * Karte für eine Kachel des Statistik-Dashboards (Titel + Inhalt). Mit
 * `fill` füllt der Inhalt die Kartenhöhe; `scroll` lässt zu langen Inhalt
 * innerhalb der Karte scrollen (die Seite bleibt stehen).
 */
export const DashboardCard = ({
  title,
  hint,
  fill = false,
  scroll = false,
  footer,
  action,
  className,
  children,
}: {
  title: string;
  hint?: string;
  fill?: boolean;
  scroll?: boolean;
  footer?: ReactNode;
  /** Rechts neben dem Titel, z. B. ein "Alle …"-Link. */
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) => (
  <section
    className={cn(
      "min-w-0 rounded-2xl border border-border bg-card p-4",
      fill && "flex min-h-0 flex-col",
      className,
    )}
  >
    <header className="mb-2 shrink-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </header>
    {fill ? (
      <div
        className={cn(
          "min-h-0 flex-1",
          // -mx-1/px-1: Platz für den Hover-Rand klickbarer Listenzeilen,
          // ohne dass der Container seitwärts scrollt.
          scroll &&
            "-mx-1 overflow-x-hidden overflow-y-auto px-1 [scrollbar-width:thin]",
        )}
      >
        {children}
      </div>
    ) : (
      children
    )}
    {footer && <div className="mt-2 shrink-0">{footer}</div>}
  </section>
);

/** Fusszeilen-Link einer Dashboard-Karte, z. B. "Alle Lernziele →". */
export const DashboardMehrLink = ({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) => (
  <button
    type="button"
    onClick={onClick}
    className="flex items-center gap-0.5 rounded-sm text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
  >
    {label}
    <Icon name="arrow_forward" size={16} />
  </button>
);
