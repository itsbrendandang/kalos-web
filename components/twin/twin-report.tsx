"use client";

import { useState } from "react";
import type React from "react";
import { Pencil, RotateCcw, TriangleAlert } from "lucide-react";
import { Disclosure } from "@/components/kit/disclosure";
import { ElapsedProgress } from "@/components/kit/job-progress";
import { ShellSlot } from "@/components/shell/shell-slots";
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
  const nRuns = formatValue(report.runs.length, { quantity: "count" }).text;

  return (
    <div className="flex flex-col">
      {/* The region header: what was fitted, what the data is, and the two ways back. */}
      <ShellSlot name="header">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 py-1">
          <p className="min-w-0 truncate text-caption text-fg-muted">
            Fed-batch model fitted to {nRuns} {report.runs.length === 1 ? "run" : "runs"}
            {predicted.length > 0 ? ` · ${formatValue(predicted.length, { quantity: "count" }).text} proposed ${predicted.length === 1 ? "run" : "runs"} predicted` : ""}
          </p>
          {example ? <ExampleBadge /> : <span className="k-mark text-caption">{pastMeasured ? "Measured runs" : "Simulated runs"}</span>}
          <span className="ml-auto flex shrink-0 items-center gap-1 print:hidden">
            <Button variant="outline" size="sm" onClick={onEdit}>
              <Pencil />
              Change the inputs
            </Button>
            <Button variant="ghost" size="sm" onClick={onReset}>
              <RotateCcw />
              New sheet
            </Button>
          </span>
        </div>
      </ShellSlot>

      <div className="k-section flex flex-col gap-2">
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
            The model was fitted to {nRuns} {report.runs.length === 1 ? "run" : "runs"}. No proposed run was sent, so nothing was predicted.
          </Verdict>
        )}
        <p className="text-body text-fg-muted">
          {dataKindPhrase(report.data_kinds)} {canPredict ? identifiabilityPhrase(report.twin.identifiability) : ""}
        </p>
      </div>

      {chart && current ? (
        <div className="k-section grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">
          {/* The proposed runs as a list, as the demo lists its systems: the current row is the brand fill. */}
          <nav aria-label="Proposed run" className="flex min-w-0 flex-col gap-px">
            <p className="k-eyebrow px-2 pb-1">Proposed runs</p>
            {predicted.map((p) => {
              const f = finalParts(p.final.P, CHANNEL_UNIT);
              const outside = p.extrapolation.length > 0;
              return (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => setSelected(p.label)}
                  aria-current={p.label === current.label ? "page" : undefined}
                  className="k-side-row w-full"
                  // .k-side-row is unlayered CSS (a one-line row); this two-line row overrides its axis inline.
                  style={{ flexDirection: "column", alignItems: "stretch", gap: 2, paddingBlock: 6, textAlign: "left" }}
                >
                  <span className="truncate text-label text-fg">{p.label}</span>
                  <span className="flex items-baseline justify-between gap-2 text-caption">
                    <span className="k-num">{f.central}</span>
                    <span className="k-status" data-tone={outside ? "warn" : undefined}>
                      {outside ? <TriangleAlert className="size-3.5" aria-hidden /> : null}
                      {outside ? "outside range" : "in range"}
                    </span>
                  </span>
                </button>
              );
            })}
          </nav>
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex justify-end">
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
              footer={`From: the uploaded sheet (${nRuns} runs) and the engine's fed-batch model, feed at ${formatValue(report.model.s_feed_g_l, { quantity: "setting", unit: "g/L" }).text}. The band covers parameter uncertainty and measurement noise only.`}
            />
          </div>
        </div>
      ) : null}

      {report.predictions.length > 0 ? <RankTable predictions={report.predictions} level={level} current={current?.label ?? null} onSelect={setSelected} /> : null}

      <ValidationBlock report={report} onValidate={onValidate} validating={validating} />

      <ShellSlot name="inspector">
        <FitInspector report={report} current={current} level={level} />
      </ShellSlot>
    </div>
  );
}

/** A panel header row over a table: title, count, and a quiet action, as the runs panel has. */
function TableHead({ id, title, count, children }: { id: string; title: string; count?: number; children?: React.ReactNode }) {
  return (
    <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-1">
      <h3 id={id} className="text-label text-fg">
        {title}
        {count != null ? <span className="k-num text-fg-muted"> · {formatValue(count, { quantity: "count" }).text}</span> : null}
      </h3>
      {children}
    </div>
  );
}

