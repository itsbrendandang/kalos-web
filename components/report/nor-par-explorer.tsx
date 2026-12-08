"use client";

import { useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { StatusPill } from "@/components/workspace/epistemic-ui";
import { LinkedPlot, type PlotBox, type PlotPoint } from "@/components/workspace/linked-plot";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { computeOperatingRanges, type OperatingRanges, type OperatingRangesFactor } from "@/lib/api";
import { EngineError, engineMessage } from "@/lib/engine-error";
import { formatProb, formatSetting } from "@/lib/num";
import type { DataPackage, OperatingRangesRun } from "@/lib/report-package";
import { cn } from "@/lib/utils";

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
  const [calibrate, setCalibrate] = useState(false);
  const [selectedScale, setSelectedScale] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const computed: Extract<OperatingRanges, { status: "computed" }> | null =
    last?.status === "answered" && last.outcome.status === "computed" ? last.outcome : null;

  const scaleKeys = useMemo(() => (computed?.by_scale ? Object.keys(computed.by_scale) : []), [computed]);
  const activeScale = selectedScale && scaleKeys.includes(selectedScale) ? selectedScale : (scaleKeys[0] ?? null);

  const activeRanges: OperatingRangesFactor[] = useMemo(() => {
    if (!computed) return [];
    const sc = activeScale && computed.by_scale?.[activeScale];
    if (sc && Array.isArray(sc.ranges) && sc.ranges.length > 0) return sc.ranges;
    return computed.ranges ?? [];
  }, [computed, activeScale]);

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
          {scaleKeys.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Operating ranges scale">
              {scaleKeys.map((sk) => (
                <button
                  key={sk}
                  type="button"
                  onClick={() => setSelectedScale(sk)}
                  className={cn(
                    "rounded-md border px-2 py-0.5 font-mono text-caption",
                    activeScale === sk ? "border-accent bg-accent-soft text-accent font-medium" : "border-border bg-bg text-fg-muted hover:text-fg",
                  )}
                >
                  {sk}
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

      {computed && activeRanges.length >= 2 ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <LinkedPlot
            title={`Operating space${activeScale ? ` (${activeScale})` : ""}`}
            subtitle="Click NOR or PAR box to highlight covered runs in Raw Data Inspector"
            xLabel={activeRanges[0].feature}
            yLabel={activeRanges[1].feature}
            points={runPoints}
            boxes={boxes}
          />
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
                        {computed.fraction_of_design_space_meeting_rule != null ? ` · ${formatProb(computed.fraction_of_design_space_meeting_rule).text}` : ""}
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
