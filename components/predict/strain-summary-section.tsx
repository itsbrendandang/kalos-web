"use client";

import { useMemo } from "react";
import { AlertTriangle, Info } from "lucide-react";
import { Disclosure } from "@/components/kit/disclosure";
import { Section } from "@/components/kit/section";
import { Badge } from "@/components/ui/badge";
import type { PredictAnalysis } from "@/components/predict/predict-view";
import { targetUnitOf } from "@/lib/api";
import { toStrainSummaryModel } from "@/lib/strain-summary";

/**
 * Per-clone (strain) summary on the Predict page (`analysis.strain_summary`).
 * Separates measured statistics, process-adjusted empirical-Bayes effects
 * (derived), and GP predictions at one shared reference process (predicted).
 * Renders nothing when no clone column was configured (`absent` or `unavailable`).
 */
export function StrainSummarySection({ d, targetName }: { d: PredictAnalysis; targetName: string }) {
  const unit = targetUnitOf(d);
  const model = useMemo(() => toStrainSummaryModel(d.strain_summary, d.target, unit), [d.strain_summary, d.target, unit]);

  if (model.state !== "ready") return null;

  const policyLabel =
    model.policy === "fixed"
      ? `Fixed to ${model.fixedLevel ?? "one clone"} in proposals`
      : model.policy === "factor"
        ? "Included as a factor in proposals"
        : null;

  const hasDiagnostics =
    model.confoundedWith.length > 0 ||
    model.balanceMessages.length > 0 ||
    model.optimumFlags.length > 0 ||
    model.locoText != null ||
    model.refusals.length > 0 ||
    model.adjustedNote != null;

  return (
    <Section
      id="predict-clones"
      title={`Clone comparison (${model.column})`}
      description={`Measured ${targetName}${model.unit ? ` (${model.unit})` : ""}, process-adjusted effects relative to ${model.referenceLevel ?? "the reference clone"}, and model predictions at one shared reference process.`}
    >
      <div className="flex flex-wrap items-center gap-2">
        {policyLabel ? <Badge tone="neutral">{policyLabel}</Badge> : null}
        {model.referenceLevel ? <Badge variant="outline">Reference: {model.referenceLevel}</Badge> : null}
        {model.scalesMixed ? (
          <Badge tone="warn">
            <AlertTriangle aria-hidden />
            Mixed scales (never pooled)
          </Badge>
        ) : null}
      </div>

      {model.fixedLevelNote ? <p className="text-caption text-fg-muted">{model.fixedLevelNote}</p> : null}
      {model.scaleNote ? <p className="text-caption text-fg-muted">{model.scaleNote}</p> : null}

      <div className="overflow-x-auto rounded-xl border border-border bg-surface">
        <table className="w-full border-collapse text-left text-body">
          <thead>
            <tr className="border-b border-border bg-subtle text-caption font-medium text-fg-muted">
              <th scope="col" className="px-3 py-2.5">
                Clone
              </th>
              <th scope="col" className="px-3 py-2.5 text-right">
                Runs
              </th>
              <th scope="col" className="px-3 py-2.5 text-right">
                Measured mean
              </th>
              <th scope="col" className="px-3 py-2.5 text-right">
                Adjusted effect (derived)
              </th>
              <th scope="col" className="px-3 py-2.5 text-right">
                Model at reference (predicted)
              </th>
              <th scope="col" className="px-3 py-2.5">
                Notes
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border tabular-nums">
            {model.rows.map((row) => (
              <tr key={row.label} className="align-top">
                <th scope="row" className="px-3 py-2.5 font-medium text-fg">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span>{row.label}</span>
                    {row.isReference ? <Badge variant="outline">Ref</Badge> : null}
                    {row.isFixed && !row.isReference ? <Badge tone="accent">Fixed</Badge> : null}
                  </div>
                </th>
                <td className="px-3 py-2.5 text-right text-fg">
                  <div>{row.nRuns}</div>
                  {row.nRecipes !== "n/a" ? <div className="text-caption text-fg-muted">{row.nRecipes} recipes</div> : null}
                </td>
                <td className="px-3 py-2.5 text-right">
                  <div className="font-semibold text-fg">{row.measuredMean}</div>
                  {row.measuredInterval ? <div className="text-caption text-fg-muted">{row.measuredInterval}</div> : null}
                  {row.measuredNote ? <div className="text-caption text-fg-muted">{row.measuredNote}</div> : null}
                </td>
                <td className="px-3 py-2.5 text-right">
                  <div className="text-fg">{row.adjustedText}</div>
                  {row.adjustedInterval ? <div className="text-caption text-fg-muted">{row.adjustedInterval}</div> : null}
                  {row.adjustedNote ? <div className="text-caption text-fg-muted">{row.adjustedNote}</div> : null}
                </td>
                <td className="px-3 py-2.5 text-right">
                  <div className="text-accent">{row.gpPredText}</div>
                  {row.gpInterval ? <div className="text-caption text-fg-muted">{row.gpInterval}</div> : null}
                  {row.gpNote ? <div className="text-caption text-fg-muted">{row.gpNote}</div> : null}
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex flex-col gap-1">
                    {row.oofCoverageText ? <span className="text-caption text-fg-muted">Held-out coverage: {row.oofCoverageText}</span> : null}
                    {row.flags.length ? (
                      <ul className="flex flex-col gap-0.5 text-caption text-warn">
                        {row.flags.map((f) => (
                          <li key={f}>{f}</li>
                        ))}
                      </ul>
                    ) : !row.oofCoverageText ? (
                      <span className="text-caption text-fg-muted">None</span>
                    ) : null}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {model.confoundedWith.length > 0 ? (
        <p className="flex items-start gap-2 text-caption text-warn">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>Clone labels are confounded with {model.confoundedWith.join(", ")}. Confounded clones have their adjusted effects withheld.</span>
        </p>
      ) : null}

      {model.optimumFlags.length > 0 ? (
        <p className="flex items-start gap-2 text-caption text-fg-muted">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            Predicted optimum shifts across clones for{" "}
            {model.optimumFlags.map((f) => `${f.input} (${f.levels[0]} vs ${f.levels[1]})`).join("; ")}.
          </span>
        </p>
      ) : null}

      {hasDiagnostics ? (
        <Disclosure
          summary="Clone diagnostics, transfer check and refusals"
          meta={model.refusals.length ? `${model.refusals.length} ${model.refusals.length === 1 ? "refusal" : "refusals"}` : "method details"}
        >
          <div className="flex flex-col gap-3 text-body">
            {model.locoText ? (
              <div>
                <p className="text-label text-fg">Leave-one-clone-out transfer</p>
                <p className="text-body text-fg tabular-nums">{model.locoText}</p>
                {model.locoNote ? <p className="text-caption text-fg-muted">{model.locoNote}</p> : null}
              </div>
            ) : null}
            {model.balanceMessages.length > 0 ? (
              <div>
                <p className="text-label text-fg">Process balance across clones</p>
                <ul className="mt-1 flex list-disc flex-col gap-1 pl-5 text-caption text-fg-muted">
                  {model.balanceMessages.map((msg) => (
                    <li key={msg}>{msg}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {model.refusals.length > 0 ? (
              <div>
                <p className="text-label text-fg">Refusals and withheld statistics</p>
                <ul className="mt-1 flex flex-col gap-1.5 text-caption text-fg-muted">
                  {model.refusals.map((r, i) => (
                    <li key={`${r.code}:${r.level ?? i}`} className="rounded-lg border border-border bg-bg px-3 py-2">
                      <span className="font-medium text-fg">{r.level ? `${r.level}: ` : ""}</span>
                      <span>{r.reason}</span>
                      {r.what_would_fix_it ? <span className="block text-fg-muted">To fix: {r.what_would_fix_it}.</span> : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {model.adjustedNote ? <p className="text-caption text-fg-muted">{model.adjustedNote}</p> : null}
          </div>
        </Disclosure>
      ) : null}
    </Section>
  );
}
