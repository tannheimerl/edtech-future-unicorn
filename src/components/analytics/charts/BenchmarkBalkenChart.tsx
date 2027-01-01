"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChartTooltip } from "@/components/analytics/charts/ChartTooltip";
import {
  AXIS_TICK,
  CHART_COLORS,
  pctTick,
} from "@/components/analytics/charts/chartTheme";

export type BenchmarkDatum = {
  id: string;
  label: string;
  kind: number | null;
  schnitt: number | null;
};

const ROW_HEIGHT = 56;

/**
 * Horizontale Balken: Kind (primary) neben dem Klassenschnitt (gedämpft).
 * `ohneSchnitt` (RILZ): nur die Balken des Kindes.
 */
export const BenchmarkBalkenChart = ({
  data,
  kindLabel,
  ohneSchnitt = false,
}: {
  data: BenchmarkDatum[];
  kindLabel: string;
  ohneSchnitt?: boolean;
}) => (
  <ResponsiveContainer width="100%" height={data.length * ROW_HEIGHT + 56}>
    <BarChart
      data={data}
      layout="vertical"
      barGap={2}
      margin={{ top: 0, right: 16, bottom: 0, left: 0 }}
    >
      <CartesianGrid horizontal={false} stroke={CHART_COLORS.grid} />
      <XAxis
        type="number"
        domain={[0, 100]}
        ticks={[0, 25, 50, 75, 100]}
        tick={AXIS_TICK}
        tickFormatter={pctTick}
        tickLine={false}
        axisLine={false}
      />
      <YAxis
        type="category"
        dataKey="label"
        width={144}
        tick={AXIS_TICK}
        tickLine={false}
        axisLine={false}
      />
      <Tooltip
        cursor={{ fill: "var(--color-muted)", opacity: 0.5 }}
        content={(p) => <ChartTooltip {...p} />}
      />
      <Legend
        verticalAlign="top"
        align="right"
        height={32}
        iconType="circle"
        iconSize={8}
        wrapperStyle={{ fontSize: 12 }}
      />
      <Bar
        dataKey="kind"
        name={kindLabel}
        fill={CHART_COLORS.primary}
        radius={[0, 4, 4, 0]}
        barSize={16}
      />
      {!ohneSchnitt && (
        <Bar
          dataKey="schnitt"
          name="Klassenschnitt"
          fill={CHART_COLORS.benchmark}
          fillOpacity={0.45}
          radius={[0, 4, 4, 0]}
          barSize={16}
        />
      )}
    </BarChart>
  </ResponsiveContainer>
);
