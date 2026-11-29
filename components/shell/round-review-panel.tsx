"use client";

/*
 * Isolated round-review panel inside the Assistant column
 * (GET /api/assist/review/roles, POST /api/assist/review).
 *
 * Everything is triggered on user demand so opening a campaign makes no model
 * calls automatically. Verdicts, claims, sources and the audit ledger come
 * directly from the engine's isolated roles (scout, planner, critic, reporter).
 */

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { AlertTriangle, CheckCircle2, HelpCircle, Loader2, ShieldAlert, X } from "lucide-react";
import { Disclosure } from "@/components/kit/disclosure";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DEFAULT_REVIEW_QUESTION,
  REVIEW_MAX_QUESTION,
  getReviewRoles,
  isRouteMissing,
  requestRoundReview,
  type ReviewClaim,
  type ReviewResult,
  type ReviewRole,
} from "@/lib/assist";
import { EngineError, errorMessage } from "@/lib/engine-error";

type ReviewState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "disabled"; message: string }
  | { status: "error"; message: string }
  | { status: "data"; result: ReviewResult };

function verdictBadge(verdict: ReviewClaim["verdict"]) {
  if (verdict === "supported") {
    return (
      <Badge tone="good">
        <CheckCircle2 aria-hidden />
        Supported
      </Badge>
    );
  }
  if (verdict === "contested") {
    return (
      <Badge tone="warn">
        <AlertTriangle aria-hidden />
        Contested
      </Badge>
    );
  }
  if (verdict === "rejected") {
    return (
      <Badge tone="bad">
        <ShieldAlert aria-hidden />
        Rejected
      </Badge>
    );
  }
  return (
    <Badge tone="neutral">
      <HelpCircle aria-hidden />
      Unreviewed
    </Badge>
  );
}

function reviewErrorCopy(err: unknown): { disabled: boolean; message: string } {
  if (err instanceof EngineError) {
    if (err.code === "assist_disabled") {
      return {
        disabled: true,
        message: "Round review needs a configured language model. No provider is enabled on this engine.",
      };
    }
    if (err.code === "rate_limited") {
      return { disabled: false, message: "Too many review requests in a short time. Try again shortly." };
    }
    if (err.code === "provider_unavailable") {
      return { disabled: false, message: "The configured language model did not answer. Try again shortly." };
    }
  }
  return { disabled: false, message: errorMessage(err).message };
}

export function RoundReviewPanel({ campaignId }: { campaignId: string }) {
  const [state, setState] = useState<ReviewState>({ status: "idle" });
  const [roles, setRoles] = useState<ReviewRole[] | null>(null);
  const [rolesError, setRolesError] = useState<string | null>(null);
  const [rolesLoading, setRolesLoading] = useState(false);
  const rolesRequested = useRef(false);
  const [unsupported, setUnsupported] = useState(false);
  const [showCustom, setShowCustom] = useState(false);
  const [question, setQuestion] = useState("");

  const loadRoles = useCallback(async () => {
    if (rolesRequested.current) return;
    rolesRequested.current = true;
    setRolesLoading(true);
    setRolesError(null);
    try {
      const list = await getReviewRoles();
      setRoles(list);
    } catch (err) {
      if (err instanceof EngineError && err.code === "assist_disabled") {
        setRolesError(reviewErrorCopy(err).message);
        return;
      }
      if (isRouteMissing(err)) {
        setUnsupported(true);
        return;
      }
      rolesRequested.current = false;
      setRolesError(errorMessage(err).message);
    } finally {
      setRolesLoading(false);
    }
  }, []);

  if (unsupported) return null;

  async function runReview(customQuestion?: string) {
    setState({ status: "loading" });
    void loadRoles();
    try {
      const result = await requestRoundReview(campaignId, customQuestion);
      setState({ status: "data", result });
    } catch (err) {
      if (err instanceof EngineError && err.code === "assist_disabled") {
        const copy = reviewErrorCopy(err);
        setState({ status: "disabled", message: copy.message });
        return;
      }
      if (isRouteMissing(err)) {
        setUnsupported(true);
        return;
      }
      const copy = reviewErrorCopy(err);
      setState(copy.disabled ? { status: "disabled", message: copy.message } : { status: "error", message: copy.message });
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (state.status === "loading") return;
    void runReview(question.trim() || DEFAULT_REVIEW_QUESTION);
  }

  return (
    <section aria-label="Round review" className="rounded-xl border border-border bg-bg">
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
        <h3 className="text-caption font-medium text-fg-muted">Round review</h3>
        {state.status === "data" ? (
          <button
            type="button"
            onClick={() => setState({ status: "idle" })}
            aria-label="Clear round review"
            className="rounded-md p-1 text-fg-muted hover:bg-subtle hover:text-fg"
          >
            <X className="size-4" aria-hidden />
          </button>
        ) : null}
      </div>

      <div className="flex flex-col gap-3 p-3">
        <p className="text-caption text-fg-muted">
          Checks cited claims against this campaign&apos;s records using isolated review roles. Nothing is written to the campaign.
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={state.status === "loading"}
            onClick={() => void runReview(showCustom ? question.trim() || DEFAULT_REVIEW_QUESTION : undefined)}
          >
            {state.status === "loading" ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden />
                Reviewing round...
              </>
            ) : (
              "Review current round"
            )}
          </Button>
          <button
            type="button"
            onClick={() => setShowCustom((v) => !v)}
            className="text-caption text-fg-muted underline underline-offset-4 hover:text-fg"
          >
            {showCustom ? "Use default prompt" : "Custom focus"}
          </button>
        </div>

        {showCustom ? (
          <form onSubmit={handleSubmit} className="flex flex-col gap-2">
            <label className="flex flex-col gap-1 text-caption text-fg-muted">
              Review focus
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                maxLength={REVIEW_MAX_QUESTION}
                placeholder={DEFAULT_REVIEW_QUESTION}
                className="h-9 rounded-lg border border-border-input bg-surface px-2.5 text-body text-fg outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              />
            </label>
          </form>
        ) : null}

        <div aria-live="polite" className="flex flex-col gap-2">
          {state.status === "disabled" ? (
            <p className="text-caption text-fg-muted">{state.message}</p>
          ) : state.status === "error" ? (
            <p className="text-caption text-bad">The review did not complete. {state.message}</p>
          ) : state.status === "data" ? (
            <ReviewOutput result={state.result} />
          ) : null}
        </div>

        <Disclosure summary="Review roles" meta={roles ? `${roles.length} roles` : undefined}>
          <ReviewRolesList roles={roles} loading={rolesLoading} error={rolesError} onLoad={loadRoles} />
        </Disclosure>
      </div>
    </section>
  );
}

