"use client";

import { useEffect, useMemo } from "react";
import { EpistemicLegend, RefusalCard } from "@/components/workspace/epistemic-ui";
import { LinkedPlot, type PlotBand, type PlotLine, type PlotPoint } from "@/components/workspace/linked-plot";
import { useWorkspaceSelection } from "@/components/workspace/selection-context";
import { intervalAt, targetUnitOf, type PopulatedResult } from "@/lib/api";

export function LinkedPredictCharts({ analysis }: { analysis: PopulatedResult }) {
  const { registerRuns, registerProposals } = useWorkspaceSelection();
  const unit = targetUnitOf(analysis);
  const oof = useMemo(() => analysis.oof ?? [], [analysis.oof]);
  const proposals = useMemo(() => analysis.proposals ?? [], [analysis.proposals]);
  const slices = analysis.slices ?? [];
  const primarySlice = slices[0] ?? null;
  const surface = analysis.response_surface ?? null;

  const sharesOofOrder = !analysis.noise?.replicate_aware && surface != null && surface.runs.length === oof.length;

  useEffect(() => {
    const oofRows = oof.map(([measured, predicted], i) => ({
      runId: `OOF-${i + 1}`,
      measured,
      predAtStart: predicted,
      unit,
      sourceFile: analysis.dataset,
      hash: analysis.proposal_provenance?.provenance_sha256 ?? null,
    }));
    const fitRows =
      surface && !sharesOofOrder
        ? surface.runs.map(([x, y], i) => ({
            runId: `FIT-${i + 1}`,
            recipe: { [surface.x_feature]: x, [surface.y_feature]: y },
            unit,
            sourceFile: analysis.dataset,
            hash: analysis.proposal_provenance?.provenance_sha256 ?? null,
          }))
        : [];
    registerRuns([...oofRows, ...fitRows]);
    registerProposals(
      proposals.map((p, i) => {
        const iv = intervalAt(p.intervals, 0.95) ?? intervalAt(p.intervals, 0.9);
        return {
          index: i,
          label: `P-${i + 1}`,
          pred: p.pred,
          lo: iv?.lo ?? null,
          hi: iv?.hi ?? null,
          mode: p.mode,
          pFeasible: p.p_feasible ?? null,
          pImprove: p.p_improve?.value ?? null,
          recipe: p.recipe ?? null,
        };
      }),
    );
  }, [oof, proposals, surface, sharesOofOrder, unit, analysis.dataset, analysis.proposal_provenance?.provenance_sha256, registerRuns, registerProposals]);

  const oofPoints = useMemo<PlotPoint[]>(() => {
    const qNorm = analysis.interval_method?.levels?.find((l) => l.available && l.q_norm != null)?.q_norm;
    return oof.map(([measured, predicted], i) => ({
      id: `OOF-${i + 1}`,
      kind: "run",
      x: measured,
      y: predicted,
      lo: qNorm != null ? predicted - qNorm : null,
      hi: qNorm != null ? predicted + qNorm : null,
      mark: "measured",
      label: `OOF-${i + 1}`,
      basisLabel: analysis.coverage_basis ?? "held_out_past_runs",
      unit,
    }));
  }, [oof, analysis.interval_method, analysis.coverage_basis, unit]);

  const sliceData = useMemo(() => {
    if (!primarySlice) return null;
    const bands: PlotBand[] = [
      {
        label: "GP posterior",
        x: primarySlice.x,
        lo: primarySlice.lo,
        hi: primarySlice.hi,
        kind: "gp",
      },
    ];
    const lines: PlotLine[] = [
      { label: "GP mean", x: primarySlice.x, y: primarySlice.mean },
    ];
    const pts: PlotPoint[] = [];
    const feat = primarySlice.feature;
    proposals.forEach((p, idx) => {
      const xv = p.recipe?.[feat];
      if (typeof xv === "number" && Number.isFinite(xv)) {
        pts.push({
          id: `P-${idx + 1}`,
          kind: "proposal",
          proposalIndex: idx,
          x: xv,
          y: p.pred,
          mark: "proposal",
          label: `P-${idx + 1}`,
          basisLabel: p.mode,
          unit,
        });
      }
    });
    return { bands, lines, pts, feat };
  }, [primarySlice, proposals, unit]);

  const contourPoints = useMemo<PlotPoint[]>(() => {
    if (!surface) return [];
    const prefix = sharesOofOrder ? "OOF" : "FIT";
    const out: PlotPoint[] = surface.runs.map(([x, y], i) => ({
      id: `${prefix}-${i + 1}`,
      kind: "run",
      x,
      y,
      mark: "measured",
      label: `${prefix}-${i + 1}`,
      unit: null,
    }));
    proposals.forEach((p, i) => {
      const xv = p.recipe?.[surface.x_feature];
      const yv = p.recipe?.[surface.y_feature];
      if (typeof xv === "number" && typeof yv === "number") {
        out.push({
          id: `P-${i + 1}`,
          kind: "proposal",
          proposalIndex: i,
          x: xv,
          y: yv,
          mark: "proposal",
          label: `P-${i + 1}`,
          basisLabel: p.mode,
          unit,
        });
      }
    });
    return out;
  }, [surface, sharesOofOrder, proposals, unit]);

  const isUncensored = analysis.coverage_basis === "uncensored_model_held_out";

  return (
    <div className="flex flex-col gap-3">
      <EpistemicLegend showUncensored={isUncensored} />
      <div className="grid gap-3 lg:grid-cols-3">
        {oofPoints.length > 0 ? (
          <LinkedPlot
            title="Out-of-fold parity"
            subtitle={`basis: ${analysis.coverage_basis ?? "held_out_past_runs"}`}
            xLabel={`measured${unit ? ` (${unit})` : ""}`}
            yLabel={`predicted${unit ? ` (${unit})` : ""}`}
            points={oofPoints}
            diagonal
          />
        ) : (
          <RefusalCard
            severity="info"
            title="Out-of-fold parity unavailable"
            reason="Too few held-out runs to plot cross-validated parity."
            whatWouldFixIt="Add measured runs across distinct conditions."
          />
        )}

        {sliceData && primarySlice ? (
          <LinkedPlot
            title={`ModelSlice · ${sliceData.feat}`}
            subtitle="GP mean + model_based band · proposals overlaid"
            xLabel={sliceData.feat}
            yLabel={`${analysis.target}${unit ? ` (${unit})` : ""}`}
            points={sliceData.pts}
            bands={sliceData.bands}
            lines={sliceData.lines}
          />
        ) : (
          <RefusalCard
            severity="info"
            title="1D slice unavailable"
            reason="No 1D slice returned by the engine for this analysis."
          />
        )}

        {surface && contourPoints.length > 0 ? (
          <LinkedPlot
            title={`Feature space · ${surface.x_feature} × ${surface.y_feature}`}
            subtitle="Measured runs & proposed recipes (click/brush to inspect)"
            xLabel={surface.x_feature}
            yLabel={surface.y_feature}
            points={contourPoints}
          />
        ) : (
          <RefusalCard
            severity="info"
            title="2D feature map unavailable"
            reason="At least two continuous active drivers are required for a 2D map."
          />
        )}
      </div>
    </div>
  );
}
