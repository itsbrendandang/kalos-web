"use client";

/*
 * Advisory column role and unit suggestions
 * (POST /api/campaigns/{campaign_id}/setup/suggestions).
 *
 * Honesty rules:
 * - Nothing is applied automatically; the engine enforces `applied: false` and
 *   `requires_confirmation: true` on every suggestion.
 * - Confidence is always engine-set from evidence (never model-set).
 * - If the user still holds the uploaded sheet (`onApplyDraft` provided), they
 *   can explicitly confirm to re-fit with the suggested roles.
 */

import { useState } from "react";
import { AlertTriangle, CheckCircle2, Info, Loader2, Sparkles } from "lucide-react";
import { Disclosure } from "@/components/kit/disclosure";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { ColumnRolesInput } from "@/lib/api";
import { getSetupSuggestions, isRouteMissing, type SetupColumnSuggestion, type SetupRolesDraft, type SetupSuggestionsResult } from "@/lib/assist";
import { EngineError, errorMessage } from "@/lib/engine-error";
import { formatValue } from "@/lib/num";

type SuggestionsState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "data"; result: SetupSuggestionsResult };

const ROLE_LABEL: Record<string, string> = {
  setting: "Setting (input)",
  outcome: "Outcome",
  covariate: "Covariate",
  batch_group: "Batch / group",
  clone: "Clone / strain",
  id: "Identifier",
  derived_from_target: "Derived from target",
};

function confidenceBadge(confidence: SetupColumnSuggestion["confidence"]) {
  if (confidence === "high") {
    return (
      <Badge tone="good">
        <CheckCircle2 aria-hidden />
        High
      </Badge>
    );
  }
  if (confidence === "low") {
    return (
      <Badge tone="warn">
        <AlertTriangle aria-hidden />
        Low
      </Badge>
    );
  }
  return (
    <Badge tone="neutral">
      <Info aria-hidden />
      Medium
    </Badge>
  );
}

/** Convert the engine's `roles_draft` into a `ColumnRolesInput` when the user explicitly confirms. */
export function rolesInputFromDraft(draft: SetupRolesDraft, fallbackTarget: string): ColumnRolesInput | null {
  const target = draft.target ?? fallbackTarget;
  if (!target || draft.features.length === 0) return null;
  return {
    target,
    features: [...draft.features],
    ...(draft.ids.length > 0 ? { ids: [...draft.ids] } : {}),
  };
}

export function SetupSuggestionsPanel({
  campaignId,
  target,
  busy = false,
  archived = false,
  onApplyDraft,
}: {
  campaignId: string;
  target: string;
  busy?: boolean;
  archived?: boolean;
  onApplyDraft?: (roles: ColumnRolesInput) => void;
}) {
  const [state, setState] = useState<SuggestionsState>({ status: "idle" });
  const [unsupported, setUnsupported] = useState(false);

  if (unsupported) return null;

  async function fetchSuggestions() {
    setState({ status: "loading" });
    try {
      const result = await getSetupSuggestions(campaignId, target);
      setState({ status: "data", result });
    } catch (err) {
      if (isRouteMissing(err)) {
        setUnsupported(true);
        return;
      }
      if (err instanceof EngineError && err.code === "no_sheet") {
        setState({ status: "error", message: "Upload a run sheet to this campaign first." });
        return;
      }
      if (err instanceof EngineError && err.code === "rate_limited") {
        setState({ status: "error", message: "Too many requests in a short time. Try again shortly." });
        return;
      }
      setState({ status: "error", message: errorMessage(err).message });
    }
  }

  const count = (n: number) => formatValue(n, { quantity: "count" }).text;

  return (
    <Disclosure
      summary="Suggested column roles and units"
      meta={state.status === "data" ? `${count(state.result.suggestions.length)} columns` : "advisory only"}
    >
      <div className="flex flex-col gap-4 pt-1">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-[68ch] text-caption text-fg-muted">
            Ask the engine to suggest a role and unit for each column of the uploaded sheet. Suggestions are advisory only and never applied automatically.
          </p>
          <Button type="button" size="sm" variant="outline" disabled={state.status === "loading" || busy} onClick={() => void fetchSuggestions()}>
            {state.status === "loading" ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden />
                Checking columns...
              </>
            ) : (
              <>
                <Sparkles className="size-4" aria-hidden />
                {state.status === "data" ? "Refresh suggestions" : "Suggest roles and units"}
              </>
            )}
          </Button>
        </div>

        <div aria-live="polite" className="flex flex-col gap-3">
          {state.status === "error" ? (
            <p className="text-body text-bad">Could not load column suggestions. {state.message}</p>
          ) : state.status === "data" ? (
            <SuggestionsResultView
              result={state.result}
              fallbackTarget={target}
              busy={busy}
              archived={archived}
              onApplyDraft={onApplyDraft}
            />
          ) : null}
        </div>
      </div>
    </Disclosure>
  );
}

