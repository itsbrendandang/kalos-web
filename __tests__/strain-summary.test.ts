import { describe, expect, it } from "vitest";
import type { ModelSlice, StrainSummary } from "@/lib/api";
import { toStrainSummaryModel } from "@/lib/strain-summary";
import { toSlicesByLevel } from "@/lib/viz-data/slice-profiler";

const SAMPLE_STRAIN: StrainSummary = {
  available: true,
  reason: null,
  column: "clone_id",
  source: "setup",
  policy: "fixed",
  modeled: true,
  fixed_level: "CL-01",
  fixed_level_source: "setup",
  fixed_level_note: null,
  reference_level: "CL-01",
  n_levels: 2,
  n_levels_with_3_runs: 2,
  target: "titer_g_L",
  outcome_units: { titer_g_L: "g/L" },
  outcome_direction: { titer_g_L: "maximize" },
  levels: [
    {
      label: "CL-01",
      n_runs: 8,
      n_recipes: 6,
      n_replicated_recipes: 2,
      n_fitted: 8,
      rounds: ["1", "2"],
      scales: ["2L"],
      flags: [],
      outcomes: {
        titer_g_L: {
          basis: "measured",
          n_runs: 8,
          n_missing: 0,
          n_recipes: 6,
          n_replicated_recipes: 2,
          mean: 5.4,
          sd: 0.4,
          median: 5.35,
          min: 4.8,
          max: 6.1,
          best: 6.1,
          best_run_id: "R-04",
          ci95: [5.05, 5.75],
          ci_reason: null,
          coverage: 0.95,
          replicate_sd: 0.12,
          replicate_sd_reason: null,
        },
      },
      gp_at_reference: {
        basis: "predicted",
        pred: 5.5,
        lo: 5.0,
        hi: 6.0,
        coverage: 0.9,
        method: "conformal_normalized",
        calibrated_on: "grouped_cv_oof",
        refusal: null,
      },
      adjusted_effect: {
        basis: "derived",
        n: 8,
        estimate: 0,
        ci95: null,
        coverage: 0.95,
        is_reference: true,
        mostly_pooled: false,
        relative_to: "CL-01",
        refusal: null,
      },
      oof_coverage: { n: 8, nominal: 0.9, empirical: 0.875, reason: null },
    },
    {
      label: "CL-02",
      n_runs: 5,
      n_recipes: 5,
      n_replicated_recipes: 0,
      n_fitted: 5,
      rounds: ["2"],
      scales: ["2L"],
      flags: ["mostly_pooled", "clone_process_imbalance:pH"],
      outcomes: {
        titer_g_L: {
          basis: "measured",
          n_runs: 5,
          n_missing: 0,
          n_recipes: 5,
          n_replicated_recipes: 0,
          mean: 6.2,
          sd: 0.5,
          median: 6.2,
          min: 5.6,
          max: 6.8,
          best: 6.8,
          best_run_id: "R-11",
          ci95: [5.6, 6.8],
          ci_reason: null,
          coverage: 0.95,
          replicate_sd: null,
          replicate_sd_reason: "needs >=2 recipes with >=2 runs; this clone has 0",
        },
      },
      gp_at_reference: {
        basis: "predicted",
        pred: 6.1,
        lo: 5.4,
        hi: 6.8,
        coverage: 0.9,
        method: "gp_posterior",
        calibrated: false,
        refusal: null,
      },
      adjusted_effect: {
        basis: "derived",
        n: 5,
        estimate: 0.65,
        ci95: [0.1, 1.2],
        coverage: 0.95,
        is_reference: false,
        mostly_pooled: true,
        relative_to: "CL-01",
        refusal: null,
      },
      oof_coverage: { n: 5, nominal: 0.9, empirical: 0.8, reason: null },
    },
  ],
  process_balance: { flag: true, messages: ["CL-02 ran at higher pH than CL-01"] },
  confounded_with: [],
  scale: { column: "scale", levels: ["2L"], mixed: false, note: null },
  predicted_optimum_by_clone: {
    basis: "predicted",
    by_input: {},
    flags: [{ code: "predicted_optimum_differs_by_clone", basis: "predicted", input: "pH", levels: ["CL-01", "CL-02"] }],
    shift_threshold_frac: 0.25,
  },
  adjusted_note: "clone effect at these process conditions",
  leave_one_clone_out: { spearman: null, reason: "need at least 3 clones with at least 5 runs each; 2 qualify" },
  refusals: [],
};

