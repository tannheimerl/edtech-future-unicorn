"use client";

/** Ein Eintrag des Recharts-Tooltip-Payloads (nur die Felder, die wir lesen). */
type Entry = {
  name?: string | number;
  value?: unknown;
  color?: string;
  payload?: { tooltip?: string };
};

/**
 * Tooltip im Stil der App-Popovers. Optional liefert der Datenpunkt einen
 * `tooltip`-Text (z. B. den Rechenweg aus `pctFormel`).
 */
export const ChartTooltip = ({
  active,
  payload,
  label,
  unit = " %",
}: {
  active?: boolean;
  payload?: ReadonlyArray<Entry>;
  label?: string | number;
  unit?: string;
}) => {
  if (!active || !payload || payload.length === 0) return null;
  const hint = payload[0]?.payload?.tooltip;
  return (
    <div className="rounded-md border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      {label !== undefined && label !== "" && (
        <p className="mb-1 font-medium">{label}</p>
      )}
      {payload.map((e, i) => (
        <p key={i} className="flex items-center gap-1.5 tabular-nums">
          <span
            className="size-2 shrink-0 rounded-full"
            style={{ backgroundColor: e.color }}
          />
          <span className="text-muted-foreground">{e.name}:</span>
          <span className="font-medium">
            {e.value === null || e.value === undefined
              ? "–"
              : `${String(e.value)}${unit}`}
          </span>
        </p>
      ))}
      {hint && <p className="mt-1 text-muted-foreground">{hint}</p>}
    </div>
  );
};
