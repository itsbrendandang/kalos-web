"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { MetricGauge, StatusPill } from "@/components/workspace/epistemic-ui";
import { LinkedPlot, type PlotPoint } from "@/components/workspace/linked-plot";
import { useWorkspaceSelection } from "@/components/workspace/selection-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useEngineWrites } from "@/hooks/use-engine";
import type { CampaignRun, PopulatedResult } from "@/lib/api";
import { EngineError, engineMessage } from "@/lib/engine-error";
import { formatCorr, formatProb, formatValue } from "@/lib/num";

type ParsedEntry = {
  runId: string;
  rawText: string;
  numericValue: number | null;
  status: "valid" | "converted" | "lod" | "unmatched" | "invalid";
  note: string;
};

function startPredOf(r: CampaignRun) {
  const pas = r.prediction_at_start?.available ? r.prediction_at_start : null;
  return {
    pred: pas?.pred ?? r.pred,
    lo: pas?.interval?.lo ?? null,
    hi: pas?.interval?.hi ?? null,
    locked: pas?.interval != null,
  };
}

function normalizeMassConc(raw: string, targetUnit: string | null): { value: number | null; status: ParsedEntry["status"]; note: string } {
  const s = raw.trim();
  if (!s) return { value: null, status: "invalid", note: "blank" };
  if (/^(<|blq|lod|bdl)/i.test(s)) {
    return { value: null, status: "lod", note: "<LOD symbolic — hold back / handle on upload (never imputed)" };
  }
  const m = /^([-+]?\d+(?:\.\d+)?)\s*([a-zA-Z/%]+)?$/.exec(s);
  if (!m) return { value: null, status: "invalid", note: "not a finite number" };
  const val = Number(m[1]);
  if (!Number.isFinite(val)) return { value: null, status: "invalid", note: "not finite" };
  const tok = m[2]?.toLowerCase() ?? "";
  const tgt = (targetUnit ?? "").toLowerCase();
  if (tok && tgt === "g/l" && tok === "mg/l") {
    return { value: val / 1000, status: "converted", note: `converted ${m[1]} mg/L → ${val / 1000} g/L` };
  }
  if (tok && tgt === "mg/l" && tok === "g/l") {
    return { value: val * 1000, status: "converted", note: `converted ${m[1]} g/L → ${val * 1000} mg/L` };
  }
  return { value: val, status: "valid", note: "ready" };
}