function SuggestionsResultView({
  result,
  fallbackTarget,
  busy,
  archived,
  onApplyDraft,
}: {
  result: SetupSuggestionsResult;
  fallbackTarget: string;
  busy: boolean;
  archived: boolean;
  onApplyDraft?: (roles: ColumnRolesInput) => void;
}) {
  const draftRoles = rolesInputFromDraft(result.roles_draft, fallbackTarget);
  const count = (n: number) => formatValue(n, { quantity: "count" }).text;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 text-caption text-fg-muted">
        <Badge tone="neutral">Suggestions only (not applied)</Badge>
        {result.provider_path ? (
          <Badge variant="outline">Source: {result.provider_path === "offline" ? "Engine rules (offline)" : result.provider_path}</Badge>
        ) : null}
        {result.left_out_identity_columns > 0 ? (
          <span>
            {count(result.left_out_identity_columns)} identity {result.left_out_identity_columns === 1 ? "column" : "columns"} omitted.
          </span>
        ) : null}
      </div>

      <p className="text-caption text-fg-muted">{result.notice}</p>

      <div className="overflow-x-auto rounded-xl border border-border bg-surface">
        <table className="w-full border-collapse text-left text-body">
          <thead>
            <tr className="border-b border-border bg-subtle text-caption font-medium text-fg-muted">
              <th scope="col" className="px-3 py-2">
                Column
              </th>
              <th scope="col" className="px-3 py-2">
                Suggested role
              </th>
              <th scope="col" className="px-3 py-2">
                Unit
              </th>
              <th scope="col" className="px-3 py-2">
                Confidence
              </th>
              <th scope="col" className="px-3 py-2">
                Reason and evidence
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {result.suggestions.map((s) => (
              <tr key={s.column} className="align-top">
                <th scope="row" className="px-3 py-2 font-mono text-code font-normal text-fg">
                  {s.column}
                </th>
                <td className="px-3 py-2 text-body text-fg">
                  <div>{ROLE_LABEL[s.role] ?? s.role}</div>
                  <div className="font-mono text-code text-fg-muted">{s.roles_key}</div>
                </td>
                <td className="px-3 py-2 text-body text-fg">
                  {s.unit ? (
                    <>
                      <span>{s.unit}</span>
                      {s.unit_source ? <span className="block text-caption text-fg-muted">from {s.unit_source}</span> : null}
                    </>
                  ) : (
                    <span className="text-fg-muted">n/a</span>
                  )}
                </td>
                <td className="px-3 py-2">{confidenceBadge(s.confidence)}</td>
                <td className="px-3 py-2">
                  <p className="text-caption text-fg">{s.reason}</p>
                  {s.evidence.length > 0 ? (
                    <ul className="mt-1 flex flex-col gap-0.5 text-caption text-fg-muted">
                      {s.evidence.map((ev, i) => (
                        <li key={`${s.column}:ev:${i}`}>{ev.note}</li>
                      ))}
                    </ul>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {result.roles_draft.unplaced.length > 0 ? (
        <p className="text-caption text-warn">
          Multiple group or clone candidates could not be placed automatically:{" "}
          {result.roles_draft.unplaced.map((u) => `${u.column} (${ROLE_LABEL[u.role] ?? u.role})`).join(", ")}.
        </p>
      ) : null}

      <p className="text-caption text-fg-muted">{result.confidence_basis}</p>

      {onApplyDraft && draftRoles && !archived ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" size="sm" disabled={busy} onClick={() => onApplyDraft(draftRoles)}>
            Apply suggested roles and re-fit
          </Button>
          <span className="text-caption text-fg-muted">
            Re-fits using target <span className="font-mono text-code text-fg">{draftRoles.target}</span> and {count(draftRoles.features.length)} suggested{" "}
            {draftRoles.features.length === 1 ? "input" : "inputs"}.
          </span>
        </div>
      ) : !archived ? (
        <p className="text-caption text-fg-muted">
          To apply different column roles, upload the sheet again or adjust them in the column check above while the file is loaded.
        </p>
      ) : null}
    </div>
  );
}
