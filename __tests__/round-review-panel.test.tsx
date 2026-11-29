// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { RoundReviewPanel } from "@/components/shell/round-review-panel";

const CMP = "cmp_0123456789abcdef0123456789abcdef";
const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as unknown as Response;
const fail = (status: number, body: unknown) => ({ ok: false, status, json: async () => body, headers: new Headers() }) as unknown as Response;

const ROLES = [
  { key: "scout", model_group: null, description: "Finds relevant sources without a model." },
  { key: "planner", model_group: "planner", description: "Proposes cited claims for code checks and review." },
  { key: "critic", model_group: "critic", description: "Reviews checked claims against their sources." },
  { key: "reporter", model_group: "reporter", description: "Summarises supported claims only." },
];

const REVIEW = {
  claims: [
    {
      id: "C1",
      text: "Round 2 improved measured titer to 6.2 g/L [S1].",
      sources: [{ kind: "row", id: "row:4", quote: "titer 6.2 g/L", campaign_id: CMP }],
      verdict: "supported",
      issues: ["Consistent with row 4"],
    },
    {
      id: "C2",
      text: "",
      sources: [],
      verdict: "rejected",
      issues: ["sentence failed citation, number or guide checks"],
    },
  ],
  report: "Round 2 improved measured titer to 6.2 g/L [S1].",
  abstained: false,
  ledger: [
    { role: "scout", kind: "retrieved", claim_id: null, verdict: null, reasons: [] },
    { role: "planner", kind: "checked", claim_id: "C1", verdict: "unreviewed", reasons: [] },
    { role: "critic", kind: "judged", claim_id: "C1", verdict: "supported", reasons: ["Consistent with row 4"] },
  ],
  next: {
    state: "round_complete",
    step: "Fold round 2 results",
    why: "All started runs have results.",
    why_it_matters: "Updates the surrogate.",
    action_route: "/campaign/learn",
    blockers: [],
    campaign_id: CMP,
  },
};

describe("RoundReviewPanel", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    fetchMock = vi.fn(async (url: string) => {
      if (url.includes("/api/assist/review/roles")) return ok(ROLES);
      if (url.includes("/api/assist/review")) return ok(REVIEW);
      return fail(404, { detail: "Not Found" });
    });
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("does not fetch on mount, runs review on click and displays claims and verdicts", async () => {
    render(<RoundReviewPanel campaignId={CMP} />);
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Review current round" }));
    expect((await screen.findAllByText(/Round 2 improved measured titer/)).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("C1")).toBeTruthy();
    expect(screen.getByText("C2")).toBeTruthy();
    expect(screen.getByText("Rejected")).toBeTruthy();
    expect(screen.getByText(/row:4/)).toBeTruthy();
  });

  it("shows an honest message when assist is disabled on the engine", async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes("/api/assist/review/roles")) return ok(ROLES);
      return fail(404, { error: "assistant is disabled", code: "assist_disabled" });
    });
    render(<RoundReviewPanel campaignId={CMP} />);
    fireEvent.click(screen.getByRole("button", { name: "Review current round" }));
    expect(await screen.findByText(/No provider is enabled on this engine/)).toBeTruthy();
  });
});
