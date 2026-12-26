import type { TrackStatus } from "@/lib/domain-constants";

// SVG resolves the variables on every theme change, including after hydration.
const palette = {
  primary: "var(--chart-1)",
  success: "var(--chart-2)",
  warning: "var(--chart-3)",
  purple: "var(--chart-4)",
  danger: "var(--chart-5)",
  cyan: "var(--chart-6)",
  pink: "var(--chart-7)",
  orange: "var(--chart-8)",
  grid: "var(--border)",
  axis: "var(--muted-foreground)",
  cursor: "var(--muted)",
};

export type ChartPalette = typeof palette;

export function getChartPalette(): ChartPalette {
  return palette;
}

const statusColors: Record<TrackStatus, keyof ChartPalette> = {
  UNLEARNT: "axis",
  INTENSIVE: "primary",
  ANALYSIS: "warning",
  SHADOWING: "purple",
  SPEED_SHADOWING: "pink",
  PARAPHRASE: "cyan",
  LEARNT: "success",
};

export function getStatusColor(status: TrackStatus, colors = palette): string {
  return colors[statusColors[status]] ?? colors.axis;
}
