"use client";

import { useState } from "react";
import { Pencil, RotateCcw, TriangleAlert } from "lucide-react";
import { Disclosure } from "@/components/kit/disclosure";
import { ElapsedProgress } from "@/components/kit/job-progress";
import { Panel } from "@/components/kit/section";
import { Verdict } from "@/components/kit/verdict";
import { ExampleBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TwinTrajectoryChart } from "@/components/viz/charts/twin-trajectory";
import { RefusalBlock } from "@/components/viz/refusal";
import { formatValue } from "@/lib/num";
import {
  CHANNELS,
  CHANNEL_LABEL,
  dataKindPhrase,
  identifiabilityPhrase,
  type Channel,
  type SheetRun,
  type TwinFinal,
  type TwinPrediction,
  type TwinReport,
  type TwinValidation,
} from "@/lib/twin";
import { CHANNEL_UNIT, bandLabel, twinTrajectory } from "@/lib/viz-data/twin-trajectory";

/** Central value at the precision its band supports, and the band's two edges at the same precision. */
function finalParts(f: TwinFinal | undefined, unit: string): { central: string; band: string | null } {
  if (!f || f.central == null) return { central: "n/a", band: null };
  const half = f.lower != null && f.upper != null ? (f.upper - f.lower) / 2 : null;
  const c = formatValue(f.central, { unit, basis: "predicted", uncertainty: half });
  const band =
    f.lower != null && f.upper != null ? `${formatValue(f.lower, { decimals: c.decimals }).value} to ${formatValue(f.upper, { decimals: c.decimals }).value}` : null;
  return { central: c.text, band };
}

