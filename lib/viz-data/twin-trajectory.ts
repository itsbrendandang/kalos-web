/*
 * TwinTrajectoryChart adapter: the bioprocess twin report (POST
 * /api/twin/bioprocess) plus the sheet's runs into chart props for one
 * proposed run and one channel. Pure and DOM-free (tested in
 * __tests__/viz-twin-trajectory.test.ts).
 *
 * Every plotted value is either a cell of the uploaded sheet (the past runs'
 * points, drawn with the measured mark only when the person stated the runs
 * were measured in the lab) or an engine field (the predicted median and the
 * band's lower and upper edge at the engine's `level`). Nothing is smoothed,
 * interpolated or extended; a null from the engine breaks the line.
 */
import { coverageText, formatValue } from "@/lib/num";
import { CHANNEL_LABEL, type Channel, type SheetRun, type TwinPrediction } from "@/lib/twin";
import type { DataTable } from "@/components/viz/frame";

export const CHANNEL_UNIT = "g/L";

export type TwinPoint = { t: number; v: number };
export type TwinBandPoint = { t: number; lo: number; hi: number };

export type TwinTrajectoryData = {
  channel: Channel;
  label: string;
  /** The past runs' sheet values for this channel. */
  past: { label: string; points: TwinPoint[] }[];
  /** True only when the fit's data were all stated as measured in the lab. */
  pastMeasured: boolean;
  /** Predicted median, split wherever the engine sent a null. */
  median: TwinPoint[][];
  band: TwinBandPoint[][];
  level: number | null;
  /** Engine notes when the proposed run is outside the fitted runs' range. */
  extrapolation: string[];
  /** The engine's band has a lower edge below zero somewhere (its noise term is symmetric); drawn as sent, and said. */
  bandBelowZero: boolean;
};

export const BAND_BELOW_ZERO_NOTE =
  "The band's lower edge dips below zero where the model's noise allowance is wider than the value itself. A concentration cannot be negative; the band is drawn as the engine sent it.";

const SHEET_KEY: Record<Channel, "biomass_g_l" | "substrate_g_l" | "product_g_l"> = { X: "biomass_g_l", S: "substrate_g_l", P: "product_g_l" };

function segments<T>(items: (T | null)[]): T[][] {
  const out: T[][] = [];
  let cur: T[] = [];
  for (const it of items) {
    if (it == null) {
      if (cur.length) out.push(cur);
      cur = [];
    } else cur.push(it);
  }
  if (cur.length) out.push(cur);
  return out;
}

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export function twinTrajectory(runs: readonly SheetRun[], prediction: TwinPrediction, channel: Channel, pastMeasured: boolean): TwinTrajectoryData | null {
  if (prediction.status !== "predicted" || !prediction.t || !prediction.median) return null;
  const col = prediction.observation_names.indexOf(channel);
  if (col < 0) return null;
  const t = prediction.t;
  const median = segments(t.map((ti, i) => (num(prediction.median?.[i]?.[col]) ? { t: ti, v: prediction.median![i][col]! } : null)));
  const band = segments(
    t.map((ti, i) => {
      const lo = prediction.lower?.[i]?.[col];
      const hi = prediction.upper?.[i]?.[col];
      return num(lo) && num(hi) ? { t: ti, lo, hi } : null;
    }),
  );
  return {
    channel,
    label: prediction.label,
    past: runs.map((r) => ({ label: r.label, points: r.t_h.map((ti, i) => ({ t: ti, v: r[SHEET_KEY[channel]][i] })) })),
    pastMeasured,
    median,
    band,
    level: num(prediction.level) ? prediction.level : null,
    extrapolation: prediction.extrapolation ?? [],
    bandBelowZero: band.some((seg) => seg.some((p) => p.lo < 0)),
  };
}

export function twinExtent(d: TwinTrajectoryData): { t: [number, number]; v: [number, number] } | null {
  const ts: number[] = [];
  const vs: number[] = [];
  const add = (t: number, ...values: number[]) => {
    ts.push(t);
    vs.push(...values);
  };
  for (const r of d.past) for (const p of r.points) add(p.t, p.v);
  for (const s of d.median) for (const p of s) add(p.t, p.v);
  for (const s of d.band) for (const p of s) add(p.t, p.lo, p.hi);
  if (ts.length === 0) return null;
  return { t: [Math.min(...ts), Math.max(...ts)], v: [Math.min(0, ...vs), Math.max(...vs)] };
}

/** "90% model band", from the engine's level only; never "calibrated". */
export function bandLabel(level: number | null): string {
  const pct = coverageText(level);
  return pct ? `${pct} model band` : "model band (level not reported)";
}

export const pastWord = (measured: boolean) => (measured ? "measured" : "simulated");

export function describeTwinTrajectory(d: TwinTrajectoryData): string {
  const name = CHANNEL_LABEL[d.channel].toLowerCase();
  const last = d.median.at(-1)?.at(-1);
  const edge = d.band.at(-1)?.at(-1);
  const end = last
    ? `The predicted median ends at ${formatValue(last.v, { unit: CHANNEL_UNIT, basis: "predicted", uncertainty: edge ? (edge.hi - edge.lo) / 2 : null }).aria} after ${formatValue(last.t, { quantity: "setting", unit: "h" }).text}.`
    : "The engine sent no predicted values for this channel.";
  const flag = d.extrapolation.length > 0 ? " The proposed run is outside the range of the fitted runs." : "";
  return `Predicted ${name} over time for ${d.label}, with the ${bandLabel(d.level)}, over the ${d.past.length} ${pastWord(d.pastMeasured)} past ${d.past.length === 1 ? "run" : "runs"} from the sheet. ${end}${flag}`;
}

/** The plotted prediction as a table: one row per predicted time point. */
export function twinTrajectoryTable(d: TwinTrajectoryData): DataTable {
  const byT = new Map<number, TwinBandPoint>();
  for (const s of d.band) for (const p of s) byT.set(p.t, p);
  const rows = d.median.flat().map((p) => {
    const b = byT.get(p.t);
    const u = b ? (b.hi - b.lo) / 2 : null;
    const f = formatValue(p.v, { uncertainty: u });
    return [
      formatValue(p.t, { quantity: "setting" }).value,
      f.value,
      b ? formatValue(b.lo, { decimals: f.decimals }).value : "n/a",
      b ? formatValue(b.hi, { decimals: f.decimals }).value : "n/a",
    ];
  });
  return {
    columns: ["Time (h)", `Predicted ${CHANNEL_LABEL[d.channel].toLowerCase()} (${CHANNEL_UNIT})`, "Band lower", "Band upper"],
    rows,
    caption: `${d.label}: predicted, not measured. ${bandLabel(d.level)}.`,
  };
}