export function BatchPasteGrid({
  runs,
  analysis,
  unit,
  readOnly,
}: {
  runs: CampaignRun[];
  analysis: PopulatedResult | null;
  unit: string | null;
  readOnly: boolean;
}) {
  const { logResult, reanalyze } = useEngineWrites();
  const { registerRuns } = useWorkspaceSelection();
  const [paste, setPaste] = useState("");
  const [drafts, setDrafts] = useState<Record<string, ParsedEntry>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "good" | "bad"; text: string } | null>(null);

  const awaiting = useMemo(() => runs.filter((r) => r.awaiting), [runs]);
  const completed = useMemo(() => runs.filter((r) => !r.awaiting && r.result != null), [runs]);
  const awaitingMap = useMemo(() => {
    const exact = new Map<string, string>();
    for (const r of awaiting) exact.set(r.id, r.id);
    const resolveId = (rawId: string): string | null => {
      if (exact.has(rawId)) return rawId;
      if (rawId.length >= 6) {
        const prefixMatches = awaiting.filter((r) => r.id.startsWith(rawId));
        if (prefixMatches.length === 1) return prefixMatches[0].id;
      }
      return null;
    };
    return { exact, resolveId };
  }, [awaiting]);

  useEffect(() => {
    registerRuns(
      runs.map((r) => {
        const sp = startPredOf(r);
        return {
          runId: r.id,
          recipe: r.recipe,
          measured: r.result ?? null,
          pending: r.awaiting,
          predAtStart: sp.pred,
          loAtStart: sp.lo,
          hiAtStart: sp.hi,
          unit,
          hash: r.analysis_provenance?.provenance_sha256 ?? null,
        };
      }),
    );
  }, [runs, unit, registerRuns]);

  function applyPaste() {
    const next: Record<string, ParsedEntry> = { ...drafts };
    for (const line of paste.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const parts = trimmed.split(/[\t,;]+|\s{2,}/).map((p) => p.trim()).filter(Boolean);
      const tokens = parts.length >= 2 ? parts : trimmed.split(/\s+/);
      if (tokens.length < 2) continue;
      const resolvedId = awaitingMap.resolveId(tokens[0]);
      const valueToken = parts.length >= 2 ? parts[1] : tokens.slice(1).join(" ");
      if (!resolvedId) {
        next[tokens[0]] = {
          runId: tokens[0],
          rawText: valueToken,
          numericValue: null,
          status: "unmatched",
          note: "run_id not in awaiting batch",
        };
        continue;
      }
      const parsed = normalizeMassConc(valueToken, unit);
      next[resolvedId] = { runId: resolvedId, rawText: valueToken, numericValue: parsed.value, status: parsed.status, note: parsed.note };
    }
    setDrafts(next);
    setMessage(null);
  }

  function updateCell(runId: string, rawText: string) {
    const parsed = normalizeMassConc(rawText, unit);
    setDrafts((prev) => ({
      ...prev,
      [runId]: { runId, rawText, numericValue: parsed.value, status: parsed.status, note: parsed.note },
    }));
  }

  const readyRows = Object.values(drafts).filter(
    (d) => (d.status === "valid" || d.status === "converted") && d.numericValue != null && awaitingMap.exact.has(d.runId),
  );

  async function commitBatchAndReanalyze() {
    if (readyRows.length === 0 || busy || readOnly) return;
    setBusy(true);
    setMessage(null);
    let saved = 0;
    try {
      for (const row of readyRows) {
        if (row.numericValue == null) continue;
        await logResult(row.runId, row.numericValue);
        saved += 1;
        setDrafts((prev) => {
          const next = { ...prev };
          delete next[row.runId];
          return next;
        });
      }
      const outcome = await reanalyze();
      setPaste("");
      if (outcome.kind === "succeeded") {
        setMessage({ tone: "good", text: `Committed ${saved} measured results and completed re-analysis.` });
      } else {
        setMessage({
          tone: "bad",
          text: `Committed ${saved} measured results, but re-analysis ${outcome.kind}. Check the Validate section below.`,
        });
      }
    } catch (e) {
      const code = e instanceof EngineError ? e.code : "engine_error";
      setMessage({
        tone: "bad",
        text: `Committed ${saved} row(s) before error: ${engineMessage({ code, error: e instanceof EngineError ? e.detail : null }).message}`,
      });
    } finally {
      setBusy(false);
    }
  }

  const parityPoints = useMemo<PlotPoint[]>(
    () =>
      completed.map((r) => {
        const sp = startPredOf(r);
        const outside = r.inside_band === false;
        return {
          id: r.id,
          kind: "run",
          x: r.result as number,
          y: sp.pred,
          lo: sp.lo,
          hi: sp.hi,
          mark: "measured",
          label: r.id,
          basisLabel: sp.locked ? "locked at start" : "model pred",
          unit,
          violates: outside,
        };
      }),
    [completed, unit],
  );

  const insideKnown = completed.filter((r) => r.inside_band != null);
  const insideHit = insideKnown.filter((r) => r.inside_band === true).length;
  const empiricalCov = insideKnown.length > 0 ? insideHit / insideKnown.length : null;
  const icc = analysis?.noise?.icc ?? null;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      {/* Left: Batch result paste grid */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-label font-medium text-fg">Batch result paste grid</p>
            <p className="text-caption text-fg-muted">
              Paste rows (`run_id  value`) from Excel, Nova, or Ambr, then commit all valid results and trigger one re-analysis job.
            </p>
          </div>
          <StatusPill tone="neutral">{formatValue(awaiting.length, { quantity: "count" }).text} awaiting</StatusPill>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <textarea
            aria-label="Paste batch results"
            rows={3}
            disabled={readOnly || busy}
            value={paste}
            onChange={(e) => setPaste(e.target.value)}
            placeholder={"run_001\t4.12\nrun_002\t4100 mg/L\nrun_003\t<LOD"}
            className="w-full rounded-lg border border-border-input bg-bg/60 p-2 font-mono text-caption text-fg placeholder:text-fg-muted"
          />
          <Button type="button" variant="outline" size="sm" disabled={!paste.trim() || readOnly || busy} onClick={applyPaste} className="shrink-0 self-start">
            Apply paste
          </Button>
        </div>

        {awaiting.length > 0 ? (
          <div className="max-h-80 overflow-auto">
            <table className="w-full border-collapse text-left font-mono text-caption tabular-nums">
              <thead>
                <tr className="border-b border-border text-fg-muted">
                  <th className="py-1.5 pr-2">run_id</th>
                  <th className="py-1.5 pr-2">pred at start</th>
                  <th className="py-1.5 pr-2">measured{unit ? ` (${unit})` : ""}</th>
                  <th className="py-1.5">check</th>
                </tr>
              </thead>
              <tbody>
                {awaiting.map((r) => {
                  const d = drafts[r.id];
                  const sp = startPredOf(r);
                  return (
                    <tr key={r.id} className="border-b border-border/60 last:border-0">
                      <td className="py-1.5 pr-2 font-medium text-fg">{r.id}</td>
                      <td className="py-1.5 pr-2 text-fg-muted">
                        {formatValue(sp.pred, { quantity: "score" }).value}
                        {sp.lo != null && sp.hi != null ? ` [${formatValue(sp.lo, { quantity: "score" }).value}, ${formatValue(sp.hi, { quantity: "score" }).value}]` : ""}
                      </td>
                      <td className="py-1.5 pr-2">
                        <Input
                          aria-label={`Measured result for ${r.id}`}
                          value={d?.rawText ?? ""}
                          disabled={readOnly || busy}
                          onChange={(e) => updateCell(r.id, e.target.value)}
                          placeholder="value"
                          className="h-7 w-28 font-mono text-caption"
                        />
                      </td>
                      <td className="py-1.5 text-fg-muted">
                        {!d ? (
                          "awaiting"
                        ) : d.status === "valid" || d.status === "converted" ? (
                          <span className="text-good">{d.note}</span>
                        ) : (
                          <span className="text-warn">{d.note}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}

        {Object.values(drafts).filter((d) => d.status === "unmatched").length > 0 ? (
          <p className="text-caption text-warn">
            Unmatched paste IDs:{" "}
            {Object.values(drafts)
              .filter((d) => d.status === "unmatched")
              .map((d) => d.runId)
              .join(", ")}
          </p>
        ) : null}

        {message ? (
          <p role="status" className={message.tone === "bad" ? "text-caption text-bad" : "text-caption text-good"}>
            {message.text}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" size="sm" disabled={readyRows.length === 0 || busy || readOnly} onClick={() => void commitBatchAndReanalyze()}>
            {busy ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
            Commit batch ({formatValue(readyRows.length, { quantity: "count" }).text} rows) &amp; re-analyze
          </Button>
          <span className="text-caption text-fg-muted">One async re-analysis job after batch commit</span>
        </div>
      </div>

      {/* Right: Track-record gauges + linked parity */}
      <div className="flex flex-col gap-3">
        {parityPoints.length > 0 ? (
          <LinkedPlot
            title="Predicted at start vs actual"
            subtitle="Whiskers = interval locked when run started (click/brush to inspect)"
            xLabel={`actual${unit ? ` (${unit})` : ""}`}
            yLabel={`predicted${unit ? ` (${unit})` : ""}`}
            points={parityPoints}
            diagonal
          />
        ) : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <MetricGauge
            label="Empirical interval coverage"
            valueText={
              empiricalCov != null
                ? `${formatValue(insideHit, { quantity: "count" }).text}/${formatValue(insideKnown.length, { quantity: "count" }).text} = ${formatProb(empiricalCov).text}`
                : "n/a"
            }
            fraction={empiricalCov}
            targetFraction={analysis?.conformal_coverage ?? undefined}
            targetLabel={analysis?.conformal_coverage != null ? `${formatProb(analysis.conformal_coverage).text} target` : "Engine target"}
            healthy={empiricalCov != null ? empiricalCov >= 0.8 : null}
            hint="Runs inside prediction-at-start CI"
          />
          <MetricGauge
            label="Replicate reliability (ICC)"
            valueText={icc != null ? formatCorr(icc).value : "n/a"}
            fraction={icc != null ? Math.max(0, Math.min(1, icc)) : null}
            targetFraction={0.5}
            targetLabel=">= 0.50 target"
            healthy={icc != null ? icc >= 0.5 : null}
            hint="Replicate agreement across rounds"
          />
        </div>
      </div>
    </div>
  );
}
