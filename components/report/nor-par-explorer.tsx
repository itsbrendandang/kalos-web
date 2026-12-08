"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { StatusPill } from "@/components/workspace/epistemic-ui";
import { LinkedPlot, type PlotBox, type PlotPoint } from "@/components/workspace/linked-plot";
import { useWorkspaceSelection } from "@/components/workspace/selection-context";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  computeOperatingRanges,
  type OperatingRanges,
  type OperatingRangesByScaleEntry,
  type OperatingRangesFactor,
} from "@/lib/api";
import { EngineError, engineMessage } from "@/lib/engine-error";
import { formatProb, formatSetting, formatValue } from "@/lib/num";
import type { DataPackage, OperatingRangesRun } from "@/lib/report-package";
import { cn } from "@/lib/utils";

type ScaleOption = {
  key: string;
  status: string;
  ranges: OperatingRangesFactor[];
  fraction: number | null;
  entry?: OperatingRangesByScaleEntry;
};

function mergeNorParRanges(
  parRanges: readonly OperatingRangesFactor[],
  norRanges?: readonly OperatingRangesFactor[] | null,
): OperatingRangesFactor[] {
  const norByFeature = new Map((norRanges ?? []).map((r) => [r.feature, r]));
  return parRanges.map((r) => {
    const nr = norByFeature.get(r.feature);
    return {
      ...r,
      nor_low: r.nor_low ?? nr?.low ?? null,
      nor_high: r.nor_high ?? nr?.high ?? null,
      par_low: r.par_low ?? r.low,
      par_high: r.par_high ?? r.high,
    };
  });
}

function scaleLabelOf(raw: number | string): string {
  return typeof raw === "number" ? `${raw} L` : String(raw);
}

