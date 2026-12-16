import { describe, expect, it } from "vitest";
import { parseDelimited } from "@/lib/sheet-columns";
import { runsFromSheet, type TwinPrediction, type TwinReport } from "@/lib/twin";
import { bandLabel, describeTwinTrajectory, twinExtent, twinTrajectory, twinTrajectoryTable } from "@/lib/viz-data/twin-trajectory";
import { EXAMPLE_SHEET_CSV } from "@/lib/twin-example";
import reportJson from "./fixtures/twin-report.json";

const report = reportJson as unknown as TwinReport;
const all = parseDelimited(EXAMPLE_SHEET_CSV);
const runs = runsFromSheet({ header: all[0], rows: all.slice(1) });
const inside = report.predictions.find((p) => p.extrapolation.length === 0)!;
const outside = report.predictions.find((p) => p.extrapolation.length > 0)!;

describe("twinTrajectory", () => {
  it("plots the engine's median and band and the sheet's own points, unchanged", () => {
    const d = twinTrajectory(runs, inside, "P", false)!;
    const col = inside.observation_names.indexOf("P");
    expect(d.median).toHaveLength(1);
    expect(d.median[0]).toHaveLength(inside.t!.length);
    expect(d.median[0][10]).toEqual({ t: inside.t![10], v: inside.median![10][col] });
    expect(d.band[0][10]).toEqual({ t: inside.t![10], lo: inside.lower![10][col], hi: inside.upper![10][col] });
    expect(d.past).toHaveLength(5);
    expect(d.past[0].points[3]).toEqual({ t: runs[0].t_h[3], v: runs[0].product_g_l[3] });
    expect(d.pastMeasured).toBe(false);
    expect(d.level).toBe(report.model.level);
  });

  it("breaks the line at a null instead of bridging it", () => {
    const holed: TwinPrediction = { ...inside, median: inside.median!.map((row, i) => (i === 5 ? row.map(() => null) : row)) };
    const d = twinTrajectory(runs, holed, "X", false)!;
    expect(d.median.map((s) => s.length)).toEqual([5, inside.t!.length - 6]);
  });

  it("gives nothing to chart for a run the engine did not judge", () => {
    const refused: TwinPrediction = { ...inside, status: "not_judged", t: null, median: null, lower: null, upper: null, final: {} };
    expect(twinTrajectory(runs, refused, "P", false)).toBeNull();
  });

  it("spans the runs and the band as sent, including a band edge below zero, and says so", () => {
    const col = inside.observation_names.indexOf("S");
    const lowest = Math.min(...inside.lower!.map((row) => row[col]!));
    expect(lowest).toBeLessThan(0); // the engine's real answer for substrate near depletion
    const d = twinTrajectory(runs, inside, "S", false)!;
    const ext = twinExtent(d)!;
    expect(ext.v[0]).toBe(lowest);
    expect(ext.t).toEqual([0, 30]);
    expect(d.bandBelowZero).toBe(true);
    const product = twinTrajectory(runs, inside, "P", false)!;
    expect(twinExtent(product)!.v[0]).toBeLessThanOrEqual(0);
  });
});

describe("words and table", () => {
  it("labels the band from the engine's level and never calls it calibrated", () => {
    expect(bandLabel(report.model.level)).toBe(`${Math.round(report.model.level * 100)}% model band`);
    expect(bandLabel(null)).toBe("model band (level not reported)");
    const text = describeTwinTrajectory(twinTrajectory(runs, inside, "P", false)!);
    expect(text).toMatch(/simulated past runs/);
    expect(text).not.toMatch(/calibrated/i);
    expect(describeTwinTrajectory(twinTrajectory(runs, outside, "P", false)!)).toMatch(/outside the range of the fitted runs/);
    expect(describeTwinTrajectory(twinTrajectory(runs, inside, "P", true)!)).toMatch(/measured past runs/);
  });

  it("lists every predicted time point with its band", () => {
    const table = twinTrajectoryTable(twinTrajectory(runs, inside, "P", false)!);
    expect(table.rows).toHaveLength(inside.t!.length);
    expect(table.columns[0]).toBe("Time (h)");
    expect(table.caption).toMatch(/predicted, not measured/);
  });
});
