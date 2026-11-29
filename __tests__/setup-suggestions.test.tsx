// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SetupSuggestionsPanel, rolesInputFromDraft } from "@/components/setup/setup-suggestions-panel";

const CMP = "cmp_0123456789abcdef0123456789abcdef";
const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as unknown as Response;

const SUGGESTIONS_RESPONSE = {
  campaign_id: CMP,
  status: "suggestions",
  applied: false,
  notice: "Suggestions only. Nothing has been applied: confirm or change each role in the campaign setup.",
  target: "titer_g_L",
  role_vocabulary: [
    { role: "setting", roles_key: "features", meaning: "a process input you choose before the run" },
    { role: "outcome", roles_key: "target", meaning: "a result measured after the run" },
  ],
  suggestions: [
    {
      column: "pH",
      role: "setting",
      roles_key: "features",
      unit: null,
      unit_source: null,
      reason: "A column with values you could choose before a run.",
      reason_source: "engine",
      confidence: "low",
      evidence: [],
      engine_role: "setting",
      model_role: null,
      requires_confirmation: true,
    },
    {
      column: "titer_g_L",
      role: "outcome",
      roles_key: "target",
      unit: "g/L",
      unit_source: "header",
      reason: "This is the target you chose.",
      reason_source: "engine",
      confidence: "high",
      evidence: [{ role: "outcome", note: "you chose this column as the target" }],
      engine_role: "outcome",
      model_role: null,
      requires_confirmation: true,
    },
  ],
  left_out_identity_columns: 1,
  roles_draft: {
    target: "titer_g_L",
    features: ["pH"],
    categoricals: [],
    groups: null,
    ids: ["run_id"],
    strain: null,
    covariates: [],
    outputs: [],
    unplaced: [],
  },
  confidence_basis: "Set by the engine, never by the model.",
  provider_path: "offline",
  offline: true,
};

describe("SetupSuggestionsPanel", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    fetchMock = vi.fn(async () => ok(SUGGESTIONS_RESPONSE));
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("fetches advisory suggestions on demand and only applies when the user clicks confirm", async () => {
    const onApplyDraft = vi.fn();
    render(<SetupSuggestionsPanel campaignId={CMP} target="titer_g_L" onApplyDraft={onApplyDraft} />);

    const summary = screen.getByText("Suggested column roles and units");
    const details = summary.closest("details") as HTMLDetailsElement;
    details.open = true;
    fireEvent(details, new Event("toggle"));
    fireEvent.click(screen.getByRole("button", { name: /Suggest roles and units/ }));

    expect(await screen.findByText(/Suggestions only\. Nothing has been applied/)).toBeTruthy();
    expect(screen.getByText("pH")).toBeTruthy();
    expect(screen.getByText("g/L")).toBeTruthy();
    expect(screen.getByText(/1 identity column omitted/)).toBeTruthy();
    expect(onApplyDraft).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Apply suggested roles and re-fit" }));
    expect(onApplyDraft).toHaveBeenCalledWith({
      target: "titer_g_L",
      features: ["pH"],
      ids: ["run_id"],
    });
  });

  it("rolesInputFromDraft returns null when draft has no features", () => {
    expect(
      rolesInputFromDraft(
        { target: "titer_g_L", features: [], categoricals: [], groups: null, ids: [], strain: null, covariates: [], outputs: [], unplaced: [] },
        "titer_g_L",
      ),
    ).toBeNull();
  });
});