export function NorParExplorer({
  campaignId,
  pkg,
  last,
  onResult,
}: {
  campaignId: string;
  pkg: DataPackage;
  last: OperatingRangesRun | null;
  onResult: (run: OperatingRangesRun) => void;
}) {
  const { registerRuns } = useWorkspaceSelection();
  const [calibrate, setCalibrate] = useState(false);
  const [selectedScale, setSelectedScale] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    registerRuns(
      pkg.runs.map((r) => {
        const recipeClean: Record<string, number | string> = {};
        for (const [k, v] of Object.entries(r.recipe ?? {})) {
          if (v != null) recipeClean[k] = v;
        }
        return {
          runId: r.id,
          recipe: recipeClean,
          measured: r.measured?.value ?? null,
          pending: r.status !== "measured",
          predAtStart: r.predicted?.value ?? null,
          unit: pkg.objective.unit,
          hash: pkg.provenance.provenance_sha256 ?? null,
        };
      }),
    );
  }, [pkg.runs, pkg.objective.unit, pkg.provenance.provenance_sha256, registerRuns]);

  const computed: Extract<OperatingRanges, { status: "computed" }> | null =
    last?.status === "answered" && last.outcome.status === "computed" ? last.outcome : null;

  const globalRanges = useMemo<OperatingRangesFactor[]>(() => {
    if (!computed) return [];
    const base = computed.par?.ranges && computed.par.ranges.length > 0 ? computed.par.ranges : (computed.ranges ?? []);
    return mergeNorParRanges(base, computed.nor?.ranges);
  }, [computed]);

  const scaleOptions = useMemo<ScaleOption[]>(() => {
    if (!computed?.by_scale) return [];
    if (Array.isArray(computed.by_scale)) {
      return computed.by_scale.map((e) => {
        const key = scaleLabelOf(e.scale_L);
        const parRanges = Array.isArray(e.par?.ranges) && e.par.ranges.length > 0 ? e.par.ranges : (e.ranges ?? []);
        const norRanges = Array.isArray(e.nor?.ranges) ? e.nor.ranges : undefined;
        return {
          key,
          status: e.status ?? "computed",
          ranges: e.status === "computed" ? mergeNorParRanges(parRanges, norRanges) : [],
          fraction:
            typeof e.par?.fraction_meeting_rule === "number"
              ? e.par.fraction_meeting_rule
              : computed.fraction_of_design_space_meeting_rule ?? null,
          entry: e,
        };
      });
    }
    return Object.entries(computed.by_scale).map(([k, v]) => {
      const parObj = v.par as { ranges?: OperatingRangesFactor[]; fraction_meeting_rule?: number | null } | undefined;
      const norObj = v.nor as { ranges?: OperatingRangesFactor[] } | undefined;
      const parRanges = Array.isArray(parObj?.ranges) && parObj.ranges.length > 0 ? parObj.ranges : (v.ranges ?? []);
      return {
        key: k,
        status: "computed",
        ranges: mergeNorParRanges(parRanges, norObj?.ranges),
        fraction:
          typeof v.probability_meets_rule === "number"
            ? v.probability_meets_rule
            : typeof parObj?.fraction_meeting_rule === "number"
              ? parObj.fraction_meeting_rule
              : computed.fraction_of_design_space_meeting_rule ?? null,
      };
    });
  }, [computed]);

  const activeOption = useMemo(
    () => (selectedScale ? scaleOptions.find((o) => o.key === selectedScale) ?? null : null),
    [selectedScale, scaleOptions],
  );
  const activeRanges = activeOption ? activeOption.ranges : globalRanges;
  const activeFraction = activeOption ? activeOption.fraction : (computed?.fraction_of_design_space_meeting_rule ?? null);

  const boxes = useMemo<PlotBox[]>(() => {
    if (activeRanges.length < 2) return [];
    const [fx, fy] = activeRanges;
    const xNorLo = fx.nor_low ?? fx.low;
    const xNorHi = fx.nor_high ?? fx.high;
    const yNorLo = fy.nor_low ?? fy.low;
    const yNorHi = fy.nor_high ?? fy.high;
    const xParLo = fx.par_low ?? fx.low;
    const xParHi = fx.par_high ?? fx.high;
    const yParLo = fy.par_low ?? fy.low;
    const yParHi = fy.par_high ?? fy.high;

    const coveredBy = (xLo: number, xHi: number, yLo: number, yHi: number) =>
      pkg.runs
        .filter((r) => {
          const rx = Number(r.recipe?.[fx.feature]);
          const ry = Number(r.recipe?.[fy.feature]);
          return Number.isFinite(rx) && Number.isFinite(ry) && rx >= xLo && rx <= xHi && ry >= yLo && ry <= yHi;
        })
        .map((r) => r.id);

    return [
      { label: "PAR", xLo: xParLo, xHi: xParHi, yLo: yParLo, yHi: yParHi, kind: "par", coveredRunIds: coveredBy(xParLo, xParHi, yParLo, yParHi) },
      { label: "NOR", xLo: xNorLo, xHi: xNorHi, yLo: yNorLo, yHi: yNorHi, kind: "nor", coveredRunIds: coveredBy(xNorLo, xNorHi, yNorLo, yNorHi) },
    ];
  }, [activeRanges, pkg.runs]);

  const runPoints = useMemo<PlotPoint[]>(() => {
    if (activeRanges.length < 2) return [];
    const [fx, fy] = activeRanges;
    return pkg.runs
      .map((r): PlotPoint | null => {
        const rx = Number(r.recipe?.[fx.feature]);
        const ry = Number(r.recipe?.[fy.feature]);
        if (!Number.isFinite(rx) || !Number.isFinite(ry)) return null;
        return {
          id: r.id,
          kind: "run",
          x: rx,
          y: ry,
          mark: r.status === "measured" ? "measured" : "pending",
          label: r.id,
          unit: pkg.objective.unit,
        };
      })
      .filter((x): x is PlotPoint => x != null);
  }, [activeRanges, pkg.runs, pkg.objective.unit]);

  async function recomputeWithFlag(nextCalibrate: boolean) {
    setCalibrate(nextCalibrate);
    if (!last) return;
    setBusy(true);
    setError(null);
    const requested_at = new Date().toISOString();
    try {
      const outcome = await computeOperatingRanges(campaignId, {
        threshold: last.request.threshold,
        probability: last.request.probability,
        calibrate_uncertainty: nextCalibrate,
      });
      onResult({ status: "answered", request: last.request, requested_at, outcome });
    } catch (e) {
      const code = e instanceof EngineError ? e.code : "engine_error";
      setError(engineMessage({ code, error: e instanceof EngineError ? e.detail : null }).message);
    } finally {
      setBusy(false);
    }
  }

  const jointMethod = computed?.joint_feasibility?.joint_method ?? computed?.joint_method ?? null;
  const jointCaveat = computed?.joint_feasibility?.independence_caveat ?? null;

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-label font-medium text-fg">NOR vs PAR explorer</span>
          {scaleOptions.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Operating ranges scale">
              <button
                type="button"
                onClick={() => setSelectedScale(null)}
                className={cn(
                  "rounded-md border px-2 py-0.5 font-mono text-caption",
                  activeOption == null ? "border-accent bg-accent-soft text-accent font-medium" : "border-border bg-bg text-fg-muted hover:text-fg",
                )}
              >
                All scales
              </button>
              {scaleOptions.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setSelectedScale(opt.key)}
                  className={cn(
                    "rounded-md border px-2 py-0.5 font-mono text-caption",
                    activeOption?.key === opt.key
                      ? "border-accent bg-accent-soft text-accent font-medium"
                      : "border-border bg-bg text-fg-muted hover:text-fg",
                  )}
                >
                  {opt.key}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-caption">
          <label className="inline-flex cursor-pointer items-center gap-2 text-fg">
            <Checkbox checked={calibrate} disabled={busy} onChange={() => void recomputeWithFlag(!calibrate)} />
            <span className="font-mono">calibrate_uncertainty</span>
          </label>
          {busy ? <Loader2 className="size-3.5 animate-spin text-fg-muted" aria-hidden /> : null}
          {last ? (
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void recomputeWithFlag(calibrate)}>
              Recompute NOR/PAR
            </Button>
          ) : null}
        </div>
      </div>

      {jointMethod ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-warn/40 bg-warn-soft/50 px-3 py-2 text-caption text-fg">
          <StatusPill tone="warn">joint_method: {jointMethod}</StatusPill>
          <span>{jointCaveat ?? "Joint CQA feasibility assumes independent marginals; verify correlated CQAs experimentally."}</span>
        </div>
      ) : null}

      {error ? <p className="text-caption text-bad">{error}</p> : null}

      {activeOption && activeOption.status !== "computed" ? (
        <div className="rounded-lg border border-border bg-bg/50 p-3 text-caption text-fg-muted">
          {activeOption.status === "observed_only" ? (
            <p>
              Scale {activeOption.key}: observed only ({formatValue(activeOption.entry?.n_measured_runs ?? 0, { quantity: "count" }).text} measured runs
              {activeOption.entry?.measured_mean != null ? ` · mean ${formatValue(activeOption.entry.measured_mean, { unit: pkg.objective.unit }).text}` : ""}
              {activeOption.entry?.measured_best != null ? ` · best ${formatValue(activeOption.entry.measured_best, { unit: pkg.objective.unit }).text}` : ""}
              {activeOption.entry?.meets_threshold_count != null ? ` · ${formatValue(activeOption.entry.meets_threshold_count, { quantity: "count" }).text} meeting threshold` : ""}). Scale column is not a modeled feature.
            </p>
          ) : (
            <p>
              Scale {activeOption.key}: box not computed ({activeOption.entry?.reason_code ?? "insufficient_region"}).
            </p>
          )}
        </div>
      ) : computed && activeRanges.length >= 1 ? (
        <div className={cn("grid gap-4", activeRanges.length >= 2 ? "lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]" : "")}>
          {activeRanges.length >= 2 ? (
            <LinkedPlot
              title={`Operating space${activeOption ? ` (${activeOption.key})` : ""}`}
              subtitle="Click NOR or PAR box to highlight covered runs in Raw Data Inspector"
              xLabel={activeRanges[0].feature}
              yLabel={activeRanges[1].feature}
              points={runPoints}
              boxes={boxes}
            />
          ) : null}
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left font-mono text-caption tabular-nums">
              <thead>
                <tr className="border-b border-border text-fg-muted">
                  <th className="py-1.5 pr-3">factor</th>
                  <th className="py-1.5 pr-3">NOR</th>
                  <th className="py-1.5 pr-3">PAR</th>
                  <th className="py-1.5">basis</th>
                </tr>
              </thead>
              <tbody>
                {activeRanges.map((r) => {
                  const box: [number, number] = [r.design_low, r.design_high];
                  const norLo = r.nor_low ?? r.low;
                  const norHi = r.nor_high ?? r.high;
                  const parLo = r.par_low ?? r.low;
                  const parHi = r.par_high ?? r.high;
                  return (
                    <tr key={r.feature} className="border-b border-border/60 last:border-0">
                      <td className="py-1.5 pr-3 font-medium text-fg">{r.feature}</td>
                      <td className="py-1.5 pr-3 text-good">
                        [{formatSetting(norLo, box).value}, {formatSetting(norHi, box).value}]
                      </td>
                      <td className="py-1.5 pr-3 text-fg">
                        [{formatSetting(parLo, box).value}, {formatSetting(parHi, box).value}]
                      </td>
                      <td className="py-1.5 text-fg-muted">
                        {r.basis}
                        {activeFraction != null ? ` · ${formatProb(activeFraction).text}` : ""}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <p className="text-caption text-fg-muted">
          Compute operating ranges above to visualize nested NOR vs. PAR boxes and per-scale feasible space.
        </p>
      )}
    </div>
  );
}
