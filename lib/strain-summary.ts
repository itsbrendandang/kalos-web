/*
 * Pure view-model adapter for `analysis.strain_summary`
 * (kalos-engine kalos/analysis/parts/strain_block.py, kalos/core/strain.py).
 *
 * Honesty rules:
 * - Measured, derived (process-adjusted EB effect) and predicted (GP at reference)
 *   values stay strictly separated and labelled by basis.
 * - Coverage percentages come only from engine fields (`coverage`, `nominal`),
 *   never typed by hand.
 * - Numbers go through `lib/num.ts` (never toFixed / toLocaleString).
 * - Refusals and flags are surfaced in plain language without inventing verdicts.
 */

import type { StrainLevelSummary, StrainRefusal, StrainSummary } from "@/lib/api";
import { coverageText, formatCorr, formatValue, type IntervalSpec } from "@/lib/num";

export type StrainLevelRow = {
  label: string;
  isReference: boolean;
  isFixed: boolean;
  nRuns: string;
  nRecipes: string;
  /** Measured mean and interval (or honest reason when withheld, e.g. scales_mixed or n<3). */
  measuredMean: string;
  measuredInterval: string | null;
  measuredNote: string | null;
  /** Process-adjusted empirical-Bayes effect relative to `reference_level` (derived). */
  adjustedText: string;
  adjustedInterval: string | null;
  adjustedNote: string | null;
  mostlyPooled: boolean;
  /** GP prediction at the shared reference process (predicted). */
  gpPredText: string;
  gpInterval: string | null;
  gpNote: string | null;
  /** Held-out OOF coverage for this clone, when reported. */
  oofCoverageText: string | null;
  flags: string[];
};

export type StrainSummaryModel =
  | { state: "absent" }
  | { state: "unavailable"; reason: string; refusals: StrainRefusal[] }
  | {
      state: "ready";
      column: string;
      policy: string | null;
      fixedLevel: string | null;
      fixedLevelNote: string | null;
      referenceLevel: string | null;
      target: string;
      unit: string | null;
      nLevels: number;
      rows: StrainLevelRow[];
      scalesMixed: boolean;
      scaleNote: string | null;
      confoundedWith: string[];
      balanceMessages: string[];
      optimumFlags: { input: string; levels: [string, string] }[];
      adjustedNote: string | null;
      locoText: string | null;
      locoNote: string | null;
      refusals: StrainRefusal[];
    };

const count = (n: number | null | undefined): string => formatValue(n, { quantity: "count" }).text;

function formatIntervalPair(
  lo: number,
  hi: number,
  coverage: number | null | undefined,
  center: number,
  method: IntervalSpec["method"] = "bootstrap-ci",
): string {
  const f = formatValue(center, { interval: { lo, hi, coverage: coverage ?? null, method } });
  const cov = coverageText(coverage);
  return [f.interval, cov].filter(Boolean).join(" ");
}

function humanFlag(flag: string): string {
  if (flag === "clone_too_few_runs") return "Too few runs for an interval or adjusted effect";
  if (flag === "mostly_pooled") return "Mostly pooled toward the mean clone";
  if (flag === "clone_effect_methods_disagree") return "Adjusted effect and GP prediction disagree in sign";
  if (flag.startsWith("clone_confounded_with:")) return `Confounded with ${flag.slice("clone_confounded_with:".length)}`;
  if (flag.startsWith("clone_process_imbalance:")) return `Process imbalance on ${flag.slice("clone_process_imbalance:".length)}`;
  return flag.replace(/_/g, " ");
}

