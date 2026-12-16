/**
 * Chart constants for SVG code: the TS mirror of the --chart-* tokens in
 * app/globals.css and the rules in app/design/charts.css. Values are CSS
 * variable references, never literals, so both themes follow the tokens.
 */
export const CHART = {
  measured: "var(--chart-measured)",
  predicted: "var(--chart-predicted)",
  band: "var(--chart-band)",
  reference: "var(--chart-reference)",
  grid: "var(--chart-grid)",
  axis: "var(--edge-strong)",
  categorical: ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)", "var(--chart-6)"],
  sequential: ["var(--chart-seq-1)", "var(--chart-seq-2)", "var(--chart-seq-3)", "var(--chart-seq-4)", "var(--chart-seq-5)"],
} as const;

/** Stroke widths and mark sizes, in px. */
export const CHART_STROKE = { axis: 1, grid: 1, line: 1.5, reference: 1, emphasis: 2 } as const;
export const CHART_MARK = { point: 3.5, pointLinked: 5 } as const;
/** Dash patterns: dashes mean prediction, dots mean a reference line. */
export const CHART_DASH = { predicted: "5 3", reference: "1 3" } as const;
/** Shared plot margins so stacked charts align on their axes. */
export const CHART_MARGIN = { top: 12, right: 16, bottom: 32, left: 48 } as const;
