"use client";

import { useState } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { StatusPill } from "@/components/workspace/epistemic-ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getSetup, putSetup, type CqaConstraintInput, type PopulatedResult, type SetupDoc } from "@/lib/api";
import { EngineError, engineMessage } from "@/lib/engine-error";
import { formatValue } from "@/lib/num";

type CachedCqaState = {
  analysisUpdated: number | null;
  constraints: CqaConstraintInput[];
  minProb: string;
};

const savedCqaCache = new Map<string, CachedCqaState>();

export function CqaConstraintsBar({
  campaignId,
  analysis,
  onSaved,
}: {
  campaignId: string;
  analysis: PopulatedResult;
  onSaved?: () => void;
}) {
  const cached = savedCqaCache.get(campaignId);
  const useCache = cached != null && cached.analysisUpdated === (analysis.updated ?? null);
  const setupKey = `${analysis.updated ?? ""}:${useCache ? JSON.stringify(cached) : JSON.stringify(analysis.setup ?? null)}`;
  return <CqaConstraintsBarInner key={setupKey} campaignId={campaignId} analysis={analysis} onSaved={onSaved} />;
}

function parseOptionalBound(raw: string): { ok: true; value: number | null } | { ok: false } {
  const s = raw.trim();
  if (!s) return { ok: true, value: null };
  const n = Number(s);
  return Number.isFinite(n) ? { ok: true, value: n } : { ok: false };
}