export function TwinReportView({
  report,
  runs,
  example,
  onEdit,
  onReset,
  onValidate,
  validating,
}: {
  report: TwinReport;
  runs: SheetRun[];
  example: boolean;
  onEdit: () => void;
  onReset: () => void;
  /** Runs the leave-one-run-out check (a second, slower request). */
  onValidate: () => void;
  validating: number | null;
}) {
  const predicted = report.predictions.filter((p) => p.status === "predicted");
  const [selected, setSelected] = useState<string | null>(predicted[0]?.label ?? null);
  const [channel, setChannel] = useState<Channel>("P");
  const current = predicted.find((p) => p.label === selected) ?? predicted[0] ?? null;
  const pastMeasured = report.data_kinds.length === 1 && report.data_kinds[0] === "measured";
  const chart = current ? twinTrajectory(runs, current, channel, pastMeasured) : null;
  const level = report.model.level;
  const top = predicted[0];
  const topFinal = top ? finalParts(top.final.P, CHANNEL_UNIT) : null;
  const canPredict = report.twin.can_predict;
  const weak = report.twin.identifiability !== "identifiable";
  const topOutside = (top?.extrapolation.length ?? 0) > 0;

  return (
    <div className="flex flex-col gap-6">
      <Panel className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          {example ? (
            <div>
              <ExampleBadge />
            </div>
          ) : null}
          {!canPredict ? (
            <RefusalBlock
              title="Kalos did not predict the proposed runs"
              reasons={[report.twin.reason ?? "The engine gave no reason."]}
              fix={report.twin.fix ? [report.twin.fix] : undefined}
            />
          ) : top && topFinal ? (
            <Verdict
              tone={weak || topOutside ? "warn" : "neutral"}
              detailLabel="What this rests on"
              detail={
                <div className="flex max-w-[68ch] flex-col gap-2">
                  <p>{identifiabilityPhrase(report.twin.identifiability)}</p>
                  <p>{report.model.note}</p>
                  {report.twin.identifiability_reason ? <p>Engine wording: {report.twin.identifiability_reason}</p> : null}
                </div>
              }
            >
              Highest predicted final product: {top.label}, {topFinal.central}
              {topFinal.band ? ` (${bandLabel(level)}: ${topFinal.band})` : ""}.{" "}
              {topOutside
                ? "It is outside the range of the fitted runs, so the model has no evidence for it; the band does not cover that."
                : "This is a model prediction, not a lab result."}
            </Verdict>
          ) : (
            <Verdict tone={weak ? "warn" : "neutral"}>
              The model was fitted to {report.runs.length} {report.runs.length === 1 ? "run" : "runs"}. No proposed run was sent, so nothing was predicted.
            </Verdict>
          )}
          <p className="text-body text-fg-muted">
            {dataKindPhrase(report.data_kinds)} {canPredict ? identifiabilityPhrase(report.twin.identifiability) : ""}
          </p>
        </div>

        {chart && current ? (
          <div className="flex flex-col gap-3 border-t border-border pt-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {predicted.length > 1 ? (
                <Tabs value={current.label} onValueChange={(v) => setSelected(String(v))}>
                  <TabsList aria-label="Proposed run">
                    {predicted.map((p) => (
                      <TabsTrigger key={p.label} value={p.label}>
                        {p.label}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                </Tabs>
              ) : (
                <span />
              )}
              <Tabs value={channel} onValueChange={(v) => setChannel(v as Channel)}>
                <TabsList aria-label="Quantity">
                  {CHANNELS.map((c) => (
                    <TabsTrigger key={c} value={c}>
                      {CHANNEL_LABEL[c]}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
            </div>
            <TwinTrajectoryChart
              data={chart}
              demo={example}
              footer={`From: the uploaded sheet (${report.runs.length} runs) and the engine's fed-batch model, feed at ${formatValue(report.model.s_feed_g_l, { quantity: "setting", unit: "g/L" }).text}. The band covers parameter uncertainty and measurement noise only.`}
            />
          </div>
        ) : null}

        {report.predictions.length > 0 ? <RankTable predictions={report.predictions} level={level} /> : null}

        {canPredict ? (
          <Disclosure summary="How the band is made">
            <div className="flex max-w-[68ch] flex-col gap-2 text-body text-fg-muted">
              <p>
                The band comes from the fitted model alone: it spreads the uncertainty in the fitted parameters and the scatter of the past runs
                around the fit. It does not know how wrong the model itself may be for your culture, so check it against held-out runs below.
              </p>
              {top ? <p>Engine wording: {top.method}. {top.caveat}</p> : null}
            </div>
          </Disclosure>
        ) : null}
        {report.twin.parameters ? <Parameters report={report} /> : null}

        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-6">
          <Button variant="outline" size="sm" onClick={onEdit}>
            <Pencil />
            Change the inputs
          </Button>
          <Button variant="ghost" size="sm" onClick={onReset}>
            <RotateCcw />
            New sheet
          </Button>
        </div>
      </Panel>

      <ValidationBlock report={report} onValidate={onValidate} validating={validating} />
    </div>
  );
}

function RankTable({ predictions, level }: { predictions: TwinPrediction[]; level: number }) {
  return (
    <div className="flex flex-col gap-2 border-t border-border pt-6">
      <h3 className="text-heading text-fg">Proposed runs, highest predicted final product first</h3>
      <div className="overflow-x-auto">
        <table className="k-table w-full text-body">
          <thead>
            <tr className="border-b border-border text-left text-label text-fg-muted">
              <th scope="col" className="py-2 pr-4 font-medium">Proposed run</th>
              <th scope="col" className="py-2 pr-4 text-right font-medium">Final product, predicted</th>
              <th scope="col" className="py-2 pr-4 text-right font-medium">{bandLabel(level)}</th>
              <th scope="col" className="py-2 pr-4 text-right font-medium">Final biomass, predicted</th>
              <th scope="col" className="py-2 pr-4 text-right font-medium">Final volume</th>
              <th scope="col" className="py-2 font-medium">Inside the fitted range</th>
            </tr>
          </thead>
          <tbody>
            {predictions.map((p) => {
              if (p.status !== "predicted") {
                return (
                  <tr key={p.label} className="border-b border-line align-top last:border-0">
                    <td className="py-2 pr-4 text-fg">{p.label}</td>
                    <td colSpan={5} className="py-2 text-fg-muted">
                      Not judged. {p.reason} {p.fix ? `To fix: ${p.fix}.` : ""}
                    </td>
                  </tr>
                );
              }
              const product = finalParts(p.final.P, CHANNEL_UNIT);
              const biomass = finalParts(p.final.X, CHANNEL_UNIT);
              return (
                <tr key={p.label} className="border-b border-line align-top last:border-0">
                  <td className="py-2 pr-4 text-fg">{p.label}</td>
                  <td className="py-2 pr-4 text-right tabular-nums text-fg">{product.central}</td>
                  <td className="py-2 pr-4 text-right tabular-nums text-fg-muted">{product.band ?? "n/a"}</td>
                  <td className="py-2 pr-4 text-right tabular-nums text-fg">{biomass.central}</td>
                  <td className="py-2 pr-4 text-right tabular-nums text-fg">{formatValue(p.final_volume_l, { quantity: "setting", unit: "L" }).text}</td>
                  <td className="min-w-64 py-2 whitespace-normal text-fg">
                    {p.extrapolation.length === 0 ? (
                      "Yes"
                    ) : (
                      <span className="flex flex-col gap-1">
                        <span className="flex items-center gap-1.5">
                          <TriangleAlert className="size-4 shrink-0 text-warn" aria-hidden />
                          No: the model has not seen conditions like these
                        </span>
                        {p.extrapolation.map((note) => (
                          <span key={note} className="text-caption text-fg-muted">
                            {note}
                          </span>
                        ))}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="max-w-[68ch] text-caption text-fg-muted">
        The order is the model&apos;s. Where two bands overlap, these runs do not tell the proposed runs apart.
      </p>
    </div>
  );
}

function Parameters({ report }: { report: TwinReport }) {
  const params = Object.entries(report.twin.parameters ?? {});
  return (
    <Disclosure summary="Fitted model parameters" meta={`${params.length} parameters`}>
      <div className="flex flex-col gap-2">
        <div className="overflow-x-auto">
          <table className="w-full text-caption">
            <thead>
              <tr className="border-b border-border text-left text-fg-muted">
                <th scope="col" className="py-1.5 pr-3 font-medium">Parameter</th>
                <th scope="col" className="py-1.5 pr-3 text-right font-medium">Estimate</th>
                <th scope="col" className="py-1.5 pr-3 text-right font-medium">Interval</th>
                <th scope="col" className="py-1.5 font-medium">Note</th>
              </tr>
            </thead>
            <tbody>
              {params.map(([name, p]) => {
                const half = p.ci_lower != null && p.ci_upper != null ? (p.ci_upper - p.ci_lower) / 2 : null;
                const est = formatValue(p.estimate, { uncertainty: half });
                return (
                  <tr key={name} className="border-b border-line last:border-0">
                    <td className="py-1.5 pr-3 font-mono text-code text-fg">{name}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums text-fg">{est.text}</td>
                    <td className="py-1.5 pr-3 text-right tabular-nums text-fg-muted">
                      {p.ci_lower != null && p.ci_upper != null
                        ? `${formatValue(p.ci_lower, { decimals: est.decimals }).value} to ${formatValue(p.ci_upper, { decimals: est.decimals }).value}`
                        : "n/a"}
                    </td>
                    <td className="py-1.5 text-fg-muted">{p.at_bound ? "At the edge of the allowed range: read it as a limit, not a value" : ""}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {report.twin.parameter_ci_caveat ? <p className="max-w-[68ch] text-caption text-fg-muted">Engine wording: {report.twin.parameter_ci_caveat}</p> : null}
      </div>
    </Disclosure>
  );
}

function ValidationBlock({ report, onValidate, validating }: { report: TwinReport; onValidate: () => void; validating: number | null }) {
  const v = report.validation;
  return (
    <section aria-labelledby="twin-check-title" className="flex flex-col gap-3">
      <div>
        <h3 id="twin-check-title" className="text-heading text-fg">
          Check against held-out runs
        </h3>
        <p className="mt-0.5 max-w-[68ch] text-body text-fg-muted">
          Each past run is set aside in turn and predicted from the others. This is the only evidence of how the twin does on a run it has not
          seen.
        </p>
      </div>
      {validating != null ? (
        <ElapsedProgress
          title="Refitting with each run held out"
          note="The engine refits the model once per run in a single request and reports no progress steps, so only the elapsed time is shown."
          startedAt={validating}
        />
      ) : v ? (
        <ValidationResult v={v} />
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" onClick={onValidate}>
            Run the check
          </Button>
          <p className="text-body text-fg-muted">Not run yet. It refits the model once per run and usually takes about a minute.</p>
        </div>
      )}
    </section>
  );
}

function ValidationResult({ v }: { v: TwinValidation }) {
  if (v.status !== "measured") {
    return <RefusalBlock title="The check could not be scored" reasons={[v.reason || "The engine gave no reason."]} fix={v.fix ? [v.fix] : undefined} />;
  }
  return (
    <div className="flex flex-col gap-3">
      <p className="text-body text-fg">
        {formatValue(v.band_hit_rate, { quantity: "pct" }).text} of the held-out values (biomass, substrate and product at{" "}
        {formatValue(v.n_points, { quantity: "count" }).text} time points, over {formatValue(v.n_runs, { quantity: "count" }).text} runs) fell
        inside the {bandLabel(v.level)}.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-body">
          <thead>
            <tr className="border-b border-border text-left text-label text-fg-muted">
              <th scope="col" className="py-2 pr-4 font-medium">Held-out run</th>
              <th scope="col" className="py-2 pr-4 text-right font-medium">Final product in the sheet</th>
              <th scope="col" className="py-2 pr-4 text-right font-medium">Final product, predicted</th>
              <th scope="col" className="py-2 pr-4 font-medium">Sheet value inside the band</th>
              <th scope="col" className="py-2 text-right font-medium">Time points inside the band</th>
            </tr>
          </thead>
          <tbody>
            {v.per_run.map((r) => (
              <tr key={r.run} className="border-b border-line last:border-0">
                <td className="py-2 pr-4 text-fg">{r.run}</td>
                {r.status === "predicted" ? (
                  <>
                    <td className="py-2 pr-4 text-right font-semibold tabular-nums text-fg">{formatValue(r.final_product_observed, { unit: CHANNEL_UNIT }).text}</td>
                    <td className="py-2 pr-4 text-right tabular-nums text-fg">{formatValue(r.final_product_predicted, { unit: CHANNEL_UNIT, basis: "predicted" }).text}</td>
                    <td className="py-2 pr-4 text-fg">{r.final_product_in_band ? "Yes" : "No"}</td>
                    <td className="py-2 text-right tabular-nums text-fg">{formatValue(r.band_hit_rate, { quantity: "pct" }).text}</td>
                  </>
                ) : (
                  <td colSpan={4} className="py-2 text-fg-muted">
                    Not judged. {r.reason}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="max-w-[68ch] text-caption text-fg-muted">
        With only a few runs this rate is rough, and it says nothing about conditions unlike these runs.
      </p>
      <Disclosure summary="Engine wording">
        <p className="max-w-[68ch] text-body text-fg-muted">{v.note}</p>
      </Disclosure>
    </div>
  );
}
