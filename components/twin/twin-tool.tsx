"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Play, Plus, Trash2 } from "lucide-react";
import { Callout } from "@/components/kit/callout";
import { Disclosure } from "@/components/kit/disclosure";
import { ElapsedProgress } from "@/components/kit/job-progress";
import { ExampleBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ReadoutProblem } from "@/components/scale/readout-result";
import { SheetDrop } from "@/components/scale/sheet-drop";
import { TwinReportView } from "@/components/twin/twin-report";
import { formatValue } from "@/lib/num";
import { parseDelimited, readSheetTable } from "@/lib/sheet-columns";
import { EXAMPLE_SHEET_CSV, EXAMPLE_SHEET_NAME, EXAMPLE_S_FEED } from "@/lib/twin-example";
import {
  TWIN_COLUMNS,
  TWIN_LIMITS,
  TWIN_VESSEL_COLUMN,
  TwinFormError,
  TwinSheetError,
  buildTwinRequest,
  runBioprocessTwin,
  runsFromSheet,
  VESSEL_ORDER,
  vesselName,
  INSTRUMENT_LABEL,
  INSTRUMENT_ORDER,
  instrumentName,
  type InstrumentKey,
  type CandidateDraft,
  type RunKind,
  type SheetRun,
  type TwinRequest,
  type TwinResult,
  type VesselKey,
} from "@/lib/twin";

const KIND_LABEL: Record<RunKind, string> = { measured: "Measured in the lab", synthetic_reference: "Simulated, not lab data" };
const PROFILE_LABEL: Record<CandidateDraft["profile"], string> = { none: "No feed (batch)", constant: "Constant rate", exponential: "Exponential" };
/** The menu value for "no vessel stated" (a Select item cannot have an empty value). */
const NOT_STATED = "not_stated";

let draftSeq = 0;
/** A new proposed run. Its starting values are copied from a past run's first row, and say so. */
function newDraft(from: SheetRun | undefined, n: number): CandidateDraft {
  draftSeq += 1;
  const s = (v: number | undefined) => (v == null ? "" : String(v));
  return {
    id: `draft-${draftSeq}`,
    label: `Proposed run ${n}`,
    x0: s(from?.biomass_g_l[0]),
    s0: s(from?.substrate_g_l[0]),
    p0: s(from?.product_g_l[0]),
    v0: s(from?.v0_l),
    duration: s(from ? from.t_h[from.t_h.length - 1] - from.t_h[0] : undefined),
    vessel: from?.vessel ?? "",
    instrument: "",
    profile: "constant",
    rate: "",
    start: "",
    growth: "",
  };
}

/**
 * The proposed runs offered with the synthetic example: one inside the fitted feed range, one above it, one far
 * outside, and run B again in a vessel no fitted run was made in (100 times the volume and the feed rate).
 */
function exampleDrafts(from: SheetRun | undefined): CandidateDraft[] {
  const base = (label: string, rate: string, more: Partial<CandidateDraft> = {}): CandidateDraft => ({
    ...newDraft(from, 1),
    label,
    x0: "0.3",
    s0: "18",
    p0: "0",
    v0: "2",
    duration: "30",
    rate,
    start: "9",
    vessel: "bench_bioreactor",
    ...more,
  });
  return [
    base("A: 0.018 L/h from 9 h", "0.018"),
    base("B: 0.028 L/h from 9 h", "0.028"),
    base("C: 0.060 L/h from 9 h", "0.06"),
    base("D: B at 200 L, 2.8 L/h from 9 h", "2.8", { v0: "200", vessel: "pilot_bioreactor" }),
  ];
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="text-label text-fg">{label}</span>
      {children}
      {hint ? <span className="text-caption text-fg-muted">{hint}</span> : null}
    </label>
  );
}

function NumberInput({ value, onChange, ariaLabel }: { value: string; onChange: (v: string) => void; ariaLabel?: string }) {
  return <Input type="number" inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} aria-label={ariaLabel} className="tabular-nums" />;
}