function CqaConstraintsBarInner({
  campaignId,
  analysis,
  onSaved,
}: {
  campaignId: string;
  analysis: PopulatedResult;
  onSaved?: () => void;
}) {
  const rawSetup = analysis.setup as (Record<string, unknown> & { cqa_constraints?: CqaConstraintInput[]; cqa_min_prob?: number | null }) | null | undefined;
  const cached = savedCqaCache.get(campaignId);
  const useCache = cached != null && cached.analysisUpdated === (analysis.updated ?? null);
  const initialCqa = useCache ? cached.constraints : Array.isArray(rawSetup?.cqa_constraints) ? rawSetup.cqa_constraints : [];
  const initialProb = useCache ? cached.minProb : typeof rawSetup?.cqa_min_prob === "number" ? String(rawSetup.cqa_min_prob) : "0.50";

  const [constraints, setConstraints] = useState<CqaConstraintInput[]>(initialCqa);
  const [minProb, setMinProb] = useState(initialProb);
  const [colDraft, setColDraft] = useState("");
  const [loDraft, setLoDraft] = useState("");
  const [hiDraft, setHiDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "good" | "bad"; text: string } | null>(null);

  const sobolFillIns = typeof analysis.cqa_sobol_fill_ins === "number" ? analysis.cqa_sobol_fill_ins : 0;
  const covBasis = analysis.coverage_basis;

  function validateDraftRow(): { ok: true; row: CqaConstraintInput } | { ok: false; error: string } | null {
    const column = colDraft.trim();
    if (!column) return null;
    const lo = parseOptionalBound(loDraft);
    const hi = parseOptionalBound(hiDraft);
    if (!lo.ok || !hi.ok) return { ok: false, error: "CQA bounds must be finite numbers." };
    if (lo.value == null && hi.value == null) return { ok: false, error: "Enter at least a lower or upper bound." };
    if (lo.value != null && hi.value != null && lo.value > hi.value) {
      return { ok: false, error: "Lower bound must be <= upper bound." };
    }
    return { ok: true, row: { column, lower: lo.value, upper: hi.value, hard: true } };
  }

  function addRow() {
    const parsed = validateDraftRow();
    if (!parsed) return;
    if (!parsed.ok) {
      setMsg({ tone: "bad", text: parsed.error });
      return;
    }
    setConstraints((prev) => [...prev.filter((c) => c.column !== parsed.row.column), parsed.row]);
    setColDraft("");
    setLoDraft("");
    setHiDraft("");
    setMsg(null);
  }

  async function saveConstraints() {
    const p = Number(minProb);
    if (!Number.isFinite(p) || p <= 0 || p > 1) {
      setMsg({ tone: "bad", text: "cqa_min_prob must be between 0 (exclusive) and 1." });
      return;
    }
    let nextConstraints = constraints;
    const draftCheck = validateDraftRow();
    if (draftCheck) {
      if (!draftCheck.ok) {
        setMsg({ tone: "bad", text: draftCheck.error });
        return;
      }
      nextConstraints = [...constraints.filter((c) => c.column !== draftCheck.row.column), draftCheck.row];
      setConstraints(nextConstraints);
      setColDraft("");
      setLoDraft("");
      setHiDraft("");
    }
    setBusy(true);
    setMsg(null);
    try {
      let baseSetup: SetupDoc = {
        goal: analysis.goal ?? "maximize",
        bounds: {},
        linear_constraints: [],
        target_unit: analysis.target_unit?.unit ?? null,
      };
      try {
        const cur = await getSetup(campaignId);
        baseSetup = cur.setup;
      } catch {
        // Fall back to analysis setup when GET /setup is unavailable.
      }
      await putSetup(campaignId, {
        ...baseSetup,
        cqa_constraints: nextConstraints,
        cqa_min_prob: p,
      });
      savedCqaCache.set(campaignId, {
        analysisUpdated: analysis.updated ?? null,
        constraints: nextConstraints,
        minProb: String(p),
      });
      setMsg({ tone: "good", text: "Saved CQA constraints & cqa_min_prob. Re-analyze to update proposals." });
      onSaved?.();
    } catch (e) {
      const code = e instanceof EngineError ? e.code : "engine_error";
      setMsg({ tone: "bad", text: engineMessage({ code, error: e instanceof EngineError ? e.detail : null }).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-label font-medium text-fg">CQA constraints &amp; acceptance threshold</span>
          {sobolFillIns > 0 ? (
            <StatusPill tone="warn">
              {formatValue(sobolFillIns, { quantity: "count" }).text} sobol fill-in{sobolFillIns === 1 ? "" : "s"}
            </StatusPill>
          ) : null}
          {covBasis === "uncensored_model_held_out" ? (
            <StatusPill tone="warn">coverage_basis: uncensored_model_held_out</StatusPill>
          ) : null}
        </div>
        <div className="flex items-center gap-2 text-caption">
          <label className="inline-flex items-center gap-1.5">
            <span className="font-mono text-fg-muted">cqa_min_prob</span>
            <Input
              type="number"
              step="0.05"
              min="0.01"
              max="1"
              value={minProb}
              onChange={(e) => setMinProb(e.target.value)}
              className="h-8 w-20 font-mono text-caption"
            />
          </label>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void saveConstraints()}>
            {busy ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
            Save CQA setup
          </Button>
        </div>
      </div>

      {constraints.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {constraints.map((c) => (
            <span key={c.column} className="inline-flex items-center gap-2 rounded-lg border border-border bg-subtle px-2.5 py-1 font-mono text-caption text-fg">
              <span>{c.column}</span>
              <span className="text-fg-muted">
                [{c.lower != null ? formatValue(c.lower, { quantity: "score" }).value : "−∞"}, {c.upper != null ? formatValue(c.upper, { quantity: "score" }).value : "∞"}]
              </span>
              <button
                type="button"
                aria-label={`Remove ${c.column} constraint`}
                onClick={() => setConstraints((prev) => prev.filter((x) => x.column !== c.column))}
                className="text-fg-muted hover:text-bad"
              >
                <Trash2 className="size-3" aria-hidden />
              </button>
            </span>
          ))}
        </div>
      ) : null}

      <div className="flex flex-wrap items-end gap-2 text-caption">
        <Input
          placeholder="CQA column (e.g. HMW_pct)"
          value={colDraft}
          onChange={(e) => setColDraft(e.target.value)}
          className="h-8 w-44 font-mono text-caption"
        />
        <Input
          type="number"
          step="any"
          placeholder="Lower (min)"
          value={loDraft}
          onChange={(e) => setLoDraft(e.target.value)}
          className="h-8 w-28 font-mono text-caption"
        />
        <Input
          type="number"
          step="any"
          placeholder="Upper (max)"
          value={hiDraft}
          onChange={(e) => setHiDraft(e.target.value)}
          className="h-8 w-28 font-mono text-caption"
        />
        <Button type="button" size="sm" variant="ghost" onClick={addRow} disabled={!colDraft.trim()}>
          <Plus className="size-3.5" aria-hidden />
          Add CQA bound
        </Button>
      </div>

      {msg ? (
        <p role="status" className={msg.tone === "bad" ? "text-caption text-bad" : "text-caption text-good"}>
          {msg.text}
        </p>
      ) : null}
    </div>
  );
}
