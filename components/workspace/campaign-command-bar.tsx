"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, Loader2, Minus, Lock, ShieldAlert, ShieldCheck, TriangleAlert } from "lucide-react";
import { ShellSlot, useInShellSlot } from "@/components/shell/shell-slots";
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
import { campaignHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

const volumeWindow = (s: StageDef): string => {
  if (s.min_L == null && s.max_L == null) return "Handoff";
  const fmt = (v: number) => (v < 1 ? `${Math.round(v * 1000)} mL` : `${formatValue(v, { quantity: "score" }).value} L`);
  if (s.min_L != null && s.max_L != null) return `${fmt(s.min_L)}–${fmt(s.max_L)}`;
  return s.min_L != null ? `>= ${fmt(s.min_L)}` : `<= ${fmt(s.max_L!)}`;
};

export function CampaignCommandBar() {
  const id = useCampaignId();
  const inShell = useInShellSlot("header");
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

  const trustWord = !analysis
    ? "no model yet"
    : verdictState === "reliable"
      ? "reliable"
      : verdictState === "not-yet"
        ? "caution"
        : verdictState === "insufficient"
          ? "insufficient"
          : "not judged";
  const TrustIcon = verdictTone === "good" ? Check : verdictTone === "warn" ? TriangleAlert : Minus;

  // In the shell the identity and status sit in the 48px header row (ShellSlot); alone, they render here.
  const identity = (
    <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <div className="flex min-w-0 items-baseline gap-2.5">
        <h1 className="truncate text-label font-semibold text-fg">{title}</h1>
        {target ? <span className="truncate font-mono text-caption text-fg-muted">{target}</span> : null}
      </div>
      <div className="flex min-w-0 items-center gap-4 overflow-hidden">
        <StatusPill tone={verdictTone}>
          <TrustIcon className="size-3.5" aria-hidden />
          Model trust: {trustWord}
          {rhoText ? ` · ${rhoText}` : ""}
          {iccText ? ` · ${iccText}` : ""}
        </StatusPill>

        {activeJob ? (
          <StatusPill tone="accent">
            <Loader2 className="size-3 animate-spin motion-reduce:animate-none" aria-hidden />
            {activeJob.stage ?? activeJob.kind} {activeJob.progress != null ? `· ${formatProb(activeJob.progress).text}` : ""}
          </StatusPill>
        ) : null}

        {audit ? (
          <StatusPill tone={audit.valid ? "good" : "bad"} className="max-lg:hidden">
            {audit.valid ? <ShieldCheck className="size-3.5" aria-hidden /> : <ShieldAlert className="size-3.5" aria-hidden />}
            {audit.valid
              ? `Audit verified${audit.checked_rows != null ? ` · ${audit.checked_rows}` : ""}`
              : `Audit chain broken${audit.broken_seq_id != null ? ` @ #${audit.broken_seq_id}` : ""}`}
          </StatusPill>
        ) : null}

        {anonymizeOn ? (
          <StatusPill tone="accent" className="max-lg:hidden">
            <Lock className="size-3" aria-hidden />
            Anonymized
          </StatusPill>
        ) : null}
      </div>
    </div>
  );

  return (
    <header aria-label="Campaign workspace header" className={cn("flex flex-col print:hidden", stages.length > 0 && "mb-5", !inShell && "gap-3")}>
      <ShellSlot name="header">{identity}</ShellSlot>

      {/* The scale-up stage track: one hairline-divided row, not six cards. */}
      {stages.length > 0 ? (
        <div aria-label="6-stage scale-up progression" className="-mx-1 flex overflow-x-auto border-b border-line pb-2">
          {stages.map((st, idx) => {
            const g = gates.find((x) => x.key === st.key);
            const decision = g?.decision ?? st.gate?.decision ?? null;
            const hasBlockers = Boolean(g?.computed_evidence?.available && g.computed_evidence.blockers?.length);
            const isCurrent = currentStage === st.key;
            const gate =
              decision === "go"
                ? { text: "Go", cls: "text-good" }
                : decision === "no_go" || hasBlockers
                  ? { text: hasBlockers && decision !== "no_go" ? "Blocked" : "No-Go", cls: "text-bad" }
                  : decision === "pending"
                    ? { text: "Pending", cls: "text-warn" }
                    : { text: "Open", cls: "text-fg-muted" };
            return (
              <Link
                key={st.key}
                href={`${campaignHref(id, "scale-up")}#stage-gates`}
                aria-current={isCurrent ? "step" : undefined}
                className={cn(
                  "flex min-w-36 flex-1 flex-col gap-0.5 rounded-md border-l border-line px-2.5 py-1 text-left first:border-l-0 hover:bg-hover",
                  isCurrent && "bg-brand",
                )}
              >
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-caption font-medium text-fg">
                    {idx + 1}. {st.label}
                  </span>
                  <span className={cn("shrink-0 text-caption", isCurrent ? "text-fg" : gate.cls)}>{gate.text}</span>
                </span>
                <span className="font-mono text-caption text-fg-muted tabular-nums">{volumeWindow(st)}</span>
              </Link>
            );
          })}
        </div>
      ) : null}
    </header>
  );
}
