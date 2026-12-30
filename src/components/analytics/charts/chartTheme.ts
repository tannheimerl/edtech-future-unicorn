// Gemeinsame Recharts-Defaults der Statistik-Dashboards. Farben sind
// CSS-Variablen der Design-Tokens, damit Light/Dark Mode automatisch passt.

export const CHART_COLORS = {
  primary: "var(--color-primary)",
  benchmark: "var(--color-muted-foreground)",
  reached: "var(--color-status-reached)",
  partial: "var(--color-status-partial)",
  notReached: "var(--color-status-not-reached)",
  offen: "var(--color-status-none-soft)",
  grid: "var(--color-border)",
  text: "var(--color-muted-foreground)",
} as const;

/** Farbe für einen Erreichungs-% (gleiche 75/25-Schwellen wie `scoreColor`). */
export const scoreFill = (pct: number): string =>
  pct >= 75
    ? CHART_COLORS.reached
    : pct >= 25
      ? CHART_COLORS.partial
      : CHART_COLORS.notReached;

/** Achsen-Ticks: 12px = kleinste erlaubte Schriftgrösse. */
export const AXIS_TICK = { fontSize: 12, fill: CHART_COLORS.text } as const;

export const pctTick = (v: number) => `${v} %`;