function downloadCsv(name: string, rows: (string | number | null)[][]) {
  const cell = (v: string | number | null) => (v == null ? "" : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const url = URL.createObjectURL(new Blob([rows.map((r) => r.map(cell).join(",")).join("\n") + "\n"], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

function RankTable({ predictions, level, current, onSelect }: { predictions: TwinPrediction[]; level: number; current: string | null; onSelect: (label: string) => void }) {
  /** The engine's unrounded values, one row per proposed run. */
  const csv = () =>
    downloadCsv("twin-proposed-runs.csv", [
      ["proposed_run", "status", "kind", "wet_lab_verified", "final_product_g_L", "band_lower", "band_upper", "band_level", "final_biomass_g_L", "final_volume_L", "outside_fitted_range"],
      ...predictions.map((p) => [p.label, p.status, p.kind, String(p.wet_lab_verified), p.final.P?.central ?? null, p.final.P?.lower ?? null, p.final.P?.upper ?? null, p.level, p.final.X?.central ?? null, p.final_volume_l, p.extrapolation.join("; ")]),
    ]);
  return (
    <section aria-labelledby="twin-rank-title" className="k-section flex flex-col gap-1">
      <TableHead id="twin-rank-title" title="Proposed runs, highest predicted final product first" count={predictions.length}>
        <button type="button" onClick={csv} className="k-link text-caption print:hidden">
          Download CSV
        </button>
      </TableHead>
      <div className="overflow-x-auto">
        <table className="k-table">
          <thead>
            <tr>
              <th scope="col">Proposed run</th>
              <th scope="col" className="num">Final product, predicted</th>
              <th scope="col" className="num">{bandLabel(level)}</th>
              <th scope="col" className="num">Final biomass, predicted</th>
              <th scope="col" className="num">Final volume</th>
              <th scope="col">Inside the fitted range</th>
            </tr>
          </thead>
          <tbody>
            {predictions.map((p) => {
              if (p.status !== "predicted") {
                return (
                  <tr key={p.label}>
                    <td className="text-fg">{p.label}</td>
                    <td colSpan={5} className="text-fg-muted" style={{ whiteSpace: "normal" }}>
                      Not judged. {p.reason} {p.fix ? `To fix: ${p.fix}.` : ""}
                    </td>
                  </tr>
                );
              }
              const product = finalParts(p.final.P, CHANNEL_UNIT);
              const biomass = finalParts(p.final.X, CHANNEL_UNIT);
              return (
                <tr key={p.label} data-clickable="true" aria-selected={p.label === current} onClick={() => onSelect(p.label)}>
                  <td className="text-fg">{p.label}</td>
                  <td className="num text-fg">{product.central}</td>
                  <td className="num text-fg-muted">{product.band ?? "n/a"}</td>
                  <td className="num text-fg">{biomass.central}</td>
                  <td className="num text-fg">{formatValue(p.final_volume_l, { quantity: "setting", unit: "L" }).text}</td>
                  <td className="min-w-64 text-fg" style={{ whiteSpace: "normal" }}>
                    {p.extrapolation.length === 0 ? (
                      "Yes"
                    ) : (
                      <span className="flex flex-col gap-1">
                        <span className="flex items-center gap-1.5">
                          <TriangleAlert className="size-3.5 shrink-0 text-warn" aria-hidden />
                          No: the model has not seen conditions like these
                        </span>
                        {p.extrapolation.map((note) => (
                          <span key={note} className="text-fg-muted">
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
      <p className="max-w-[68ch] pt-1 text-caption text-fg-muted">
        The order is the model&apos;s. Where two bands overlap, these runs do not tell the proposed runs apart.
      </p>
    </section>
  );
}

/** The fit and the selected proposed run, label and value on one baseline: the inspector's Selection tab in the shell. */
function FitInspector({ report, current, level }: { report: TwinReport; current: TwinPrediction | null; level: number }) {
  const t = report.twin;
  const params = Object.entries(t.parameters ?? {});
  const kv = (label: string, value: React.ReactNode) => (
    <div className="k-kv" key={label}>
      <dt title={label}>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
  const sans = (text: string) => <span className="font-sans">{text}</span>;
  return (
    <section aria-label="Fit details" className="flex flex-col text-body print:hidden">
      <div className="border-b border-edge px-3 py-3">
        <h3 className="text-label text-fg">Fit</h3>
        <dl className="mt-1.5">
          {kv("Runs fitted", formatValue(report.runs.length, { quantity: "count" }).text)}
          {kv("Data", sans(report.data_kinds.length === 1 ? (report.data_kinds[0] === "measured" ? "measured" : "simulated") : "mixed"))}
          {kv("Parameters pinned down", sans(t.identifiability ?? "not reported"))}
          {t.fit_nrmse != null ? kv("Fit error (normalised RMSE)", formatValue(t.fit_nrmse, { fallbackSigFigs: 3 }).value) : null}
          {kv("Feed concentration", formatValue(report.model.s_feed_g_l, { quantity: "setting", unit: "g/L" }).text)}
        </dl>
      </div>
      {current ? (
        <div className="border-b border-edge px-3 py-3">
          <h3 className="truncate text-label text-fg">{current.label}</h3>
          <p className="text-caption text-fg-muted">Predicted, not measured. {bandLabel(level)} in brackets.</p>
          <dl className="mt-1.5">
            {(["P", "X", "S"] as const).map((c) => {
              const f = finalParts(current.final[c], CHANNEL_UNIT);
              return kv(`Final ${CHANNEL_LABEL[c].toLowerCase()}`, `${f.central}${f.band ? ` [${f.band}]` : ""}`);
            })}
            {kv("Final volume", formatValue(current.final_volume_l, { quantity: "setting", unit: "L" }).text)}
            {kv("Inside the fitted range", sans(current.extrapolation.length === 0 ? "yes" : "no"))}
          </dl>
        </div>
      ) : null}
      {params.length > 0 ? (
        <div className="border-b border-edge px-3 py-3">
          <h3 className="text-label text-fg">Fitted parameters</h3>
          <dl className="mt-1.5">
            {params.map(([name, p]) => {
              const half = p.ci_lower != null && p.ci_upper != null ? (p.ci_upper - p.ci_lower) / 2 : null;
              const est = formatValue(p.estimate, { uncertainty: half });
              const interval =
                p.ci_lower != null && p.ci_upper != null ? ` [${formatValue(p.ci_lower, { decimals: est.decimals }).value}, ${formatValue(p.ci_upper, { decimals: est.decimals }).value}]` : "";
              return kv(p.at_bound ? `${name} (at its limit)` : name, `${est.value}${interval}`);
            })}
          </dl>
          <p className="mt-2 text-caption text-fg-muted">
            Brackets are the engine&apos;s interval for each parameter, a local approximation at the estimate. A parameter at its limit is a bound,
            not a value.
          </p>
        </div>
      ) : null}
      <div className="px-3 py-3">
        <h3 className="text-label text-fg">How the band is made</h3>
        <p className="mt-1 text-caption text-fg-muted">
          The band comes from the fitted model alone: the uncertainty in the fitted parameters and the scatter of the past runs around the fit.
          It does not know how wrong the model may be for your culture, so check it against held-out runs.
        </p>
        {current ? (
          <Disclosure summary="Engine wording">
            <p className="text-caption text-fg-muted">
              {current.method}. {current.caveat}
            </p>
          </Disclosure>
        ) : null}
      </div>
    </section>
  );
}

function ValidationBlock({ report, onValidate, validating }: { report: TwinReport; onValidate: () => void; validating: number | null }) {
  const v = report.validation;
  return (
    <section aria-labelledby="twin-check-title" className="k-section flex flex-col gap-3">
      <div>
        <h3 id="twin-check-title" className="text-label text-fg">
          Check against held-out runs
        </h3>
        <p className="mt-0.5 max-w-[68ch] text-caption text-fg-muted">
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
        <table className="k-table">
          <thead>
            <tr>
              <th scope="col">Held-out run</th>
              <th scope="col" className="num">Final product in the sheet</th>
              <th scope="col" className="num">Final product, predicted</th>
              <th scope="col">Sheet value inside the band</th>
              <th scope="col" className="num">Time points inside the band</th>
            </tr>
          </thead>
          <tbody>
            {v.per_run.map((r) => (
              <tr key={r.run}>
                <td className="text-fg">{r.run}</td>
                {r.status === "predicted" ? (
                  <>
                    <td className="num font-semibold text-fg">{formatValue(r.final_product_observed, { unit: CHANNEL_UNIT }).text}</td>
                    <td className="num text-fg">{formatValue(r.final_product_predicted, { unit: CHANNEL_UNIT, basis: "predicted" }).text}</td>
                    <td className="text-fg">{r.final_product_in_band ? "Yes" : "No"}</td>
                    <td className="num text-fg">{formatValue(r.band_hit_rate, { quantity: "pct" }).text}</td>
                  </>
                ) : (
                  <td colSpan={4} className="text-fg-muted">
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
