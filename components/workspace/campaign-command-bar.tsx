"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Loader2, Lock, ShieldAlert, ShieldCheck } from "lucide-react";
import { StatusPill } from "@/components/workspace/epistemic-ui";
import { useCampaign, useCampaignDetail, useCampaignId, useLatest, useReanalysis, useUploadJob } from "@/hooks/use-engine";
import {
  getGates,
  getStages,
  isJobActive,
  reliabilityVerdict,
  verifyAuditChain,
  type AuditVerifyResult,
  type GateView,
  type StageDef,
} from "@/lib/api";
import { formatCorr, formatProb, formatValue } from "@/lib/num";
import { campaignHref, parseCampaignPath, type CampaignPage } from "@/lib/routes";
import { cn } from "@/lib/utils";

const WORKSPACE_TABS: { key: CampaignPage; label: string; n: number }[] = [
  { key: "harmonize", label: "Harmonize", n: 1 },
  { key: "predict", label: "Predict", n: 2 },
  { key: "validate", label: "Validate", n: 3 },
  { key: "scale-up", label: "Scale-Up", n: 4 },
  { key: "report", label: "Report", n: 5 },
];

const volumeWindow = (s: StageDef): string => {
  if (s.min_L == null && s.max_L == null) return "Handoff";
  const fmt = (v: number) => (v < 1 ? `${Math.round(v * 1000)} mL` : `${formatValue(v, { quantity: "score" }).value} L`);
  if (s.min_L != null && s.max_L != null) return `${fmt(s.min_L)}–${fmt(s.max_L)}`;
  return s.min_L != null ? `>= ${fmt(s.min_L)}` : `<= ${fmt(s.max_L!)}`;
};