function ReviewRolesList({
  roles,
  loading,
  error,
  onLoad,
}: {
  roles: ReviewRole[] | null;
  loading: boolean;
  error: string | null;
  onLoad: () => Promise<void>;
}) {
  useEffect(() => {
    void onLoad();
  }, [onLoad]);

  if (loading) return <p className="text-caption text-fg-muted">Loading roles...</p>;
  if (error) return <p className="text-caption text-bad">{error}</p>;
  if (!roles || roles.length === 0) return <p className="text-caption text-fg-muted">No review roles reported.</p>;

  return (
    <ul className="flex flex-col gap-1.5 text-caption">
      {roles.map((r) => (
        <li key={r.key} className="rounded-lg border border-border bg-surface px-2.5 py-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-code text-fg">{r.key}</span>
            <span className="text-caption text-fg-muted">{r.model_group ? `group: ${r.model_group}` : "no model"}</span>
          </div>
          <p className="mt-0.5 text-fg-muted">{r.description}</p>
        </li>
      ))}
    </ul>
  );
}

function ReviewOutput({ result }: { result: ReviewResult }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-lg border border-border bg-surface p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-caption font-medium text-fg-muted">Summary</span>
          {result.abstained ? (
            <Badge tone="warn">
              <AlertTriangle aria-hidden />
              Abstained
            </Badge>
          ) : (
            <Badge tone="good">
              <CheckCircle2 aria-hidden />
              Supported
            </Badge>
          )}
        </div>
        <p className="mt-1.5 text-body text-fg">{result.report}</p>
      </div>

      {result.claims.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {result.claims.map((c) => (
            <li key={c.id} className="rounded-lg border border-border bg-surface p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-code text-fg">{c.id}</span>
                {verdictBadge(c.verdict)}
              </div>
              {c.text ? <p className="mt-1 text-caption text-fg">{c.text}</p> : <p className="mt-1 text-caption text-fg-muted">Claim text withheld after checks.</p>}
              {c.issues.length > 0 ? (
                <ul className="mt-1 flex list-disc flex-col gap-0.5 pl-4 text-caption text-fg-muted">
                  {c.issues.map((issue, idx) => (
                    <li key={`${c.id}:issue:${idx}`}>{issue}</li>
                  ))}
                </ul>
              ) : null}
              {c.sources.length > 0 ? (
                <p className="mt-1 text-caption text-fg-muted">
                  Sources: {c.sources.map((s) => s.citation ?? `${s.kind}:${s.id}`).join(", ")}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {result.ledger.length > 0 ? (
        <Disclosure summary="Verification ledger" meta={`${result.ledger.length} steps`}>
          <ol className="flex flex-col gap-1 text-caption text-fg-muted">
            {result.ledger.map((ev, i) => (
              <li key={`${ev.role}:${ev.kind}:${ev.claim_id ?? i}`}>
                <span className="font-mono text-code text-fg">{ev.role}</span> {ev.kind}
                {ev.claim_id ? ` (${ev.claim_id})` : ""}
                {ev.verdict ? ` — ${ev.verdict}` : ""}
                {ev.reasons.length ? `: ${ev.reasons.join("; ")}` : ""}
              </li>
            ))}
          </ol>
        </Disclosure>
      ) : null}
    </div>
  );
}
