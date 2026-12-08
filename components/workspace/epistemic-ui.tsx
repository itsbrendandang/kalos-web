"use client";

import type { ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";

export type PillTone = "good" | "warn" | "bad" | "neutral" | "accent";

const TONE_CLASS: Record<PillTone, string> = {
  good: "border-good/30 bg-good-soft text-good",
  warn: "border-warn/30 bg-warn-soft text-warn",
  bad: "border-bad/30 bg-bad-soft text-bad",
  accent: "border-accent/30 bg-accent-soft text-accent",
  neutral: "border-border bg-subtle text-fg-muted",
};

export function StatusPill({
  tone = "neutral",
  children,
  className,
}: {
  tone?: PillTone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-caption font-medium tabular-nums",
        TONE_CLASS[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function EpistemicLegend({
  showUncensored = false,
  className,
}: {
  showUncensored?: boolean;
  className?: string;
}) {
  return (
    <div
      aria-label="Epistemic chart legend"
      className={cn(
        "flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-lg border border-border bg-subtle/60 px-3 py-1.5 text-caption text-fg-muted",
        className,
      )}
    >
      <span className="inline-flex items-center gap-1.5">
        <span className="size-2 rounded-full bg-fg" aria-hidden />
        Measured run
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span aria-hidden className="font-mono text-warn">
          ▽
        </span>
        &lt;LOD (censored, never imputed)
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="size-2 rounded-full border border-dashed border-fg-muted" aria-hidden />
        Pending run
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span aria-hidden className="text-accent">
          ★
        </span>
        Proposal
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="inline-block h-0.5 w-4 bg-accent" aria-hidden />
        GP mean
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="inline-block h-2.5 w-4 rounded-xs bg-accent/20" aria-hidden />
        model_based GP 95%
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="inline-block h-0 w-4 border-t border-dashed border-accent" aria-hidden />
        held_out_past_runs 95% (conformal)
      </span>
      {showUncensored ? (
        <span className="inline-flex items-center gap-1.5 text-warn">
          <span className="inline-block h-0 w-4 border-t border-dotted border-warn" aria-hidden />
          uncensored_model_held_out 95%
        </span>
      ) : null}
    </div>
  );
}

export function RefusalCard({
  title = "Refused or unavailable",
  code,
  reason,
  location,
  whatWouldFixIt,
  severity = "warn",
}: {
  title?: string;
  code?: string | null;
  reason: string;
  location?: string | null;
  whatWouldFixIt?: string | null;
  severity?: "warn" | "bad" | "info";
}) {
  const Icon = severity === "bad" ? XCircle : severity === "info" ? Info : AlertTriangle;
  const tone =
    severity === "bad"
      ? "border-bad/40 bg-bad-soft/60"
      : severity === "info"
        ? "border-border-strong bg-subtle"
        : "border-warn/40 bg-warn-soft/60";
  const iconColor = severity === "bad" ? "text-bad" : severity === "info" ? "text-fg-muted" : "text-warn";
  return (
    <div role="status" className={cn("flex flex-col gap-1.5 rounded-xl border p-3.5 text-body", tone)}>
      <div className="flex flex-wrap items-center gap-2">
        <Icon className={cn("size-4 shrink-0", iconColor)} aria-hidden />
        <span className="font-medium text-fg">{title}</span>
        {code ? <code className="rounded bg-surface px-1.5 py-0.5 font-mono text-caption text-fg-muted">{code}</code> : null}
      </div>
      <p className="text-body text-fg">{reason}</p>
      {location ? <p className="font-mono text-caption text-fg-muted">Location: {location}</p> : null}
      {whatWouldFixIt ? (
        <p className="text-caption text-fg-muted">
          <span className="font-medium text-fg">What would fix it:</span> {whatWouldFixIt}
        </p>
      ) : null}
    </div>
  );
}

export function MetricGauge({
  label,
  valueText,
  fraction,
  targetFraction,
  targetLabel,
  hint,
  healthy,
}: {
  label: string;
  valueText: string;
  fraction: number | null;
  targetFraction?: number;
  targetLabel?: string;
  hint?: string;
  healthy?: boolean | null;
}) {
  const pct = fraction != null ? Math.max(0, Math.min(100, fraction * 100)) : 0;
  const targetPct = targetFraction != null ? Math.max(0, Math.min(100, targetFraction * 100)) : null;
  const fillClass = healthy === false ? "bg-warn" : healthy === true ? "bg-good" : "bg-accent";
  return (
    <div className="flex flex-col gap-1.5 rounded-xl border border-border bg-surface p-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-label text-fg">{label}</span>
        <span className="inline-flex items-center gap-1.5 font-mono text-body font-medium text-fg tabular-nums">
          {healthy === true ? <CheckCircle2 className="size-3.5 text-good" aria-hidden /> : null}
          {valueText}
        </span>
      </div>
      <div className="relative h-2 w-full overflow-hidden rounded-full bg-subtle">
        {fraction != null ? <div className={cn("h-full rounded-full transition-all", fillClass)} style={{ width: `${pct}%` }} /> : null}
        {targetPct != null ? (
          <div
            aria-hidden
            className="absolute inset-y-0 w-0.5 bg-fg-muted"
            style={{ left: `${targetPct}%` }}
          />
        ) : null}
      </div>
      <div className="flex items-center justify-between gap-2 text-caption text-fg-muted tabular-nums">
        <span>{hint ?? ""}</span>
        {targetLabel ? <span>{targetLabel}</span> : null}
      </div>
    </div>
  );
}
