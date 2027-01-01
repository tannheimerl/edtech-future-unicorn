"use client";

import { cn } from "@/lib/utils";

type Props = {
  label: string;
  value: string | number;
  valueClass?: string;
  /** Mit `onClick` wird die Kennzahl zum Filter-Button. */
  onClick?: () => void;
  title?: string;
  disabled?: boolean;
};

// Kleine, flache Kennzahl über der Lernkontrollen-Liste — bewusst unauffällig,
// der Fokus liegt auf der Liste darunter. Label links, Wert rechts, damit
// alle Kennzahlen einer Reihe gleich hoch und bündig sind.
export const PruefungKennzahl = ({
  label,
  value,
  valueClass,
  onClick,
  title,
  disabled,
}: Props) => {
  const className = cn(
    "flex h-full w-full items-center justify-between gap-3 rounded-md border border-border bg-background px-3 py-2 text-left",
    onClick &&
      "transition-colors hover:bg-accent/20 disabled:pointer-events-none cursor-pointer",
  );
  const content = (
    <>
      <span className="truncate text-xs text-muted-foreground">{label}</span>
      <span
        className={cn(
          "shrink-0 text-sm font-semibold tabular-nums",
          valueClass ?? "text-foreground",
        )}
      >
        {value}
      </span>
    </>
  );

  return onClick ? (
    <button
      type="button"
      className={className}
      onClick={onClick}
      title={title}
      disabled={disabled}
    >
      {content}
    </button>
  ) : (
    <div className={className} title={title}>
      {content}
    </div>
  );
};