export function CampaignCommandBar() {
  const id = useCampaignId();
  const pathname = usePathname() ?? "";
  const activePage = parseCampaignPath(pathname)?.page ?? "";
  const detail = useCampaignDetail();
  const latest = useLatest();
  const campaign = useCampaign();
  const upload = useUploadJob();
  const reanalysis = useReanalysis();

  const [stages, setStages] = useState<StageDef[]>([]);
  const [gates, setGates] = useState<GateView[]>([]);
  const [currentStage, setCurrentStage] = useState<string | null>(null);
  const [audit, setAudit] = useState<AuditVerifyResult | null>(null);

  useEffect(() => {
    let cancelled = false;
    void Promise.allSettled([getStages(id), getGates(id), verifyAuditChain(id)]).then(([sRes, gRes, aRes]) => {
      if (cancelled) return;
      if (sRes.status === "fulfilled") {
        setStages(sRes.value.stages);
        setCurrentStage(sRes.value.current_stage);
      }
      if (gRes.status === "fulfilled") setGates(gRes.value.gates);
      if (aRes.status === "fulfilled") setAudit(aRes.value);
    });
    return () => {
      cancelled = true;
    };
  }, [id, latest.data, detail.data]);

  const analysis = latest.data?.has_data ? latest.data : null;
  const verdictState = analysis ? reliabilityVerdict(analysis).state : "not-judged";
  const verdictTone =
    verdictState === "reliable" ? "good" : verdictState === "not-yet" ? "warn" : "neutral";
  const rhoText = analysis?.cv_spearman != null ? formatCorr(analysis.cv_spearman).text : null;
  const icc = analysis?.noise?.icc;
  const iccText = icc != null ? `ICC ${formatCorr(icc).value}` : null;

  const activeJob = isJobActive(upload.job) ? upload.job : isJobActive(reanalysis.job) ? reanalysis.job : null;
  const anonymizeOn = Boolean(analysis?.anonymized);
  const title = detail.data?.campaign.name ?? "Campaign";
  const target = analysis?.target ?? (campaign.data?.has_campaign ? campaign.data.target : null);

  return (
    <header aria-label="Campaign workspace header" className="mb-6 flex flex-col gap-3 border-b border-border pb-4 print:hidden">
      {/* Row 1: Identity + Trust + Active Job + Audit + Privacy */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-baseline gap-2.5">
          <h1 className="truncate text-heading font-semibold text-fg">{title}</h1>
          {target ? <span className="truncate font-mono text-caption text-fg-muted">{target}</span> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill tone={verdictTone}>
            Model trust:{" "}
            {!analysis
              ? "no model yet"
              : verdictState === "reliable"
                ? "reliable"
                : verdictState === "not-yet"
                  ? "caution"
                  : verdictState === "insufficient"
                    ? "insufficient"
                    : "not judged"}
            {rhoText ? ` · ${rhoText}` : ""}
            {iccText ? ` · ${iccText}` : ""}
          </StatusPill>

          {activeJob ? (
            <StatusPill tone="accent">
              <Loader2 className="size-3 animate-spin" aria-hidden />
              {activeJob.stage ?? activeJob.kind} {activeJob.progress != null ? `· ${formatProb(activeJob.progress).text}` : ""}
            </StatusPill>
          ) : (
            <StatusPill tone="neutral">No jobs running</StatusPill>
          )}

          {audit ? (
            <StatusPill tone={audit.valid ? "good" : "bad"}>
              {audit.valid ? <ShieldCheck className="size-3.5" aria-hidden /> : <ShieldAlert className="size-3.5" aria-hidden />}
              {audit.valid
                ? `Audit verified${audit.checked_rows != null ? ` · ${audit.checked_rows}` : ""}`
                : `Audit chain broken${audit.broken_seq_id != null ? ` @ #${audit.broken_seq_id}` : ""}`}
            </StatusPill>
          ) : null}

          {anonymizeOn ? (
            <StatusPill tone="accent">
              <Lock className="size-3" aria-hidden />
              Anonymized
            </StatusPill>
          ) : null}
        </div>
      </div>

      {/* Row 2: 6-Stage Volume Stepper */}
      {stages.length > 0 ? (
        <div aria-label="6-stage scale-up progression" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {stages.map((st, idx) => {
            const g = gates.find((x) => x.key === st.key);
            const decision = g?.decision ?? st.gate?.decision ?? null;
            const hasBlockers = Boolean(g?.computed_evidence?.available && g.computed_evidence.blockers?.length);
            const isCurrent = currentStage === st.key;
            const gateBadge =
              decision === "go"
                ? { text: "Go", cls: "bg-good-soft text-good" }
                : decision === "no_go" || hasBlockers
                  ? { text: hasBlockers && decision !== "no_go" ? "Blocked" : "No-Go", cls: "bg-bad-soft text-bad" }
                  : decision === "pending"
                    ? { text: "Pending", cls: "bg-warn-soft text-warn" }
                    : { text: "Open", cls: "bg-subtle text-fg-muted" };
            return (
              <Link
                key={st.key}
                href={`${campaignHref(id, "scale-up")}#stage-gates`}
                className={cn(
                  "flex flex-col gap-1 rounded-lg border px-2.5 py-2 text-left transition-colors hover:bg-subtle",
                  isCurrent ? "border-accent bg-surface ring-1 ring-accent/30" : "border-border bg-surface/70",
                )}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="truncate text-caption font-medium text-fg">
                    {idx + 1}. {st.label}
                  </span>
                  <span className={cn("rounded-full px-1.5 py-0.5 text-caption font-medium", gateBadge.cls)}>{gateBadge.text}</span>
                </div>
                <span className="font-mono text-caption text-fg-muted tabular-nums">{volumeWindow(st)}</span>
              </Link>
            );
          })}
        </div>
      ) : null}

      {/* Row 3: 5 Workspace Tabs */}
      <nav aria-label="Campaign workflow steps" className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          {WORKSPACE_TABS.map((t) => {
            const active = activePage === t.key;
            return (
              <Link
                key={t.key}
                href={campaignHref(id, t.key)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-label transition-colors",
                  active ? "bg-ink text-ink-fg font-medium" : "text-fg-muted hover:bg-subtle hover:text-fg",
                )}
              >
                {t.n} {t.label}
              </Link>
            );
          })}
        </div>
        <span className="hidden text-caption text-fg-muted md:inline">
          Harmonize → Predict → Validate → Scale-Up Gate → Stage-6 CMC Report
        </span>
      </nav>
    </header>
  );
}