const SLICE: ModelSlice = {
  feature: "pH",
  x: [6.8, 7.0, 7.2],
  mean: [5.0, 5.5, 5.2],
  sd: [0.2, 0.15, 0.2],
  lo: [4.7, 5.25, 4.9],
  hi: [5.3, 5.75, 5.5],
  coverage: 0.9,
  band_method: "gp_posterior",
  basis: "predicted",
  range: [6.8, 7.2],
  swept_at: "incumbent",
  reference: { basis: "incumbent", recipe: { pH: 7.0 } },
  level: "CL-01",
  band_kind: "gp_posterior",
  calibrated: false,
};

describe("toStrainSummaryModel", () => {
  it("returns absent when strain_summary is missing and unavailable when available is false", () => {
    expect(toStrainSummaryModel(undefined, "titer", "g/L")).toEqual({ state: "absent" });
    const unavail = toStrainSummaryModel(
      {
        available: false,
        reason: "no clone column",
        column: null,
        source: null,
        policy: null,
        fixed_level: null,
        reference_level: null,
        levels: [],
        refusals: [],
      },
      "titer",
      "g/L",
    );
    expect(unavail.state).toBe("unavailable");
  });

  it("separates measured, derived adjusted effects and predicted GP values per clone", () => {
    const m = toStrainSummaryModel(SAMPLE_STRAIN, "titer_g_L", "g/L");
    expect(m.state).toBe("ready");
    if (m.state !== "ready") return;
    expect(m.column).toBe("clone_id");
    expect(m.rows).toHaveLength(2);
    expect(m.rows[0].isReference).toBe(true);
    expect(m.rows[0].adjustedText).toBe("Reference");
    expect(m.rows[0].measuredMean).toContain("5.4");
    expect(m.rows[1].mostlyPooled).toBe(true);
    expect(m.rows[1].adjustedNote).toBe("Mostly pooled");
    expect(m.rows[1].gpNote).toBe("Model-based band");
    expect(m.rows[1].flags).toContain("Process imbalance on pH");
    expect(m.optimumFlags).toEqual([{ input: "pH", levels: ["CL-01", "CL-02"] }]);
    expect(m.locoText).toContain("Not scored:");
  });
});

describe("toSlicesByLevel", () => {
  it("extracts ready per-level slices and skipped level reasons", () => {
    const groups = toSlicesByLevel(
      {
        slices_by_level: { clone_id: { "CL-01": [SLICE], "CL-03": [] } },
        slices_by_level_skipped: {
          clone_id: [{ level: "CL-03", reason: "clone_too_few_runs", n_runs: 2, message: "slice not shown: n=2 < 3 runs on this clone" }],
        },
      },
      [{ key: "P1", recipe: { pH: 7.0 } }],
    );
    expect(groups).toHaveLength(1);
    expect(groups[0].column).toBe("clone_id");
    expect(groups[0].levels).toHaveLength(1);
    expect(groups[0].levels[0].level).toBe("CL-01");
    expect(groups[0].levels[0].data.state).toBe("ready");
    expect(groups[0].skipped).toHaveLength(1);
    expect(groups[0].skipped[0].level).toBe("CL-03");
  });

  it("returns empty array when slices_by_level is absent", () => {
    expect(toSlicesByLevel({})).toEqual([]);
  });
});