export function TwinTool() {
  const [file, setFile] = useState<File | null>(null);
  const [runs, setRuns] = useState<SheetRun[]>([]);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [example, setExample] = useState(false);
  const [kind, setKind] = useState<RunKind | null>(null);
  const [sFeedRaw, setSFeedRaw] = useState("");
  const [drafts, setDrafts] = useState<CandidateDraft[]>([]);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [validating, setValidating] = useState<number | null>(null);
  const [scaling, setScaling] = useState<number | null>(null);
  const [result, setResult] = useState<TwinResult | null>(null);
  const [sent, setSent] = useState<TwinRequest | null>(null);

  function reset() {
    setFile(null);
    setRuns([]);
    setSheetError(null);
    setExample(false);
    setKind(null);
    setSFeedRaw("");
    setDrafts([]);
    setResult(null);
    setSent(null);
  }

  function takeTable(table: { header: string[]; rows: string[][] } | null, isExample: boolean) {
    setResult(null);
    setExample(isExample);
    setKind(isExample ? "synthetic_reference" : null);
    setSFeedRaw(isExample ? String(EXAMPLE_S_FEED) : "");
    if (!table) {
      setRuns([]);
      setDrafts([]);
      setSheetError("This file could not be read in the browser. Save it as CSV or .xlsx with the columns listed below.");
      return;
    }
    try {
      const parsed = runsFromSheet(table);
      setRuns(parsed);
      setSheetError(null);
      setDrafts(isExample ? exampleDrafts(parsed[0]) : [newDraft(parsed[0], 1)]);
    } catch (e) {
      setRuns([]);
      setDrafts([]);
      setSheetError(e instanceof TwinSheetError ? e.message : "The sheet could not be read.");
    }
  }

  async function handleFile(f: File) {
    setFile(f);
    takeTable(await readSheetTable(f), false);
  }

  function loadExample() {
    const all = parseDelimited(EXAMPLE_SHEET_CSV);
    setFile(new File([EXAMPLE_SHEET_CSV], EXAMPLE_SHEET_NAME, { type: "text/csv" }));
    takeTable(all.length > 0 ? { header: all[0].map((h) => h.trim()), rows: all.slice(1) } : null, true);
  }

  function downloadExample() {
    const url = URL.createObjectURL(new Blob([EXAMPLE_SHEET_CSV], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = EXAMPLE_SHEET_NAME;
    a.click();
    URL.revokeObjectURL(url);
  }

  const attempt = useMemo<{ ok: true; request: TwinRequest } | { ok: false; message: string }>(() => {
    if (runs.length === 0) return { ok: false, message: "" };
    try {
      return { ok: true, request: buildTwinRequest({ runs, kind, sFeedRaw, candidates: drafts, validate: false }) };
    } catch (e) {
      return { ok: false, message: e instanceof TwinFormError ? e.message : "The form is not complete yet." };
    }
  }, [runs, kind, sFeedRaw, drafts]);

  async function submit() {
    if (!attempt.ok || startedAt != null) return;
    setResult(null);
    setSent(attempt.request);
    setStartedAt(Date.now());
    try {
      setResult(await runBioprocessTwin(attempt.request));
    } finally {
      setStartedAt(null);
    }
  }

  /**
   * A check is the same request with one flag set. The fit is seeded, so the report that comes back is the same
   * report plus that check; a check already run on this request is carried over, never recomputed here.
   */
  async function runCheck(flag: "validate" | "scale_up_check", setBusy: (at: number | null) => void) {
    if (!sent || validating != null || scaling != null) return;
    const before = result?.kind === "report" ? result.report : null;
    setBusy(Date.now());
    try {
      const outcome = await runBioprocessTwin({ ...sent, [flag]: true });
      if (outcome.kind === "report" && before) {
        const r = outcome.report;
        setResult({
          kind: "report",
          report: {
            ...r,
            validation: r.validation ?? before.validation,
            validation_requested: r.validation_requested || before.validation_requested,
            scale_up_check: r.scale_up_check ?? before.scale_up_check ?? null,
            scale_up_check_requested: Boolean(r.scale_up_check_requested || before.scale_up_check_requested),
          },
        });
      } else {
        setResult(outcome);
      }
    } finally {
      setBusy(null);
    }
  }
  const validate = () => runCheck("validate", setValidating);
  const scaleUp = () => runCheck("scale_up_check", setScaling);

  const patch = (id: string, change: Partial<CandidateDraft>) => setDrafts((prev) => prev.map((d) => (d.id === id ? { ...d, ...change } : d)));
  const editInputs = () => setResult(null);

  if (startedAt != null) {
    return (
      <ElapsedProgress
        title="Fitting the model to the past runs"
        note="The engine fits the fed-batch model and predicts the proposed runs in a single request and reports no progress steps, so only the elapsed time is shown. Keep this page open until it answers."
        startedAt={startedAt}
      />
    );
  }

  if (result) {
    if (result.kind === "report") {
      return <TwinReportView report={result.report} runs={runs} example={example} onEdit={editInputs} onReset={reset} onValidate={validate} validating={validating} onScaleUp={scaleUp} scaling={scaling} />;
    }
    if (result.kind === "invalid") {
      return (
        <Callout
          tone="warn"
          title="The engine could not use these runs"
          action={
            <Button variant="outline" size="sm" onClick={editInputs}>
              Change the inputs
            </Button>
          }
        >
          {result.message}
        </Callout>
      );
    }
    return <ReadoutProblem result={result} onRetry={submit} onEdit={editInputs} onReset={reset} />;
  }

  return (
    <div className="flex flex-col">
      <div className="k-section flex flex-col gap-2">
        <h3 className="flex flex-wrap items-center gap-2 text-heading text-fg">
          Past runs
          {example ? <ExampleBadge /> : null}
        </h3>
        <SheetDrop file={file} onFile={handleFile} />
        <p className="text-body text-fg-muted">
          No time-course sheet at hand?{" "}
          <button type="button" onClick={loadExample} className="k-link">
            Load the simulated example
          </button>{" "}
          (five fed-batch runs generated by the engine&apos;s own model, not lab data), or{" "}
          <button type="button" onClick={downloadExample} className="k-link">
            download it
          </button>{" "}
          as a template.
        </p>
        {sheetError ? <p role="alert" className="text-body text-fg">{sheetError}</p> : null}
        <Disclosure summary="Sheet format">
          <div className="flex max-w-[68ch] flex-col gap-2 text-body text-fg-muted">
            <p>
              One row per time point, with these columns:{" "}
              {Object.values(TWIN_COLUMNS).map((c, i) => (
                <span key={c}>
                  {i > 0 ? ", " : ""}
                  <span className="font-mono text-code text-fg">{c}</span>
                </span>
              ))}
              .
            </p>
            <p>
              Concentrations are in g/L, time in hours, the feed rate in L/h (0 while not feeding). The feed rate on a row holds until the
              next row. <span className="font-mono text-code text-fg">{TWIN_COLUMNS.volume}</span> is read on the first row of each run only,
              as the starting volume. Up to {TWIN_LIMITS.maxRuns} runs, {TWIN_LIMITS.minPoints} to {TWIN_LIMITS.maxPoints} time points each.
            </p>
            <p>
              An optional <span className="font-mono text-code text-fg">{TWIN_VESSEL_COLUMN}</span> column says what each run was made in:{" "}
              {VESSEL_ORDER.map((k) => vesselName(k).toLowerCase()).join(", ")}. It is read on the first row of each run. Kalos never works
              the vessel out from the volume; a blank cell stays &quot;Not stated&quot;.
            </p>
            <p>A blank or non-numeric cell is reported with its row and column. Kalos never fills one in.</p>
          </div>
        </Disclosure>
      </div>

      {runs.length > 0 ? (
        <>
          <RunsSummary runs={runs} />

          <div className="k-section grid gap-4 sm:grid-cols-2">
            <Field label="These runs are" hint={example ? "The example is simulated, so this cannot be changed." : "Kalos does not guess. Predictions are labelled by what you state here."}>
              <Select value={kind} onValueChange={(v) => setKind(v === "measured" || v === "synthetic_reference" ? v : null)} disabled={example}>
                <SelectTrigger className="w-full" aria-label="These runs are">
                  <SelectValue placeholder="Choose one">{(v: unknown) => (v === "measured" || v === "synthetic_reference" ? KIND_LABEL[v] : "Choose one")}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(KIND_LABEL) as RunKind[]).map((k) => (
                    <SelectItem key={k} value={k}>
                      {KIND_LABEL[k]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Substrate concentration of the feed (g/L)" hint="The concentration in the feed bottle, the same for every run.">
              <NumberInput value={sFeedRaw} onChange={setSFeedRaw} />
            </Field>
          </div>

          <div className="k-section flex flex-col gap-3">
            <div>
              <h3 className="text-heading text-fg">Proposed runs</h3>
              <p className="mt-0.5 max-w-[68ch] text-body text-fg-muted">
                The runs you are thinking of making next. New rows start from the first past run&apos;s starting values and vessel; change
                them to what you plan. Naming an instrument is optional and only adds what a public catalogue says about driving it from software.
                The vessel does not change the prediction: the model has no vessel term, so a vessel with no past run is
                reported as outside what was fitted.
              </p>
            </div>
            {drafts.map((d, i) => (
              <DraftRow key={d.id} draft={d} n={i + 1} onChange={(c) => patch(d.id, c)} onRemove={() => setDrafts((prev) => prev.filter((x) => x.id !== d.id))} />
            ))}
            {drafts.length < TWIN_LIMITS.maxCandidates ? (
              <div>
                <Button variant="outline" size="sm" onClick={() => setDrafts((prev) => [...prev, newDraft(runs[0], prev.length + 1)])}>
                  <Plus />
                  Add a proposed run
                </Button>
              </div>
            ) : null}
          </div>

          <div className="k-section flex flex-wrap items-center gap-3">
            <Button onClick={submit} disabled={!attempt.ok}>
              <Play />
              Fit and predict
            </Button>
            {!attempt.ok && attempt.message ? <p className="text-body text-fg-muted">{attempt.message}</p> : null}
          </div>
        </>
      ) : null}
    </div>
  );
}

/** What was read from the sheet: counts and the sheet's own first and last values, nothing derived. */
function RunsSummary({ runs }: { runs: SheetRun[] }) {
  return (
    <div className="k-section overflow-x-auto">
      <table className="k-table">
        <caption className="mb-1 text-left text-label text-fg">
          Read from the sheet: {runs.length} {runs.length === 1 ? "run" : "runs"}
        </caption>
        <thead>
          <tr>
            <th scope="col">Run</th>
            <th scope="col">Vessel</th>
            <th scope="col" className="num">Time points</th>
            <th scope="col" className="num">Last time (h)</th>
            <th scope="col" className="num">Starting volume (L)</th>
            <th scope="col" className="num">Last product value (g/L)</th>
          </tr>
        </thead>
        <tbody>
          {runs.map((r) => (
            <tr key={r.label}>
              <td className="text-fg">{r.label}</td>
              <td className={r.vessel ? "text-fg" : "text-fg-muted"}>{vesselName(r.vessel)}</td>
              <td className="num text-fg">{formatValue(r.t_h.length, { quantity: "count" }).text}</td>
              <td className="num text-fg">{formatValue(r.t_h[r.t_h.length - 1], { quantity: "setting" }).value}</td>
              <td className="num text-fg">{formatValue(r.v0_l, { quantity: "setting" }).value}</td>
              <td className="num text-fg">{formatValue(r.product_g_l[r.product_g_l.length - 1]).value}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function DraftRow({ draft, n, onChange, onRemove }: { draft: CandidateDraft; n: number; onChange: (c: Partial<CandidateDraft>) => void; onRemove: () => void }) {
  const name = draft.label.trim() || `Proposed run ${n}`;
  return (
    <fieldset className="flex flex-col gap-3 border-t border-edge pt-3">
      <legend className="sr-only">{name}</legend>
      <div className="flex items-end gap-3">
        <div className="min-w-0 flex-1">
          <Field label="Name">
            <Input value={draft.label} maxLength={80} onChange={(e) => onChange({ label: e.target.value })} />
          </Field>
        </div>
        <Button variant="ghost" size="icon" onClick={onRemove} aria-label={`Remove ${name}`}>
          <Trash2 />
        </Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <Field label="Biomass at start (g/L)">
          <NumberInput value={draft.x0} onChange={(v) => onChange({ x0: v })} />
        </Field>
        <Field label="Substrate at start (g/L)">
          <NumberInput value={draft.s0} onChange={(v) => onChange({ s0: v })} />
        </Field>
        <Field label="Product at start (g/L)">
          <NumberInput value={draft.p0} onChange={(v) => onChange({ p0: v })} />
        </Field>
        <Field label="Volume at start (L)">
          <NumberInput value={draft.v0} onChange={(v) => onChange({ v0: v })} />
        </Field>
        <Field label="Run length (h)">
          <NumberInput value={draft.duration} onChange={(v) => onChange({ duration: v })} />
        </Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <Field label="Vessel">
          <Select value={draft.vessel === "" ? NOT_STATED : draft.vessel} onValueChange={(v) => onChange({ vessel: VESSEL_ORDER.includes(v as VesselKey) ? (v as VesselKey) : "" })}>
            <SelectTrigger className="w-full" aria-label={`Vessel for ${name}`}>
              <SelectValue>{(v: unknown) => vesselName(v === NOT_STATED ? null : (v as string))}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NOT_STATED}>Not stated</SelectItem>
              {VESSEL_ORDER.map((k) => (
                <SelectItem key={k} value={k}>
                  {vesselName(k)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Instrument">
          <Select
            value={draft.instrument === "" ? NOT_STATED : draft.instrument}
            onValueChange={(v) => onChange({ instrument: (v as string) in INSTRUMENT_LABEL ? (v as InstrumentKey) : "" })}
          >
            <SelectTrigger className="w-full" aria-label={`Instrument for ${name}`}>
              <SelectValue>{(v: unknown) => instrumentName(v === NOT_STATED ? null : (v as string))}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NOT_STATED}>Not named</SelectItem>
              {INSTRUMENT_ORDER.map((k) => (
                <SelectItem key={k} value={k}>
                  {INSTRUMENT_LABEL[k]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Feed">
          <Select value={draft.profile} onValueChange={(v) => onChange({ profile: v === "none" || v === "exponential" ? v : "constant" })}>
            <SelectTrigger className="w-full" aria-label={`Feed for ${name}`}>
              <SelectValue>{(v: unknown) => PROFILE_LABEL[(v as CandidateDraft["profile"]) ?? "constant"] ?? ""}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(PROFILE_LABEL) as CandidateDraft["profile"][]).map((k) => (
                <SelectItem key={k} value={k}>
                  {PROFILE_LABEL[k]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        {draft.profile !== "none" ? (
          <>
            <Field label={draft.profile === "exponential" ? "Feed rate at start (L/h)" : "Feed rate (L/h)"}>
              <NumberInput value={draft.rate} onChange={(v) => onChange({ rate: v })} />
            </Field>
            <Field label="Feeding starts at (h)">
              <NumberInput value={draft.start} onChange={(v) => onChange({ start: v })} />
            </Field>
            {draft.profile === "exponential" ? (
              <Field label="Feed growth rate (1/h)">
                <NumberInput value={draft.growth} onChange={(v) => onChange({ growth: v })} />
              </Field>
            ) : null}
          </>
        ) : null}
      </div>
    </fieldset>
  );
}
