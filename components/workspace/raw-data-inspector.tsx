"use client";

import { ChevronDown, ChevronUp, X } from "lucide-react";
import { useWorkspaceSelection } from "@/components/workspace/selection-context";
import { Button } from "@/components/ui/button";
import { formatValue } from "@/lib/num";

export function RawDataInspector() {
  const {
    selectedRunIds,
    selectedProposalIndices,
    inspectorOpen,
    setInspectorOpen,
    runsById,
    proposalsByIndex,
    clearSelection,
  } = useWorkspaceSelection();

  const selectedRuns = [...selectedRunIds].map((id) => runsById.get(id)).filter((x): x is NonNullable<typeof x> => Boolean(x));
  const selectedProposals = [...selectedProposalIndices]
    .map((idx) => proposalsByIndex.get(idx))
    .filter((x): x is NonNullable<typeof x> => Boolean(x));
  const total = selectedRunIds.size + selectedProposalIndices.size;

  return (
    <section
      aria-label="Raw Data Inspector"
      className="mt-8 rounded-xl border border-border bg-surface text-body print:hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
        <button
          type="button"
          onClick={() => setInspectorOpen(!inspectorOpen)}
          className="flex items-center gap-2 text-left text-label font-medium text-fg"
          aria-expanded={inspectorOpen}
        >
          {inspectorOpen ? <ChevronDown className="size-4 text-fg-muted" aria-hidden /> : <ChevronUp className="size-4 text-fg-muted" aria-hidden />}
          <span>Raw Data Inspector</span>
          <span className="font-mono text-caption text-fg-muted tabular-nums">
            {selectedRunIds.size} runs · {selectedProposalIndices.size} proposals selected
          </span>
        </button>
        <div className="flex items-center gap-3">
          <span className="hidden text-caption text-fg-muted sm:inline">Click a point or drag across a chart · Shift adds</span>
          {total > 0 ? (
            <Button type="button" variant="outline" size="sm" onClick={clearSelection}>
              <X className="size-3.5" aria-hidden />
              Clear
            </Button>
          ) : null}
        </div>
      </div>

      {inspectorOpen ? (
        <div className="border-t border-border px-4 py-3">
          {selectedRuns.length === 0 && selectedProposals.length === 0 ? (
            <p className="text-caption text-fg-muted">
              Select a run, proposal star, or operating-range box in any chart to inspect its underlying recipe, measured values, and provenance hash.
            </p>
          ) : (
            <div className="flex flex-col gap-3 overflow-x-auto">
              {selectedRuns.length > 0 ? (
                <table className="w-full border-collapse text-left font-mono text-caption tabular-nums">
                  <thead>
                    <tr className="border-b border-border text-fg-muted">
                      <th className="py-1.5 pr-3">run_id</th>
                      <th className="py-1.5 pr-3">clone</th>
                      <th className="py-1.5 pr-3">scale</th>
                      <th className="py-1.5 pr-3">batch</th>
                      <th className="py-1.5 pr-3">recipe</th>
                      <th className="py-1.5 pr-3">measured</th>
                      <th className="py-1.5 pr-3">pred at start</th>
                      <th className="py-1.5">source / hash</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedRuns.map((row) => (
                      <tr key={row.runId} className="border-b border-border/60 last:border-0">
                        <td className="py-1.5 pr-3 font-medium text-fg">{row.runId}</td>
                        <td className="py-1.5 pr-3 text-fg">{row.clone ?? "—"}</td>
                        <td className="py-1.5 pr-3 text-fg">{row.scaleLabel ?? "—"}</td>
                        <td className="py-1.5 pr-3 text-fg-muted">{row.batch ?? "—"}</td>
                        <td className="max-w-xs truncate py-1.5 pr-3 text-fg-muted">
                          {row.recipe
                            ? Object.entries(row.recipe)
                                .slice(0, 4)
                                .map(([k, v]) => `${k}=${typeof v === "number" ? formatValue(v, { quantity: "score" }).value : v}`)
                                .join(" · ")
                            : "—"}
                        </td>
                        <td className="py-1.5 pr-3 text-fg">
                          {row.censored ? (
                            <span className="text-warn">▽ {row.censored}</span>
                          ) : row.pending ? (
                            <span className="text-fg-muted">pending</span>
                          ) : row.measured != null ? (
                            formatValue(row.measured, { unit: row.unit }).text
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="py-1.5 pr-3 text-fg-muted">
                          {row.predAtStart != null ? formatValue(row.predAtStart, { unit: row.unit }).text : "—"}
                        </td>
                        <td className="py-1.5 text-fg-muted">
                          {row.sourceFile ?? "engine"}
                          {row.hash ? ` · ${row.hash.slice(0, 10)}` : ""}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : null}

              {selectedProposals.length > 0 ? (
                <table className="w-full border-collapse text-left font-mono text-caption tabular-nums">
                  <thead>
                    <tr className="border-b border-border text-fg-muted">
                      <th className="py-1.5 pr-3">proposal</th>
                      <th className="py-1.5 pr-3">mode</th>
                      <th className="py-1.5 pr-3">pred</th>
                      <th className="py-1.5 pr-3">interval</th>
                      <th className="py-1.5 pr-3">p_feasible</th>
                      <th className="py-1.5">recipe</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedProposals.map((p) => (
                      <tr key={p.index} className="border-b border-border/60 last:border-0">
                        <td className="py-1.5 pr-3 font-medium text-accent">{p.label}</td>
                        <td className="py-1.5 pr-3 text-fg">{p.mode}</td>
                        <td className="py-1.5 pr-3 text-fg">{formatValue(p.pred, { quantity: "score" }).value}</td>
                        <td className="py-1.5 pr-3 text-fg-muted">
                          {p.lo != null && p.hi != null
                            ? `[${formatValue(p.lo, { quantity: "score" }).value}, ${formatValue(p.hi, { quantity: "score" }).value}]`
                            : "—"}
                        </td>
                        <td className="py-1.5 pr-3 text-fg">{p.pFeasible != null ? formatValue(p.pFeasible, { quantity: "prob" }).text : "—"}</td>
                        <td className="max-w-xs truncate py-1.5 text-fg-muted">
                          {p.recipe
                            ? Object.entries(p.recipe)
                                .slice(0, 4)
                                .map(([k, v]) => `${k}=${formatValue(v, { quantity: "score" }).value}`)
                                .join(" · ")
                            : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : null}
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}
