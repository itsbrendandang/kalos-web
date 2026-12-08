"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { StatusPill } from "@/components/workspace/epistemic-ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  appendCloneTiter,
  getCloneTiterHistory,
  getClonesSummary,
  listClones,
  putClone,
  type CloneAgeKind,
  type CloneRecord,
  type CloneStatus,
  type CloneTiterBasis,
  type CloneTiterRow,
  type CloneTiterUnit,
  type PopulatedResult,
} from "@/lib/api";
import { EngineError, engineMessage } from "@/lib/engine-error";
import { formatValue } from "@/lib/num";

const CLONE_STATUSES: CloneStatus[] = ["lead", "backup", "candidate", "retired"];

function volumeLitersOf(label: string): number {
  const m = /([-+]?\d+(?:\.\d+)?)\s*(uL|µL|mL|L)\b/i.exec(label);
  if (!m) return Number.POSITIVE_INFINITY;
  const val = Number(m[1]);
  if (!Number.isFinite(val)) return Number.POSITIVE_INFINITY;
  const unit = m[2].toLowerCase();
  if (unit === "ul" || unit === "µl") return val * 1e-6;
  if (unit === "ml") return val * 1e-3;
  return val;
}

export function CloneScalePanel({
  campaignId,
  analysis,
  readOnly,
}: {
  campaignId: string;
  analysis: PopulatedResult | null;
  readOnly: boolean;
}) {
  const [clones, setClones] = useState<CloneRecord[]>([]);
  const [seenInData, setSeenInData] = useState<string[]>([]);
  const [summaryData, setSummaryData] = useState<Record<string, unknown> | null>(null);
  const [selectedLabel, setSelectedLabel] = useState<string | null>(null);
  const [history, setHistory] = useState<CloneTiterRow[]>([]);
  const [statusBusy, setStatusBusy] = useState<string | null>(null);
  const [titerValue, setTiterValue] = useState("");
  const [titerScale, setTiterScale] = useState("");
  const [titerAge, setTiterAge] = useState("");
  const [titerBasis, setTiterBasis] = useState<CloneTiterBasis>("harvest_titer");
  const [titerUnit, setTiterUnit] = useState<CloneTiterUnit>("g/L");
  const [ageKind, setAgeKind] = useState<CloneAgeKind>("pdl");
  const [logBusy, setLogBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadClones = useCallback(async () => {
    const [listRes, sumRes] = await Promise.allSettled([listClones(campaignId), getClonesSummary(campaignId)]);
    if (listRes.status === "fulfilled") {
      setClones(listRes.value.clones);
      setSeenInData(listRes.value.seen_in_data ?? []);
      setSelectedLabel((cur) => cur ?? listRes.value.clones[0]?.label ?? listRes.value.seen_in_data?.[0] ?? null);
    }
    if (sumRes.status === "fulfilled") setSummaryData(sumRes.value);
  }, [campaignId]);

  useEffect(() => {
    let cancelled = false;
    void Promise.allSettled([listClones(campaignId), getClonesSummary(campaignId)]).then(
      ([listRes, sumRes]) => {
        if (cancelled) return;
        if (listRes.status === "fulfilled") {
          setClones(listRes.value.clones);
          setSeenInData(listRes.value.seen_in_data ?? []);
          setSelectedLabel(
            (cur) => cur ?? listRes.value.clones[0]?.label ?? listRes.value.seen_in_data?.[0] ?? null,
          );
        }
        if (sumRes.status === "fulfilled") setSummaryData(sumRes.value);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [campaignId]);

  useEffect(() => {
    if (!selectedLabel) return;
    let cancelled = false;
    void getCloneTiterHistory(campaignId, selectedLabel, { limit: 40 })
      .then((res) => {
        if (!cancelled) setHistory(res.history?.items ?? []);
      })
      .catch(() => {
        if (!cancelled) setHistory([]);
      });
    return () => {
      cancelled = true;
    };
  }, [campaignId, selectedLabel]);

  // Build Clone x Scale slopegraph matrix from analysis.strain_summary.levels[].outcomes[].by_scale
  const slopeMatrix = useMemo(() => {
    const ss = analysis?.strain_summary as
      | {
          target?: string;
          levels?: { label?: string; level?: string; outcomes?: Record<string, { by_scale?: Record<string, { mean?: number | null; n_runs?: number }> }> }[];
        }
      | null
      | undefined;
    if (!ss?.levels?.length || !ss.target) return null;
    const scalesSet = new Set<string>();
    const series: { clone: string; values: Record<string, number> }[] = [];
    for (const lvl of ss.levels) {
      const cloneName = lvl.label ?? lvl.level;
      if (!cloneName) continue;
      const outcome = lvl.outcomes?.[ss.target];
      if (!outcome?.by_scale) continue;
      const values: Record<string, number> = {};
      for (const [sc, stats] of Object.entries(outcome.by_scale)) {
        if (typeof stats.mean === "number" && Number.isFinite(stats.mean)) {
          scalesSet.add(sc);
          values[sc] = stats.mean;
        }
      }
      if (Object.keys(values).length > 0) series.push({ clone: cloneName, values });
    }
    const scales = [...scalesSet].sort((a, b) => {
      const diff = volumeLitersOf(a) - volumeLitersOf(b);
      return Number.isFinite(diff) && diff !== 0 ? diff : a.localeCompare(b);
    });
    if (scales.length < 2 || series.length < 2) return null;
    // Detect rank reversal of top clone between first and last scale where at least 2 clones exist.
    const firstScale = scales[0];
    const lastScale = scales[scales.length - 1];
    const minimize = analysis?.goal === "minimize";
    const topAt = (sc: string) =>
      [...series]
        .filter((s) => s.values[sc] != null)
        .sort((a, b) => (minimize ? a.values[sc] - b.values[sc] : b.values[sc] - a.values[sc]))[0]?.clone ?? null;
    const topFirst = topAt(firstScale);
    const topLast = topAt(lastScale);
    const reversed = Boolean(topFirst && topLast && topFirst !== topLast);
    return { scales, series, reversed, topFirst, topLast };
  }, [analysis]);

  // Group passage/PDL history strictly by scale_label (never mixing scales).
  const driftByScale = useMemo(() => {
    const groups = new Map<string, CloneTiterRow[]>();
    for (const row of history) {
      const sc = row.scale_label?.trim() || "Unspecified scale";
      const arr = groups.get(sc) ?? [];
      arr.push(row);
      groups.set(sc, arr);
    }
    for (const arr of groups.values()) {
      arr.sort((a, b) => (a.age_value ?? a.id) - (b.age_value ?? b.id));
    }
    return [...groups.entries()];
  }, [history]);

  async function updateStatus(label: string, status: CloneStatus) {
    if (readOnly) return;
    setStatusBusy(label);
    setError(null);
    try {
      const existing = clones.find((c) => c.label === label)?.fields ?? {};
      const strField = (k: string) => (typeof existing[k] === "string" ? existing[k] : null);
      const passageRaw = existing.passage_at_banking;
      const passage = typeof passageRaw === "string" || typeof passageRaw === "number" ? passageRaw : null;
      await putClone(campaignId, label, {
        status,
        host: strField("host"),
        parent_cell_bank: strField("parent_cell_bank"),
        construct_id: strField("construct_id"),
        phenotype_label: strField("phenotype_label"),
        product: strField("product"),
        passage_at_banking: passage,
        note: strField("note"),
      });
      await loadClones();
    } catch (e) {
      const code = e instanceof EngineError ? e.code : "engine_error";
      setError(engineMessage({ code, error: e instanceof EngineError ? e.detail : null }).message);
    } finally {
      setStatusBusy(null);
    }
  }

  async function submitTiter() {
    if (!selectedLabel || readOnly) return;
    const val = Number(titerValue);
    if (!Number.isFinite(val)) {
      setError("Enter a finite numeric titer value.");
      return;
    }
    const trimmedAge = titerAge.trim();
    const ageNum = trimmedAge ? Number(trimmedAge) : null;
    if (trimmedAge && (ageNum == null || !Number.isFinite(ageNum))) {
      setError("Passage / PDL age must be numeric.");
      return;
    }
    setLogBusy(true);
    setError(null);
    try {
      if (!clones.some((c) => c.label === selectedLabel)) {
        await putClone(campaignId, selectedLabel, { status: "candidate" });
        await loadClones();
      }
      await appendCloneTiter(campaignId, selectedLabel, {
        basis: titerBasis,
        value: val,
        unit: titerUnit,
        scale_label: titerScale.trim() || null,
        age_kind: ageNum != null ? ageKind : null,
        age_value: ageNum,
      });
      setTiterValue("");
      setTiterAge("");
      const page = await getCloneTiterHistory(campaignId, selectedLabel, { limit: 40 });
      setHistory(page.history?.items ?? []);
    } catch (e) {
      const code = e instanceof EngineError ? e.code : "engine_error";
      setError(engineMessage({ code, error: e instanceof EngineError ? e.detail : null }).message);
    } finally {
      setLogBusy(false);
    }
  }

  const allLabels = clones.length > 0 ? clones.map((c) => c.label) : seenInData;
  const divergenceNote = typeof summaryData?.divergence_summary === "string" ? summaryData.divergence_summary : null;

  return (
    <div className="flex flex-col gap-6">
      {/* Clone x Scale slopegraph when multi-scale clone stats exist */}
      {slopeMatrix ? (
        <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-label font-medium text-fg">Clone × scale rank-reversal slopegraph</p>
              <p className="text-caption text-fg-muted">
                Measured mean by stage volume{divergenceNote ? ` · ${divergenceNote}` : ""}
              </p>
            </div>
            {slopeMatrix.reversed ? (
              <StatusPill tone="bad">
                Rank reversal: {slopeMatrix.topFirst} → {slopeMatrix.topLast}
              </StatusPill>
            ) : (
              <StatusPill tone="good">Rank order consistent</StatusPill>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left font-mono text-caption tabular-nums">
              <thead>
                <tr className="border-b border-border text-fg-muted">
                  <th className="py-1.5 pr-3">clone</th>
                  {slopeMatrix.scales.map((sc) => (
                    <th key={sc} className="py-1.5 pr-3">
                      {sc}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {slopeMatrix.series.map((s) => (
                  <tr key={s.clone} className="border-b border-border/60 last:border-0">
                    <td className="py-1.5 pr-3 font-medium text-fg">
                      <button type="button" onClick={() => setSelectedLabel(s.clone)} className="text-accent hover:underline">
                        {s.clone}
                      </button>
                    </td>
                    {slopeMatrix.scales.map((sc) => (
                      <td key={sc} className="py-1.5 pr-3 text-fg">
                        {s.values[sc] != null ? formatValue(s.values[sc], { quantity: "score" }).value : "—"}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {/* Clone Registry + Passage/PDL drift faceted by scale_label */}
      {allLabels.length > 0 ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4">
            <p className="text-label font-medium text-fg">Clone registry</p>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left font-mono text-caption">
                <thead>
                  <tr className="border-b border-border text-fg-muted">
                    <th className="py-1.5 pr-3">clone</th>
                    <th className="py-1.5 pr-3">status</th>
                    <th className="py-1.5">titer history</th>
                  </tr>
                </thead>
                <tbody>
                  {allLabels.map((lbl) => {
                    const rec = clones.find((c) => c.label === lbl);
                    return (
                      <tr key={lbl} className="border-b border-border/60 last:border-0">
                        <td className="py-1.5 pr-3 font-medium text-fg">{lbl}</td>
                        <td className="py-1.5 pr-3">
                          <select
                            aria-label={`Status for clone ${lbl}`}
                            disabled={readOnly || statusBusy === lbl}
                            value={rec?.status ?? "candidate"}
                            onChange={(e) => void updateStatus(lbl, e.target.value as CloneStatus)}
                            className="h-7 rounded border border-border-input bg-bg/60 px-2 font-mono text-caption text-fg"
                          >
                            {CLONE_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-1.5">
                          <Button type="button" size="sm" variant={selectedLabel === lbl ? "secondary" : "outline"} onClick={() => setSelectedLabel(lbl)}>
                            titer-history
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {error ? <p className="text-caption text-bad">{error}</p> : null}
          </div>

          <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-label font-medium text-fg">
                Passage / PDL drift{selectedLabel ? ` · ${selectedLabel}` : ""}
              </p>
              <span className="text-caption text-fg-muted">Faceted by scale_label (never mixed)</span>
            </div>

            {driftByScale.length === 0 ? (
              <p className="text-caption text-fg-muted">No append-only titer history logged yet for this clone.</p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {driftByScale.map(([scaleLbl, rows]) => (
                  <div key={scaleLbl} className="rounded-lg border border-border bg-bg/50 p-2.5">
                    <p className="font-mono text-caption font-medium text-fg">{scaleLbl}</p>
                    <ul className="mt-1 flex flex-col gap-0.5 font-mono text-caption text-fg-muted tabular-nums">
                      {rows.slice(-4).map((r) => (
                        <li key={r.id}>
                          {r.age_kind && r.age_value != null ? `${r.age_kind} ${r.age_value}: ` : ""}
                          {formatValue(r.value, { unit: r.unit }).text} ({r.basis})
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}

            {selectedLabel && !readOnly ? (
              <div className="grid gap-2 border-t border-border pt-3 sm:grid-cols-3 text-caption">
                <Input placeholder="Titer value" type="number" step="any" value={titerValue} onChange={(e) => setTiterValue(e.target.value)} className="h-8 font-mono" />
                <Input placeholder="scale_label (e.g. 2 L)" value={titerScale} onChange={(e) => setTiterScale(e.target.value)} className="h-8 font-mono" />
                <Input placeholder="PDL / passage #" type="number" step="any" value={titerAge} onChange={(e) => setTiterAge(e.target.value)} className="h-8 font-mono" />
                <select value={titerBasis} onChange={(e) => setTiterBasis(e.target.value as CloneTiterBasis)} className="h-8 rounded border border-border-input bg-surface px-2 font-mono">
                  <option value="harvest_titer">harvest_titer</option>
                  <option value="qP">qP</option>
                  <option value="space_time_yield">space_time_yield</option>
                </select>
                <select value={titerUnit} onChange={(e) => setTiterUnit(e.target.value as CloneTiterUnit)} className="h-8 rounded border border-border-input bg-surface px-2 font-mono">
                  <option value="g/L">g/L</option>
                  <option value="mg/L">mg/L</option>
                  <option value="pg/cell/day">pg/cell/day</option>
                  <option value="g/L/day">g/L/day</option>
                </select>
                <div className="flex items-center gap-2">
                  <select value={ageKind} onChange={(e) => setAgeKind(e.target.value as CloneAgeKind)} className="h-8 rounded border border-border-input bg-surface px-2 font-mono">
                    <option value="pdl">pdl</option>
                    <option value="passage">passage</option>
                    <option value="generation">generation</option>
                  </select>
                  <Button type="button" size="sm" disabled={logBusy || !titerValue.trim()} onClick={() => void submitTiter()}>
                    {logBusy ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
                    Log
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
