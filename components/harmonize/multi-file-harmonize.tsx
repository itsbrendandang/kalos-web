"use client";

import { useState } from "react";
import { FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { RefusalCard, StatusPill } from "@/components/workspace/epistemic-ui";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { useOptionalUploadJob } from "@/hooks/use-engine";
import {
  applyHarmonize,
  CampaignHasRunsError,
  draftHarmonize,
  getSetup,
  harmonizeIntoCampaign,
  putSetup,
  type HarmonizeApplyResult,
  type HarmonizeDraftResult,
  type Job,
  type SetupDoc,
} from "@/lib/api";
import { EngineError, engineMessage } from "@/lib/engine-error";
import { formatValue } from "@/lib/num";
import { cn } from "@/lib/utils";

type FeedMode = "unset" | "cumulative" | "bolus";
type AggMode = "latest" | "final" | "mean" | "max" | "min" | "auc";
const AGG_MODES: readonly AggMode[] = ["latest", "final", "mean", "max", "min", "auc"];

type DraftCol = {
  raw_name?: unknown;
  semantic_role?: unknown;
  signal_kind?: unknown;
  feed_mode?: unknown;
  timepoint_value?: unknown;
};

type DraftTable = {
  table_id?: unknown;
  kind?: unknown;
  join_key?: unknown;
  time_column?: unknown;
  assay_aggregation?: unknown;
  unpivot_timepoints?: unknown;
  columns?: DraftCol[];
};

const INSTRUMENT_BADGES: { re: RegExp; label: string }[] = [
  { re: /ambr/i, label: "Ambr 15 / 250" },
  { re: /dasgip|mfcs/i, label: "DASGIP / MFCS" },
  { re: /nova|flex/i, label: "Nova FLEX2" },
  { re: /vicell|vi[-_]?cell/i, label: "Vi-CELL BLU" },
];

function detectInstrumentBadge(name: string, spec?: Record<string, unknown> | null): string {
  for (const b of INSTRUMENT_BADGES) {
    if (b.re.test(name)) return b.label;
  }
  const tables = Array.isArray(spec?.tables) ? (spec.tables as Record<string, unknown>[]) : [];
  const match = tables.find((t) => String(t.filename ?? t.table_id ?? "").includes(name));
  if (typeof match?.instrument === "string" && match.instrument.trim()) return match.instrument;
  return "CSV / TSV";
}

export function MultiFileHarmonize({
  campaignId,
  target,
  disabled = false,
  onCompleted,
}: {
  campaignId: string;
  target?: string;
  disabled?: boolean;
  onCompleted?: () => void;
}) {
  const uploadJob = useOptionalUploadJob();
  const [files, setFiles] = useState<File[]>([]);
  const [draft, setDraft] = useState<HarmonizeDraftResult | null>(null);
  const [preview, setPreview] = useState<HarmonizeApplyResult | null>(null);
  const [feedMode, setFeedMode] = useState<FeedMode>("unset");
  const [aggMode, setAggMode] = useState<AggMode>("latest");
  const [joinKey, setJoinKey] = useState<string>("run_id");
  const [unpivot, setUnpivot] = useState(false);
  const [lodInput, setLodInput] = useState("");
  const [anonymize, setAnonymize] = useState(false);
  const [replace, setReplace] = useState(false);
  const [asyncJob, setAsyncJob] = useState(true);
  const [busy, setBusy] = useState<"draft" | "preview" | "run" | null>(null);
  const [refusal, setRefusal] = useState<{ code: string; reason: string; fix?: string | null } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const buildEffectiveSpec = (): Record<string, unknown> => {
    const base = draft?.spec ? (structuredClone(draft.spec) as Record<string, unknown>) : {};
    const keyTrim = joinKey.trim();
    if (!Array.isArray(base.tables)) return base;

    base.tables = (base.tables as DraftTable[]).map((t) => {
      const nextTable: DraftTable = { ...t };
      const cols = Array.isArray(t.columns) ? t.columns : [];
      const colNames = new Set(cols.map((c) => (typeof c.raw_name === "string" ? c.raw_name : "")).filter(Boolean));

      // `join_key` is per-table on TableSpec; only override when that table actually has the column.
      if (keyTrim && colNames.has(keyTrim)) {
        nextTable.join_key = keyTrim;
      }

      // `assay_aggregation` is valid on `assay_endpoints` tables only (`auc` also requires `time_column`).
      if (nextTable.kind === "assay_endpoints") {
        if (aggMode !== "auc" || (typeof nextTable.time_column === "string" && colNames.has(nextTable.time_column))) {
          nextTable.assay_aggregation = aggMode;
        }
      }

      // `unpivot_timepoints` is valid only on `timeseries` tables with wide `timepoint_value` + `signal_kind` columns.
      if (nextTable.kind === "timeseries") {
        const supportsUnpivot = cols.some((c) => c.timepoint_value != null && c.signal_kind != null);
        if (!unpivot) nextTable.unpivot_timepoints = false;
        else if (supportsUnpivot) nextTable.unpivot_timepoints = true;
      }

      // `feed_mode` lives on `HarmonizeColumnSpec` (for feed signal columns).
      if (cols.length > 0) {
        const nextMode = feedMode === "unset" ? "auto" : feedMode;
        nextTable.columns = cols.map((c) => {
          if (c.signal_kind !== "feed" && c.feed_mode == null) return c;
          if (feedMode === "unset" && c.feed_mode == null) return c;
          return { ...c, feed_mode: nextMode };
        });
      }
      return nextTable;
    });
    return base;
  };

  async function draftWithMode(nextFiles: File[], mode: "auto" | "offline") {
    if (nextFiles.length === 0) return;
    setDraft(null);
    setPreview(null);
    setRefusal(null);
    setNotice(null);
    setBusy("draft");
    try {
      const res = await draftHarmonize(nextFiles, mode);
      setDraft(res);
      const spec = (res.spec ?? {}) as Record<string, unknown>;
      const tables = Array.isArray(spec.tables) ? (spec.tables as DraftTable[]) : [];
      const firstJoin = tables.find((t) => typeof t.join_key === "string" && t.join_key)?.join_key;
      if (typeof firstJoin === "string" && firstJoin) setJoinKey(firstJoin);
      else if (typeof spec.join_key === "string" && spec.join_key) setJoinKey(spec.join_key);

      const assayTbl = tables.find((t) => t.kind === "assay_endpoints");
      if (typeof assayTbl?.assay_aggregation === "string" && AGG_MODES.includes(assayTbl.assay_aggregation as AggMode)) {
        setAggMode(assayTbl.assay_aggregation as AggMode);
      }

      setUnpivot(tables.some((t) => t.kind === "timeseries" && t.unpivot_timepoints === true));

      const feedCol = tables
        .flatMap((t) => (Array.isArray(t.columns) ? t.columns : []))
        .find((c) => c.signal_kind === "feed" || c.feed_mode === "cumulative" || c.feed_mode === "bolus");
      if (feedCol?.feed_mode === "cumulative" || feedCol?.feed_mode === "bolus") {
        setFeedMode(feedCol.feed_mode);
      } else {
        setFeedMode("unset");
      }
    } catch (e) {
      const code = e instanceof EngineError ? e.code : "engine_error";
      setRefusal({
        code,
        reason: e instanceof EngineError ? (e.detail ?? engineMessage({ code, error: e.detail }).message) : engineMessage({ code }).message,
        fix: e instanceof EngineError ? e.fix : undefined,
      });
    } finally {
      setBusy(null);
    }
  }

  async function onFilesPicked(nextFiles: File[]) {
    if (nextFiles.length === 0) return;
    setFiles(nextFiles);
    await draftWithMode(nextFiles, "auto");
  }

  async function runPreview() {
    if (files.length === 0) return;
    setBusy("preview");
    setRefusal(null);
    setNotice(null);
    try {
      const res = await applyHarmonize(files, buildEffectiveSpec(), false);
      setPreview(res);
    } catch (e) {
      const code = e instanceof EngineError ? e.code : "engine_error";
      setRefusal({
        code,
        reason: engineMessage({ code, error: e instanceof EngineError ? e.detail : null }).message,
        fix: e instanceof EngineError ? (e.fix ?? (code === "ambiguous_feed_mode" ? "Pick cumulative or bolus under feed_mode above." : undefined)) : undefined,
      });
    } finally {
      setBusy(null);
    }
  }

  async function submitHarmonize() {
    if (files.length === 0) return;
    const lodTrim = lodInput.trim();
    const lodNum = lodTrim ? Number(lodTrim) : null;
    if (lodTrim && (lodNum == null || !Number.isFinite(lodNum))) {
      setRefusal({
        code: "invalid_lod",
        reason: "Explicit setup.lod must be a finite numeric detection limit.",
        fix: "Enter a finite number (for example 0.05) or leave blank.",
      });
      return;
    }

    setBusy("run");
    setRefusal(null);
    setNotice(null);
    try {
      const res = await harmonizeIntoCampaign(campaignId, files, buildEffectiveSpec(), {
        target,
        anonymize,
        replace,
        asyncJob,
      });
      if (lodNum != null) {
        let baseSetup: SetupDoc = { goal: "maximize", bounds: {}, linear_constraints: [], target_unit: null };
        try {
          const cur = await getSetup(campaignId);
          baseSetup = cur.setup;
        } catch {
          // Use default setup doc when campaign has no saved setup yet.
        }
        await putSetup(campaignId, { ...baseSetup, lod: lodNum });
      }
      const jobObj =
        res.job && typeof res.job === "object" && typeof (res.job as { id?: unknown }).id === "string"
          ? (res.job as Job)
          : null;
      if (jobObj) uploadJob?.adoptJob(jobObj);
      const jobId = typeof res.job_id === "string" ? res.job_id : jobObj?.id ?? null;
      setNotice(
        jobId
          ? `Queued harmonize job ${jobId}. Track progress in the command bar above.`
          : "Packet harmonized into campaign.",
      );
      onCompleted?.();
    } catch (e) {
      if (e instanceof CampaignHasRunsError) {
        setRefusal({
          code: "campaign_has_runs",
          reason: e.message,
          fix: "Tick 'Replace existing runs' above and retry.",
        });
      } else {
        const code = e instanceof EngineError ? e.code : "engine_error";
        setRefusal({
          code,
          reason: engineMessage({ code, error: e instanceof EngineError ? e.detail : null }).message,
          fix: e instanceof EngineError ? (e.fix ?? (code === "ambiguous_feed_mode" ? "Choose cumulative or bolus under feed_mode and retry." : undefined)) : undefined,
        });
      }
    } finally {
      setBusy(null);
    }
  }

  const previewRows = preview?.preview_rows ?? [];
  const previewCols = previewRows.length > 0 ? Object.keys(previewRows[0]).slice(0, 7) : [];
  const aucNeedsTime =
    aggMode === "auc" &&
    Array.isArray(draft?.spec?.tables) &&
    (draft.spec.tables as DraftTable[]).some((t) => t.kind === "assay_endpoints" && !t.time_column);

  return (
    <div className="flex flex-col gap-5 rounded-xl border border-border bg-surface p-4">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        {/* Left: Multi-file packet dropzone + HarmonizeSpec */}
        <div className="flex flex-col gap-4">
          <label
            className={cn(
              "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border-strong bg-subtle/50 px-4 py-6 text-center transition-colors hover:bg-subtle",
              disabled ? "pointer-events-none opacity-60" : "",
            )}
          >
            <Upload className="size-5 text-fg-muted" aria-hidden />
            <span className="text-body font-medium text-fg">Drop instrument exports here</span>
            <span className="text-caption text-fg-muted">
              Ambr 15 / 250 · DASGIP / MFCS · Nova FLEX2 · Vi-CELL BLU · ;-delimited CSV
            </span>
            <input
              type="file"
              multiple
              disabled={disabled || busy !== null}
              accept=".csv,.tsv,.txt,.xlsx"
              aria-label="Choose multi-file instrument packet"
              className="sr-only"
              onChange={(e) => {
                const picked = e.target.files ? [...e.target.files] : [];
                void onFilesPicked(picked);
              }}
            />
          </label>

          {files.length > 0 ? (
            <ul className="flex flex-col gap-2" aria-label="Selected packet files">
              {files.map((f) => {
                const tableInfo = draft?.tables.find((t) => t.table_id.includes(f.name) || f.name.includes(t.table_id));
                const hash = draft?.source_hashes[f.name];
                return (
                  <li key={f.name} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-bg/50 px-3 py-2 text-caption">
                    <div className="flex min-w-0 items-center gap-2">
                      <FileSpreadsheet className="size-4 shrink-0 text-fg-muted" aria-hidden />
                      <StatusPill tone="neutral">{detectInstrumentBadge(f.name, draft?.spec)}</StatusPill>
                      <span className="truncate font-mono text-fg">{f.name}</span>
                    </div>
                    <div className="flex items-center gap-2 font-mono text-fg-muted tabular-nums">
                      {tableInfo ? <span>{formatValue(tableInfo.n_rows, { quantity: "count" }).text} rows</span> : null}
                      {hash ? <span>sha256:{hash.slice(0, 10)}</span> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : null}

          {draft?.warnings.length ? (
            <div className="flex flex-wrap gap-1.5" aria-label="Harmonize warnings">
              {draft.warnings.map((w) => (
                <StatusPill key={w} tone="warn">
                  {w}
                </StatusPill>
              ))}
            </div>
          ) : null}

          {draft ? (
            <div className="grid gap-3 rounded-lg border border-border bg-subtle/40 p-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-caption">
                <span className="font-medium text-fg">Join key</span>
                <Input value={joinKey} onChange={(e) => setJoinKey(e.target.value)} className="font-mono" />
              </label>

              <label className="flex flex-col gap-1 text-caption">
                <span className="font-medium text-fg">Longitudinal assay summary</span>
                <select
                  value={aggMode}
                  onChange={(e) => setAggMode(e.target.value as AggMode)}
                  className="h-9 rounded-lg border border-border-input bg-surface px-2.5 text-body text-fg"
                >
                  <option value="latest">latest</option>
                  <option value="final">final</option>
                  <option value="mean">mean</option>
                  <option value="max">max</option>
                  <option value="min">min</option>
                  <option value="auc">auc</option>
                </select>
              </label>

              <div className="flex flex-col gap-1 text-caption">
                <span className="font-medium text-fg">feed_mode</span>
                <div className="flex flex-wrap gap-1" role="group" aria-label="Feed mode">
                  {(["unset", "cumulative", "bolus"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setFeedMode(m)}
                      className={cn(
                        "rounded-md border px-2.5 py-1 font-mono text-caption transition-colors",
                        feedMode === m ? "border-accent bg-accent-soft text-accent font-medium" : "border-border bg-surface text-fg-muted hover:text-fg",
                      )}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex flex-col gap-1 text-caption">
                <span className="font-medium text-fg">Explicit setup.lod (optional numeric)</span>
                <Input
                  type="number"
                  step="any"
                  placeholder="Never imputed if blank"
                  value={lodInput}
                  onChange={(e) => setLodInput(e.target.value)}
                  className="font-mono"
                />
              </label>

              <div className="flex flex-wrap items-center gap-4 sm:col-span-2 text-caption text-fg">
                <label className="inline-flex cursor-pointer items-center gap-2">
                  <Checkbox checked={unpivot} onChange={() => setUnpivot((v) => !v)} />
                  <span>Unpivot wide Day0..DayN columns</span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2">
                  <Checkbox checked={anonymize} onChange={() => setAnonymize((v) => !v)} />
                  <span>Anonymize identifiers</span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2">
                  <Checkbox checked={asyncJob} onChange={() => setAsyncJob((v) => !v)} />
                  <span>Run async job</span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2">
                  <Checkbox checked={replace} onChange={() => setReplace((v) => !v)} />
                  <span>Replace existing runs</span>
                </label>
              </div>
            </div>
          ) : null}

          {aucNeedsTime ? (
            <p className="text-caption text-warn">
              Assay table lacks a time column, so AUC aggregation is skipped unless a time column is present.
            </p>
          ) : null}

          {refusal ? (
            <div className="flex flex-col gap-2">
              <RefusalCard
                code={refusal.code}
                reason={refusal.reason}
                whatWouldFixIt={refusal.fix}
                severity={refusal.code === "external_llm_denied" ? "bad" : "warn"}
              />
              {refusal.code === "external_llm_denied" && files.length > 0 ? (
                <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => void draftWithMode(files, "offline")}>
                  Retry in offline deterministic mode
                </Button>
              ) : null}
            </div>
          ) : null}

          {notice ? (
            <div role="status" className="rounded-lg border border-good/40 bg-good-soft/50 px-3 py-2 text-body text-fg">
              {notice}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" disabled={files.length === 0 || busy !== null} onClick={() => void runPreview()}>
              {busy === "preview" ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
              Preview joined features
            </Button>
            <Button type="button" size="sm" disabled={files.length === 0 || busy !== null || disabled} onClick={() => void submitHarmonize()}>
              {busy === "run" ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
              Harmonize into campaign
            </Button>
          </div>
        </div>

        {/* Right: Previewed joined table + censored summary */}
        <div className="flex flex-col gap-3 rounded-lg border border-border bg-bg/40 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-label font-medium text-fg">Harmonized feature preview</span>
            {preview ? (
              <span className="font-mono text-caption text-fg-muted tabular-nums">
                {formatValue(previewRows.length, { quantity: "count" }).text} preview rows · {formatValue(preview.censored_total, { quantity: "count" }).text} censored (&lt;LOD/BLQ)
                {typeof preview.join_audit?.matched_runs === "number" ? ` · ${formatValue(preview.join_audit.matched_runs, { quantity: "count" }).text} joined` : ""}
              </span>
            ) : null}
          </div>

          {!preview ? (
            <p className="text-caption text-fg-muted">
              {draft
                ? `Spec drafted (${draft.created_by}${draft.model ? ` · ${draft.model}` : ""}). Click "Preview joined features" to inspect extracted features and <LOD cells before queuing.`
                : "Upload one or more instrument CSVs/workbooks above to inspect detected formats, join coverage, and extracted features."}
            </p>
          ) : previewRows.length === 0 ? (
            <p className="text-caption text-fg-muted">Preview returned 0 rows.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left font-mono text-caption tabular-nums">
                <thead>
                  <tr className="border-b border-border text-fg-muted">
                    {previewCols.map((c) => (
                      <th key={c} className="py-1.5 pr-3">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {previewRows.slice(0, 8).map((row, rIdx) => (
                    <tr key={rIdx} className="border-b border-border/60 last:border-0">
                      {previewCols.map((c) => {
                        const val = row[c];
                        const isLod = typeof val === "string" && /<lod|blq/i.test(val);
                        return (
                          <td key={c} className={cn("py-1.5 pr-3", isLod ? "text-warn" : "text-fg")}>
                            {isLod ? `▽ ${val}` : val == null ? "—" : String(val)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