function buildRow(
  lv: StrainLevelSummary,
  target: string,
  unit: string | null,
  referenceLevel: string | null,
  fixedLevel: string | null,
): StrainLevelRow {
  const outcome = lv.outcomes?.[target];
  let measuredMean = "n/a";
  let measuredInterval: string | null = null;
  let measuredNote: string | null = null;
  if (outcome) {
    if (outcome.mean != null) {
      measuredMean = formatValue(outcome.mean, { basis: "measured", unit, uncertainty: outcome.sd ?? null }).text;
      if (outcome.ci95 && outcome.ci95.length === 2) {
        measuredInterval = formatIntervalPair(outcome.ci95[0], outcome.ci95[1], outcome.coverage, outcome.mean);
      } else if (outcome.ci_reason) {
        measuredNote = outcome.ci_reason;
      }
    } else if (outcome.ci_reason) {
      measuredMean = "Split by scale";
      measuredNote = outcome.ci_reason;
    }
  }

  const ae = lv.adjusted_effect;
  let adjustedText = "n/a";
  let adjustedInterval: string | null = null;
  let adjustedNote: string | null = null;
  let mostlyPooled = false;
  if (ae) {
    mostlyPooled = Boolean(ae.mostly_pooled);
    if (ae.is_reference) {
      adjustedText = "Reference";
    } else if (ae.estimate != null) {
      adjustedText = formatValue(ae.estimate, { basis: "derived", unit, sign: true }).text;
      if (ae.ci95 && ae.ci95.length === 2) {
        adjustedInterval = formatIntervalPair(ae.ci95[0], ae.ci95[1], ae.coverage, ae.estimate);
      }
      if (mostlyPooled) adjustedNote = "Mostly pooled";
    } else if (ae.refusal?.reason) {
      adjustedText = "Not scored";
      adjustedNote = ae.refusal.reason;
    }
  }

  const gp = lv.gp_at_reference;
  let gpPredText = "n/a";
  let gpInterval: string | null = null;
  let gpNote: string | null = null;
  if (gp) {
    if (gp.pred != null) {
      gpPredText = formatValue(gp.pred, { basis: "predicted", unit }).text;
      if (gp.lo != null && gp.hi != null) {
        gpInterval = formatIntervalPair(gp.lo, gp.hi, gp.coverage, gp.pred);
      }
      if (gp.calibrated === false) gpNote = "Model-based band";
    } else if (gp.refusal?.reason) {
      gpPredText = "Not scored";
      gpNote = gp.refusal.reason;
    }
  }

  const oof = lv.oof_coverage;
  let oofCoverageText: string | null = null;
  if (oof) {
    if (oof.empirical != null) {
      oofCoverageText = `${formatValue(oof.empirical * 100, { fallbackSigFigs: 2 }).value}% (${count(oof.n)} held-out, target ${coverageText(oof.nominal) || "n/a"})`;
    } else if (oof.reason) {
      oofCoverageText = `Not scored (${oof.reason})`;
    }
  }

  return {
    label: lv.label,
    isReference: lv.label === referenceLevel,
    isFixed: lv.label === fixedLevel,
    nRuns: count(lv.n_runs),
    nRecipes: lv.n_recipes != null ? count(lv.n_recipes) : "n/a",
    measuredMean,
    measuredInterval,
    measuredNote,
    adjustedText,
    adjustedInterval,
    adjustedNote,
    mostlyPooled,
    gpPredText,
    gpInterval,
    gpNote,
    oofCoverageText,
    flags: (lv.flags ?? []).map(humanFlag),
  };
}

/** Adapt `analysis.strain_summary` into a display-ready model. */
export function toStrainSummaryModel(
  summary: StrainSummary | null | undefined,
  fallbackTarget: string,
  fallbackUnit: string | null,
): StrainSummaryModel {
  if (!summary) return { state: "absent" };
  if (!summary.available || !summary.column) {
    return {
      state: "unavailable",
      reason: summary.reason ?? "No clone column was configured for this analysis.",
      refusals: summary.refusals ?? [],
    };
  }
  const target = summary.target ?? fallbackTarget;
  const unit = summary.outcome_units?.[target] ?? fallbackUnit;
  const rows = (summary.levels ?? []).map((lv) =>
    buildRow(lv, target, unit, summary.reference_level, summary.fixed_level),
  );
  const loco = summary.leave_one_clone_out;
  let locoText: string | null = null;
  if (loco) {
    if (loco.spearman != null) {
      const parts = [`Spearman ${formatCorr(loco.spearman).text}`];
      if (loco.n_clones != null) parts.push(`${count(loco.n_clones)} clones`);
      if (loco.n_oof != null) parts.push(`${count(loco.n_oof)} held-out runs`);
      locoText = parts.join(" · ");
    } else if (loco.reason) {
      locoText = `Not scored: ${loco.reason}`;
    }
  }

  return {
    state: "ready",
    column: summary.column,
    policy: summary.policy,
    fixedLevel: summary.fixed_level,
    fixedLevelNote: summary.fixed_level_note ?? null,
    referenceLevel: summary.reference_level,
    target,
    unit,
    nLevels: summary.n_levels ?? rows.length,
    rows,
    scalesMixed: Boolean(summary.scale?.mixed),
    scaleNote: summary.scale?.note ?? null,
    confoundedWith: summary.confounded_with ?? [],
    balanceMessages: summary.process_balance?.messages ?? [],
    optimumFlags: (summary.predicted_optimum_by_clone?.flags ?? []).map((f) => ({
      input: f.input,
      levels: f.levels,
    })),
    adjustedNote: summary.adjusted_note ?? null,
    locoText,
    locoNote: loco?.note ?? null,
    refusals: summary.refusals ?? [],
  };
}
