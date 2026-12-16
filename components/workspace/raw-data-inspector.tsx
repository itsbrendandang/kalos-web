"use client";

import { CopyValue } from "@/components/kit/copy-value";
import { ShellSlot } from "@/components/shell/shell-slots";
import { useWorkspaceSelection } from "@/components/workspace/selection-context";
import { formatValue } from "@/lib/num";

const score = (v: number) => formatValue(v, { quantity: "score" }).value;

/**
 * What is selected in a chart or table: each run or proposal with its recipe, values and provenance hash, label and
 * value on one baseline. In the shell it fills the inspector's Selection tab (ShellSlot); alone it renders in place.
 * Every number copies on click with the unrounded value.
 */
export function RawDataInspector() {
  const { selectedRunIds, selectedProposalIndices, runsById, proposalsByIndex, clearSelection } = useWorkspaceSelection();

  const selectedRuns = [...selectedRunIds].map((id) => runsById.get(id)).filter((x): x is NonNullable<typeof x> => Boolean(x));
  const selectedProposals = [...selectedProposalIndices]
    .map((idx) => proposalsByIndex.get(idx))
    .filter((x): x is NonNullable<typeof x> => Boolean(x));
  const total = selectedRunIds.size + selectedProposalIndices.size;

  return (
    <ShellSlot name="inspector">
      <section aria-label="Raw Data Inspector" className="flex flex-col text-body print:hidden">
        <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
          <p className="font-mono text-caption text-fg-muted tabular-nums">
            {selectedRunIds.size} runs · {selectedProposalIndices.size} proposals selected
          </p>
          {total > 0 ? (
            <button type="button" onClick={clearSelection} className="k-link text-caption">
              Clear
            </button>
          ) : null}
        </div>

        {selectedRuns.length === 0 && selectedProposals.length === 0 ? (
          <p className="px-3 py-3 text-caption text-fg-muted">
            Click a point in a chart or a row in the runs table to see its recipe, measured values and provenance hash here. Shift adds to the selection; dragging
            across a chart selects a range.
          </p>
        ) : null}

        {selectedRuns.map((row) => (
          <article key={row.runId} aria-label={`Run ${row.runId}`} className="border-b border-edge px-3 py-3">
            <h3 className="flex items-baseline justify-between gap-2 text-label text-fg">
              <CopyValue value={row.runId} label="run id" className="truncate font-medium">
                {row.runId}
              </CopyValue>
              <span className="shrink-0 text-caption font-normal text-fg-muted">{row.censored ? "Censored" : row.pending ? "Awaiting result" : "Measured run"}</span>
            </h3>
            <dl className="mt-1.5">
              <div className="k-kv">
                <dt>Measured</dt>
                <dd className="font-medium">
                  {row.censored ? (
                    <span className="text-warn">▽ {row.censored}</span>
                  ) : row.pending ? (
                    <span className="font-sans font-normal text-fg-muted">Awaiting result</span>
                  ) : row.measured != null ? (
                    <CopyValue value={String(row.measured)}>{formatValue(row.measured, { unit: row.unit }).text}</CopyValue>
                  ) : (
                    "n/a"
                  )}
                </dd>
              </div>
              <div className="k-kv">
                <dt>Predicted at start</dt>
                <dd>{row.predAtStart != null ? <CopyValue value={String(row.predAtStart)}>{formatValue(row.predAtStart, { unit: row.unit }).text}</CopyValue> : "n/a"}</dd>
              </div>
              {row.loAtStart != null && row.hiAtStart != null ? (
                <div className="k-kv">
                  <dt>Interval at start</dt>
                  <dd>
                    [{formatValue(row.loAtStart, { unit: row.unit }).text}, {formatValue(row.hiAtStart, { unit: row.unit }).text}]
                  </dd>
                </div>
              ) : null}
              {row.clone ? (
                <div className="k-kv">
                  <dt>Clone</dt>
                  <dd>{row.clone}</dd>
                </div>
              ) : null}
              {row.scaleLabel ? (
                <div className="k-kv">
                  <dt>Scale</dt>
                  <dd>{row.scaleLabel}</dd>
                </div>
              ) : null}
              {row.batch ? (
                <div className="k-kv">
                  <dt>Batch</dt>
                  <dd>{row.batch}</dd>
                </div>
              ) : null}
              <div className="k-kv">
                <dt>Source</dt>
                <dd>
                  {row.sourceFile ?? "engine"}
                  {row.hash ? (
                    <>
                      {" · "}
                      <CopyValue value={row.hash} label="provenance hash">
                        {row.hash.slice(0, 10)}
                      </CopyValue>
                    </>
                  ) : null}
                </dd>
              </div>
            </dl>
            {row.recipe ? <Recipe recipe={row.recipe} /> : null}
          </article>
        ))}

        {selectedProposals.map((p) => (
          <article key={p.index} aria-label={`Proposal ${p.label}`} className="border-b border-edge px-3 py-3">
            <h3 className="flex items-baseline justify-between gap-2 text-label text-fg">
              <span className="k-mark font-medium">{p.label}</span>
              <span className="shrink-0 text-caption font-normal text-fg-muted">Proposal · {p.mode}</span>
            </h3>
            <dl className="mt-1.5">
              <div className="k-kv">
                <dt>Predicted</dt>
                <dd>
                  <CopyValue value={String(p.pred)}>{score(p.pred)}</CopyValue>
                </dd>
              </div>
              <div className="k-kv">
                <dt>Interval</dt>
                <dd>{p.lo != null && p.hi != null ? `[${score(p.lo)}, ${score(p.hi)}]` : "n/a"}</dd>
              </div>
              <div className="k-kv">
                <dt>p_feasible</dt>
                <dd>{p.pFeasible != null ? formatValue(p.pFeasible, { quantity: "prob" }).text : "n/a"}</dd>
              </div>
            </dl>
            {p.recipe ? <Recipe recipe={p.recipe} /> : null}
          </article>
        ))}
      </section>
    </ShellSlot>
  );
}

/** The full recipe, one setpoint per row with its column name exactly as in the sheet. */
function Recipe({ recipe }: { recipe: Record<string, number | string> }) {
  return (
    <details open className="mt-2">
      <summary className="k-eyebrow cursor-pointer">Recipe</summary>
      <dl className="mt-1">
        {Object.entries(recipe).map(([k, v]) => (
          <div key={k} className="k-kv">
            <dt className="font-mono">{k}</dt>
            <dd>{typeof v === "number" ? <CopyValue value={String(v)}>{score(v)}</CopyValue> : v}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
