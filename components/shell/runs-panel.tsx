"use client";

import { useEffect, useMemo } from "react";
import { ChevronDown, ChevronUp, Download } from "lucide-react";
import { CopyValue } from "@/components/kit/copy-value";
import { formatTimestamp } from "@/components/kit/source-line";
import { useBoolPref, useNumberPref } from "@/components/shell/use-layout-pref";
import { useWorkspaceSelection, type SelectedRunRow } from "@/components/workspace/selection-context";
import { useOptionalCampaignData } from "@/hooks/use-engine";
import type { CampaignRun } from "@/lib/api";
import { formatProb, formatValue } from "@/lib/num";
import { cn } from "@/lib/utils";

const count = (n: number) => formatValue(n, { quantity: "count" }).text;
const intervalOf = (r: CampaignRun) => (r.prediction_at_start?.available ? r.prediction_at_start.interval : null);

/**
 * The bottom panel: every run this campaign has started, newest first, with the prediction recorded at start and
 * the measured result once there is one. Engine fields only (GET /api/campaigns/{id}); a row selects the run, which
 * the inspector's Selection tab and the linked charts follow. Collapsible, resizable by its top edge, and both
 * are remembered. Hidden on phones, where Validate carries the same runs.
 */
export function RunsPanel() {
  const data = useOptionalCampaignData();
  const [open, setOpen] = useBoolPref("bottom", true);
  const [height, setHeight] = useNumberPref("bottom.h", 208, 120, 480);
  const { selectedRunIds, toggleRun, registerRuns } = useWorkspaceSelection();
  const summary = data?.campaign.data;
  const active = summary?.has_campaign ? summary : null;
  const runs = useMemo(() => (active ? active.pending.slice().sort((a, b) => (b.created_at ?? 0) - (a.created_at ?? 0)) : []), [active]);
  const unit = null;

  useEffect(() => {
    if (runs.length === 0) return;
    registerRuns(
      runs.map(
        (r): SelectedRunRow => ({
          runId: r.id,
          batch: r.round != null ? `round ${r.round}` : null,
          recipe: r.recipe,
          measured: r.result,
          pending: r.awaiting,
          predAtStart: r.prediction_at_start?.available ? r.prediction_at_start.pred : null,
          loAtStart: intervalOf(r)?.lo ?? null,
          hiAtStart: intervalOf(r)?.hi ?? null,
          hash: r.analysis_provenance?.provenance_sha256 ?? null,
        }),
      ),
    );
  }, [runs, registerRuns]);

  if (!data) return null;
  const awaiting = runs.filter((r) => r.awaiting).length;
  const status = !summary ? "Loading runs" : !active ? "No run sheet yet" : runs.length === 0 ? "No runs started yet" : `${count(runs.length)} started · ${count(awaiting)} awaiting a result`;

  function downloadCsv() {
    const head = ["run_id", "round", "mode", "status", "predicted_at_start", "interval_lo", "interval_hi", "interval_coverage", "measured", "residual", "started_utc"];
    const rows = runs.map((r) => {
      const iv = intervalOf(r);
      return [r.id, r.round ?? "", r.mode, r.awaiting ? "awaiting" : "measured", r.prediction_at_start?.available ? r.prediction_at_start.pred : "", iv?.lo ?? "", iv?.hi ?? "", iv?.coverage ?? "", r.result ?? "", r.residual ?? "", r.created_at ? formatTimestamp(r.created_at) : ""];
    });
    const csv = [head, ...rows].map((row) => row.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `runs-${data?.campaignId ?? "campaign"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section aria-label="Runs" className="hidden shrink-0 flex-col bg-surface md:flex print:hidden" style={open ? { height } : undefined}>
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize runs panel"
        aria-valuemin={120}
        aria-valuemax={480}
        aria-valuenow={height}
        tabIndex={open ? 0 : -1}
        data-axis="y"
        className={cn("k-resize", !open && "pointer-events-none")}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          e.currentTarget.dataset.dragging = "true";
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.dataset.dragging === "true") setHeight(window.innerHeight - e.clientY);
        }}
        onPointerUp={(e) => {
          e.currentTarget.dataset.dragging = "false";
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp") setHeight(height + 24);
          if (e.key === "ArrowDown") setHeight(height - 24);
        }}
      />
      <div className="flex h-9 shrink-0 items-center gap-3 px-3">
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex items-center gap-1.5 rounded-md text-label text-fg">
          {open ? <ChevronDown className="size-4 text-fg-muted" aria-hidden /> : <ChevronUp className="size-4 text-fg-muted" aria-hidden />}
          Runs
        </button>
        <p className="min-w-0 flex-1 truncate text-caption text-fg-muted tabular-nums">{status}</p>
        <button
          type="button"
          onClick={downloadCsv}
          disabled={runs.length === 0}
          title={runs.length === 0 ? "Nothing to download: this campaign has not started a run" : "Download these runs as CSV"}
          className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-caption text-fg-muted hover:bg-hover hover:text-fg disabled:pointer-events-auto disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-fg-muted"
        >
          <Download className="size-3.5" aria-hidden />
          CSV
        </button>
      </div>
      {open ? (
        <div className="relative min-h-0 flex-1 overflow-auto border-t border-edge">
          {runs.length === 0 ? (
            <p className="px-3 py-4 text-caption text-fg-muted">{active ? "Runs appear here once a proposed batch is approved and started on Predict." : status}</p>
          ) : (
            <table className="k-table">
              <thead>
                <tr>
                  <th scope="col">Run</th>
                  <th scope="col">Round</th>
                  <th scope="col">Kind</th>
                  <th scope="col">Status</th>
                  <th scope="col" className="num">
                    Predicted at start
                  </th>
                  <th scope="col" className="num">
                    Interval
                  </th>
                  <th scope="col" className="num">
                    Measured
                  </th>
                  <th scope="col" className="num">
                    Measured − predicted
                  </th>
                  <th scope="col">Started</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((r) => {
                  const iv = intervalOf(r);
                  const pas = r.prediction_at_start?.available ? r.prediction_at_start : null;
                  return (
                    <tr
                      key={r.id}
                      data-clickable="true"
                      aria-selected={selectedRunIds.has(r.id)}
                      onClick={(e) => {
                        toggleRun(r.id, e.shiftKey || e.metaKey || e.ctrlKey);
                      }}
                    >
                      <td>
                        <CopyValue value={r.id} label="run id">
                          {r.id.slice(0, 8)}
                        </CopyValue>
                      </td>
                      <td className="k-num">{r.round != null ? count(r.round) : "n/a"}</td>
                      <td>{r.mode === "explore" ? "Explore" : "Exploit"}</td>
                      <td>{r.awaiting ? "Awaiting result" : "Measured"}</td>
                      <td className="num">{pas ? <CopyValue value={String(pas.pred)}>{formatValue(pas.pred, { unit }).text}</CopyValue> : "n/a"}</td>
                      <td className="num text-fg-muted">
                        {iv ? `[${formatValue(iv.lo, { unit }).text}, ${formatValue(iv.hi, { unit }).text}] ${formatProb(iv.coverage).text}` : "n/a"}
                      </td>
                      <td className="num font-medium">{r.result != null ? <CopyValue value={String(r.result)}>{formatValue(r.result, { unit }).text}</CopyValue> : "Awaiting result"}</td>
                      <td className="num">{r.residual != null ? formatValue(r.residual, { unit }).text : "n/a"}</td>
                      <td className="k-num text-fg-muted">{formatTimestamp(r.created_at)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      ) : null}
    </section>
  );
}
