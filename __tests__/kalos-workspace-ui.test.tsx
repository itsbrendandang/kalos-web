// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { AnchorHTMLAttributes, ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/campaigns/cmp_ui/predict" }));

import { MultiFileHarmonize } from "@/components/harmonize/multi-file-harmonize";
import { CqaConstraintsBar } from "@/components/predict/cqa-constraints-bar";
import { AuditVerifyPanel } from "@/components/report/audit-verify-panel";
import { CmcDossierPanel } from "@/components/report/cmc-dossier-panel";
import { NorParExplorer } from "@/components/report/nor-par-explorer";
import { CloneScalePanel } from "@/components/scale/clone-scale-panel";
import { GatePanel } from "@/components/scale/gate-panel";
import { BatchPasteGrid } from "@/components/validate/batch-paste-grid";
import { CycleStepper } from "@/components/kit/cycle-stepper";
import { RawDataInspector } from "@/components/workspace/raw-data-inspector";
import { WorkspaceSelectionProvider } from "@/components/workspace/selection-context";
import { CampaignWorkspaceFrame } from "@/components/workspace/campaign-workspace-frame";
import { LinkedPlot } from "@/components/workspace/linked-plot";
import { EngineDataProvider } from "@/hooks/use-engine";
import type { CampaignRun, GateView, PopulatedResult } from "@/lib/api";
import type { DataPackage } from "@/lib/report-package";

const ID = "cmp_ui";
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });

const SAMPLE_ANALYSIS: PopulatedResult = {
  has_data: true,
  dataset: "ambr250_mAb07_round3.csv",
  updated: 1_795_100_000,
  target: "titer_g_L",
  goal: "maximize",
  n: 27,
  d: 2,
  group_col: null,
  targets: ["titer_g_L"],
  cv_spearman: 0.88,
  cv_ci95: [0.74, 0.95],
  best: 4.15,
  drivers: [],
  features: ["temperature_C", "feed_pct_d"],
  proposal_features: ["temperature_C", "feed_pct_d"],
  proposals: [],
  oof: [[4.0, 3.92]],
  noise: { n_recipes: 9, n_replicated: 3, replicate_aware: false, icc: 0.73, noise_sd: 0.12, signal_sd: 0.34, best_single: 4.15, best_reproducible: 4.1, scale: null },
  reliability: { spearman: 0.88, ci95: [0.74, 0.95], clears_floor: true, ci_excludes_zero: true, spearman_floor: 0.4, verdict: "clears_floor", unmodeled: [] },
  anonymized: true,
  coverage_basis: "held_out_past_runs",
};

const SAMPLE_PKG = {
  objective: { target: "titer_g_L", unit: "g/L", direction: "maximize" as const },
  runs: [
    { id: "R-0001", status: "measured" as const, recipe: { temperature_C: 35.0, feed_pct_d: 4.0 } },
  ],
  provenance: { input_sha256: "abc123", provenance_sha256: "def456", library_versions: {}, seed: 1, engine_version: "0.1.0", analysis_timestamp: 1 },
} as unknown as DataPackage;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Kalos workspace shell & linked brushing", () => {
  it("renders command bar badges, 6-stage stepper, and updates RawDataInspector on plot click", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith(`/api/campaigns/${ID}`)) {
          return json({ campaign: { id: ID, name: "mAb-07 · CHO", created_by: null, created_at: 1, updated_at: 1, archived_at: null, archived: false, seeded: false, is_default: false }, summary: { has_campaign: false } });
        }
        if (url.endsWith(`/api/campaigns/${ID}/analysis`)) return json(SAMPLE_ANALYSIS);
        if (url.includes(`/api/campaigns/${ID}/jobs`)) return json({ jobs: [] });
        if (url.endsWith(`/api/campaigns/${ID}/stages`)) {
          return json({
            campaign_id: ID, source: "default", updated_at: null, updated_by: null, current_stage: "s5", current_stage_basis: "recorded", orphaned_gates: [],
            stages: [{ key: "s5", label: "Pilot bioreactors", min_L: 2, max_L: 50, nominal_L: [2, 50], gate: { key: "s5", decision: "no_go", state: "recorded", basis: "recorded", current: null, history_count: 1 } }],
          });
        }
        if (url.endsWith(`/api/campaigns/${ID}/gates`)) {
          return json({ campaign_id: ID, stages_source: "default", current_stage: "s5", gates: [], orphaned_gates: [] });
        }
        if (url.includes("/api/audit/verify")) {
          return json({ valid: true, checked_rows: 10, head_hash: "956ce9f2026b" });
        }
        return json({});
      }),
    );

    const { container } = render(
      <EngineDataProvider campaignId={ID}>
        <CampaignWorkspaceFrame>
          <LinkedPlot
            title="Test parity"
            points={[{ id: "R-0060", kind: "run", x: 3.5, y: 3.6, mark: "measured", label: "R-0060", unit: "g/L" }]}
          />
        </CampaignWorkspaceFrame>
      </EngineDataProvider>,
    );

    expect(await screen.findByText("mAb-07 · CHO")).toBeTruthy();
    expect(await screen.findByText(/Audit verified · 10/)).toBeTruthy();
    expect(screen.getByText(/Anonymized/)).toBeTruthy();
    expect(screen.getByText(/Pilot bioreactors/)).toBeTruthy();

    const circle = container.querySelector("circle");
    expect(circle).toBeTruthy();
    fireEvent.click(circle!);
    expect(screen.getByText(/1 runs · 0 proposals selected/)).toBeTruthy();
  });
});

describe("MultiFileHarmonize", () => {
  it("drafts spec, shows RefusalCard on 400 ambiguous_feed_mode, and submits async harmonize with column-scoped feed_mode + setup.lod", async () => {
    const calls: string[] = [];
    let submittedSpec: Record<string, unknown> | null = null;
    let setupLodSaved: number | null = null;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        calls.push(url);
        if (url.endsWith("/api/harmonize/draft")) {
          return json({
            spec: {
              schema_version: "kalos-harmonize/1",
              tables: [
                {
                  table_id: "ambr250_mAb07_round3.csv",
                  kind: "timeseries",
                  join_key: "run_id",
                  time_column: "day",
                  time_unit: "d",
                  unpivot_timepoints: false,
                  columns: [
                    { raw_name: "run_id", canonical_name: "run_id", semantic_role: "run_id" },
                    { raw_name: "day", canonical_name: "day", semantic_role: "time" },
                    { raw_name: "Feed_mL", canonical_name: "feed_ml", semantic_role: "cpp", signal_kind: "feed", feed_mode: "auto" },
                  ],
                },
              ],
            },
            spec_sha256: "abc",
            source_hashes: { "ambr250_mAb07_round3.csv": "deadbeef123456" },
            tables: [{ table_id: "ambr250_mAb07_round3.csv", n_rows: 4, columns: ["run_id", "day", "Feed_mL"] }],
            warnings: [],
            created_by: "offline",
            model: null,
            provider_path: "offline",
            provider_attempts: [],
          });
        }
        if (url.endsWith(`/api/campaigns/${ID}/setup`) && init?.method === "PUT") {
          setupLodSaved = (JSON.parse(String(init.body)) as { lod?: number }).lod ?? null;
          return json({ setup: { goal: "maximize", bounds: {}, linear_constraints: [], target_unit: null, lod: setupLodSaved } });
        }
        if (url.endsWith(`/api/campaigns/${ID}/setup`)) {
          return json({ setup: { goal: "maximize", bounds: {}, linear_constraints: [], target_unit: null } });
        }
        if (url.includes(`/api/campaigns/${ID}/harmonize`) && calls.filter((c) => c.includes("/harmonize?async_job=true")).length === 1) {
          return json({ code: "ambiguous_feed_mode", error: "Feed_mL is monotonic with no cumulative/bolus hint" }, 400);
        }
        if (url.includes(`/api/campaigns/${ID}/harmonize`)) {
          const fd = init?.body as FormData | undefined;
          const rawSpec = fd?.get("spec_json");
          if (typeof rawSpec === "string") submittedSpec = JSON.parse(rawSpec) as Record<string, unknown>;
          return json({ job: { id: "job_harm_1", kind: "harmonize", state: "queued" } }, 202);
        }
        return json({});
      }),
    );

    render(<MultiFileHarmonize campaignId={ID} target="titer_g_L" />);
    const input = screen.getByLabelText("Choose multi-file instrument packet") as HTMLInputElement;
    const f = new File(["run_id,day,Feed_mL\nR1,1,5\nR2,2,10\n"], "ambr250_mAb07_round3.csv", { type: "text/csv" });
    fireEvent.change(input, { target: { files: [f] } });

    expect(await screen.findByText("Ambr 15 / 250")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Harmonize into campaign" }));
    expect(await screen.findByText("ambiguous_feed_mode")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Explicit setup.lod (optional numeric)"), { target: { value: "0.05" } });
    fireEvent.click(screen.getByRole("button", { name: "cumulative" }));
    fireEvent.click(screen.getByRole("button", { name: "Harmonize into campaign" }));
    expect(await screen.findByText(/Queued harmonize job job_harm_1/)).toBeTruthy();

    expect(setupLodSaved).toBe(0.05);
    const spec = submittedSpec as Record<string, unknown> | null;
    expect(spec?.feed_mode).toBeUndefined();
    expect(spec?.lod).toBeUndefined();
    const tbls = (spec?.tables ?? []) as { kind: string; assay_aggregation?: unknown; columns: { raw_name: string; feed_mode?: unknown }[] }[];
    expect(tbls[0]?.assay_aggregation).toBeUndefined();
    expect(tbls[0]?.columns.find((c) => c.raw_name === "Feed_mL")?.feed_mode).toBe("cumulative");
  });
});

describe("BatchPasteGrid", () => {
  it("converts mg/L -> g/L, keeps <LOD symbolic, and commits batch + single reanalyze", async () => {
    const recorded: { id: string; value: number }[] = [];
    let reanalyzed = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith(`/api/campaigns/${ID}`)) {
          return json({ campaign: { id: ID, name: "C", created_by: null, created_at: 1, updated_at: 1, archived_at: null, archived: false, seeded: false, is_default: false }, summary: { has_campaign: false } });
        }
        if (url.endsWith(`/api/campaigns/${ID}/analysis`)) return json(SAMPLE_ANALYSIS);
        if (url.includes(`/api/campaigns/${ID}/jobs`)) return json({ jobs: [] });
        if (url.includes("/result") && init?.method === "POST") {
          const body = JSON.parse(String(init.body)) as { value: number };
          const id = url.split("/runs/")[1].split("/result")[0];
          recorded.push({ id, value: body.value });
          return json({ id, awaiting: false, result: body.value, pred: 4.0, std: 0.1, mode: "exploit", reason: "ok", recipe: {}, round: 1 });
        }
        if (url.includes("/reanalyze/jobs") && init?.method === "POST") {
          reanalyzed += 1;
          return json({ job: { id: "re_1", campaign_id: ID, kind: "analysis", state: "succeeded", stage: "done", progress: 1, attempts: 1, created_at: 1, started_at: 1, finished_at: 2, updated_at: 2, cancel_requested: false, input_bytes: 10, error: null, campaign_generation: null } });
        }
        return json({});
      }),
    );

    const runs: CampaignRun[] = [
      { id: "ab12cd3456", recipe: {}, pred: 4.0, std: 0.1, mode: "exploit", reason: "r", result: null, awaiting: true, round: 1 },
      { id: "R-0062", recipe: {}, pred: 3.9, std: 0.1, mode: "exploit", reason: "r", result: null, awaiting: true, round: 1 },
    ];

    render(
      <EngineDataProvider campaignId={ID}>
        <BatchPasteGrid runs={runs} analysis={SAMPLE_ANALYSIS} unit="g/L" readOnly={false} />
      </EngineDataProvider>,
    );

    fireEvent.change(screen.getByLabelText("Paste batch results"), {
      target: { value: "ab12cd\t4100 mg/L\nR-0062\t<LOD" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply paste" }));

    expect(screen.getByText(/converted 4100 mg\/L → 4\.1 g\/L/)).toBeTruthy();
    expect(screen.getByText(/<LOD symbolic/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Commit batch \(1 rows\)/ }));
    await waitFor(() => expect(reanalyzed).toBe(1));
    expect(recorded).toEqual([{ id: "ab12cd3456", value: 4.1 }]);
  });

  it("renders CqaConstraintsBar validation and preserves saved constraints before re-analysis", async () => {
    let savedBody: Record<string, unknown> | null = null;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith(`/api/campaigns/${ID}/setup`) && init?.method === "PUT") {
          savedBody = JSON.parse(String(init.body)) as Record<string, unknown>;
          return json({ setup: savedBody });
        }
        if (url.endsWith(`/api/campaigns/${ID}/setup`)) {
          return json({ setup: { goal: "maximize", bounds: {}, linear_constraints: [], target_unit: "g/L" } });
        }
        return json({});
      }),
    );

    const { unmount } = render(<CqaConstraintsBar campaignId={ID} analysis={SAMPLE_ANALYSIS} />);
    fireEvent.change(screen.getByPlaceholderText(/CQA column/), { target: { value: "HMW_pct" } });
    fireEvent.change(screen.getByPlaceholderText("Lower (min)"), { target: { value: "5" } });
    fireEvent.change(screen.getByPlaceholderText("Upper (max)"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: /Add CQA bound/ }));
    expect(screen.getByText(/Lower bound must be <= upper bound/)).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText("Lower (min)"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save CQA setup" }));
    await waitFor(() => expect(savedBody).not.toBeNull());
    expect(savedBody).toMatchObject({ cqa_constraints: [{ column: "HMW_pct", lower: null, upper: 2, hard: true }] });

    unmount();
    render(<CqaConstraintsBar campaignId={ID} analysis={SAMPLE_ANALYSIS} />);
    expect(screen.getByText("HMW_pct")).toBeTruthy();
  });
});

describe("MultiFileHarmonize refusal & offline retry", () => {
  it("offers offline deterministic retry on 403 external_llm_denied and clean hint on 409 campaign_has_runs", async () => {
    const draftModes: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith("/api/harmonize/draft")) {
          const mode = String((init?.body as FormData).get("mode"));
          draftModes.push(mode);
          if (mode === "auto") return json({ code: "external_llm_denied", error: "outbound LLM blocked" }, 403);
          return json({
            spec: { schema_version: "kalos-harmonize/1", tables: [{ table_id: "runs.csv", kind: "run_metadata", join_key: "run_id", columns: [{ raw_name: "run_id", semantic_role: "run_id" }] }] },
            spec_sha256: "abc",
            source_hashes: {},
            tables: [{ table_id: "runs.csv", n_rows: 3, columns: ["run_id"] }],
            warnings: [],
            created_by: "offline",
            model: null,
            provider_path: "offline",
            provider_attempts: [],
          });
        }
        if (url.includes(`/api/campaigns/${ID}/harmonize`)) {
          return json({ code: "campaign_has_runs", error: "Campaign already has runs", n_runs: 4 }, 409);
        }
        return json({});
      }),
    );

    render(<MultiFileHarmonize campaignId={ID} target="titer_g_L" />);
    const input = screen.getByLabelText("Choose multi-file instrument packet") as HTMLInputElement;
    const f = new File(["run_id\nR1\n"], "runs.csv", { type: "text/csv" });
    fireEvent.change(input, { target: { files: [f] } });

    fireEvent.click(await screen.findByRole("button", { name: "Retry in offline deterministic mode" }));
    expect(await screen.findByText(/Spec drafted \(offline\)/)).toBeTruthy();
    expect(draftModes).toEqual(["auto", "offline"]);

    fireEvent.click(screen.getByRole("button", { name: "Harmonize into campaign" }));
    expect((await screen.findAllByText("campaign_has_runs")).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Tick 'Replace existing runs' above and retry\./)).toBeTruthy();
  });
});

describe("Scale-Up clones & 409 gate_blocked override modal", () => {
  it("opens GateOverrideModal on 409 gate_blocked and resubmits with override=true", async () => {
    let calls = 0;
    let lastOverride: Record<string, unknown> | null = null;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith(`/api/campaigns/${ID}/gates/s5`) && init?.method === "PUT") {
          calls += 1;
          const body = JSON.parse(String(init.body)) as Record<string, unknown>;
          if (calls === 1) {
            return json({ code: "gate_blocked", detail: "Critical rank reversal between 2 L and 10 L" }, 409);
          }
          lastOverride = body;
          return json({
            campaign_id: ID,
            recorded: { id: 1, gate: "s5", decision: "go", note: String(body.note), evidence_linked: [], decided_by: "op", decided_at: 100, basis: "recorded" },
            gate: { key: "s5", stage_label: "Pilot", in_stage_definitions: true, decision: "go", state: "recorded", basis: "recorded", current: null, history_count: 1, history: [], history_truncated: false, computed_evidence: { available: false, basis: "computed", code: "x", reason: "x" } },
          });
        }
        return json({});
      }),
    );

    const gate: GateView = {
      key: "s5", stage_label: "Pilot", in_stage_definitions: true, decision: null, state: "open", basis: "recorded", current: null, history_count: 0, history: [], history_truncated: false,
      computed_evidence: {
        available: true, basis: "computed", source: "x", scope: "stage", note: "note", analysis_updated_at: 1, target: "titer_g_L", n_measured: 10, best_measured: null, reliability: null, promotion: null,
        blockers: [{ code: "top_clone_inverted", message: "Rank reversal: C-114 -> C-207 at 10 L" }],
      },
    };

    render(
      <GatePanel
        campaignId={ID}
        stage={{ key: "s5", label: "Pilot", minL: 2, maxL: 50, band: [2, 50], gate: { state: "open" } } as never}
        nextStage={null}
        gate={gate}
        readOnly={false}
        readOnlyReason={null}
        evidenceOptions={[]}
        selected={new Set()}
        onToggleEvidence={() => {}}
        onRecorded={() => {}}
      />,
    );

    fireEvent.click(screen.getByRole("radio", { name: /^Go/ }));
    fireEvent.change(screen.getByPlaceholderText("Why your team made this call"), { target: { value: "Advance with backup clone monitoring" } });
    fireEvent.click(screen.getByRole("button", { name: "Record decision" }));

    expect(await screen.findByText(/409 gate_blocked · Gate s5/)).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.change(screen.getByPlaceholderText(/Explain risk mitigation/), {
      target: { value: "Backup clone C-207 included in parallel 50 L train." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Record Go with override" }));

    await waitFor(() => expect(lastOverride).not.toBeNull());
    expect(lastOverride).toMatchObject({
      decision: "go",
      override: true,
      override_reason: "Backup clone C-207 included in parallel 50 L train.",
    });
  });

  it("loads clone registry, preserves metadata on status PUT, sorts scales physically, and logs append-only titer", async () => {
    let putBody: Record<string, unknown> | null = null;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith(`/api/campaigns/${ID}/clones`)) {
          return json({
            campaign_id: ID,
            clones: [{ label: "C-114", status: "lead", fields: { host: "CHO-K1" }, updated_at: 1, updated_by: "op" }],
            seen_in_data: ["C-114"],
            unregistered_labels: [],
            max_clones: 20,
          });
        }
        if (url.endsWith(`/api/campaigns/${ID}/clones/summary`)) return json({});
        if (url.includes("/clones/C-114/titer-history")) {
          return json({ campaign_id: ID, label: "C-114", limit: 40, history: { items: [{ id: 1, label: "C-114", basis: "harvest_titer", value: 4.1, unit: "g/L", scale_label: "2 L", age_kind: "pdl", age_value: 20, recorded_at: 1, actor: "op", basis_kind: "measured", is_correction: false }], has_more: false, next_before_id: null }, notes: "" });
        }
        if (url.endsWith(`/api/campaigns/${ID}/clones/C-114`) && init?.method === "PUT") {
          putBody = JSON.parse(String(init.body)) as Record<string, unknown>;
          return json({ campaign_id: ID, clone: { label: "C-114", status: String(putBody.status), fields: { host: "CHO-K1" }, updated_at: 2, updated_by: "op" } });
        }
        return json({});
      }),
    );

    render(
      <CloneScalePanel
        campaignId={ID}
        analysis={{
          ...SAMPLE_ANALYSIS,
          strain_summary: {
            available: true,
            reason: null,
            column: "clone",
            source: "data",
            policy: "fixed",
            fixed_level: null,
            reference_level: "C-114",
            target: "titer_g_L",
            refusals: [],
            levels: [
              {
                label: "C-114",
                n_runs: 6,
                n_recipes: 3,
                n_replicated_recipes: 1,
                n_fitted: 6,
                rounds: null,
                scales: ["10 L", "2 L"],
                flags: [],
                outcomes: {
                  titer_g_L: {
                    basis: "measured",
                    n_runs: 6,
                    n_missing: 0,
                    n_recipes: 3,
                    n_replicated_recipes: 1,
                    mean: 3.9,
                    sd: 0.2,
                    median: 3.9,
                    min: 3.6,
                    max: 4.1,
                    best: 4.1,
                    best_run_id: null,
                    ci95: null,
                    ci_reason: null,
                    coverage: 0.95,
                    replicate_sd: null,
                    replicate_sd_reason: null,
                    by_scale: {
                      "10 L": { basis: "measured", n_runs: 3, n_missing: 0, n_recipes: 2, n_replicated_recipes: 1, mean: 3.5, sd: 0.1, median: 3.5, min: 3.4, max: 3.6, best: 3.6, best_run_id: null, ci95: null, ci_reason: null, coverage: 0.95, replicate_sd: null, replicate_sd_reason: null },
                      "2 L": { basis: "measured", n_runs: 3, n_missing: 0, n_recipes: 2, n_replicated_recipes: 1, mean: 4.2, sd: 0.1, median: 4.2, min: 4.1, max: 4.3, best: 4.3, best_run_id: null, ci95: null, ci_reason: null, coverage: 0.95, replicate_sd: null, replicate_sd_reason: null },
                    },
                  },
                },
              },
              {
                label: "C-207",
                n_runs: 6,
                n_recipes: 3,
                n_replicated_recipes: 1,
                n_fitted: 6,
                rounds: null,
                scales: ["10 L", "2 L"],
                flags: [],
                outcomes: {
                  titer_g_L: {
                    basis: "measured",
                    n_runs: 6,
                    n_missing: 0,
                    n_recipes: 3,
                    n_replicated_recipes: 1,
                    mean: 4.0,
                    sd: 0.2,
                    median: 4.0,
                    min: 3.7,
                    max: 4.4,
                    best: 4.4,
                    best_run_id: null,
                    ci95: null,
                    ci_reason: null,
                    coverage: 0.95,
                    replicate_sd: null,
                    replicate_sd_reason: null,
                    by_scale: {
                      "10 L": { basis: "measured", n_runs: 3, n_missing: 0, n_recipes: 2, n_replicated_recipes: 1, mean: 4.3, sd: 0.1, median: 4.3, min: 4.2, max: 4.4, best: 4.4, best_run_id: null, ci95: null, ci_reason: null, coverage: 0.95, replicate_sd: null, replicate_sd_reason: null },
                      "2 L": { basis: "measured", n_runs: 3, n_missing: 0, n_recipes: 2, n_replicated_recipes: 1, mean: 3.8, sd: 0.1, median: 3.8, min: 3.7, max: 3.9, best: 3.9, best_run_id: null, ci95: null, ci_reason: null, coverage: 0.95, replicate_sd: null, replicate_sd_reason: null },
                    },
                  },
                },
              },
            ],
          },
        }}
        readOnly={false}
      />,
    );
    expect(await screen.findByText(/Rank reversal: C-114 → C-207/)).toBeTruthy();
    const slopeHeaders = screen.getAllByRole("columnheader").map((h) => h.textContent);
    expect(slopeHeaders.slice(0, 3)).toEqual(["clone", "2 L", "10 L"]);
    expect(screen.getAllByText("C-114").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("C-207")).toBeTruthy();
    expect(await screen.findByText(/pdl 20: 4\.1/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Status for clone C-114"), { target: { value: "backup" } });
    await waitFor(() => expect(putBody).toMatchObject({ status: "backup", host: "CHO-K1" }));
  });
});

describe("Report Stage-6 CMC, Audit verification & NOR/PAR explorer", () => {
  it("verifies audit chain, freezes + downloads CMC dossier, and displays joint_method caveat", async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        calls.push(url);
        if (url.includes("/api/audit/verify")) {
          return json({ valid: true, checked_rows: 12, head_hash: "deadbeef99" });
        }
        if (url.endsWith("/export/cmc-package")) {
          return json({
            bundle_id: "cmc_b1",
            sha256: "b".repeat(64),
            dossier_sha256: "c".repeat(64),
            manifest: { file_digests: { "dossier.json": "1".repeat(64), "audit_verification.json": "2".repeat(64) } },
            audit_verification: { valid: true },
          });
        }
        if (url.includes("/export/cmc-package/cmc_b1")) {
          return json({ bundle_id: "cmc_b1" });
        }
        return json({});
      }),
    );

    render(
      <WorkspaceSelectionProvider>
        <div className="flex flex-col gap-4">
          <AuditVerifyPanel campaignId={ID} pkg={SAMPLE_PKG} />
          <CmcDossierPanel campaignId={ID} />
          <NorParExplorer
            campaignId={ID}
            pkg={SAMPLE_PKG}
            last={{
              status: "answered",
              request: { threshold: 2.0, probability: 0.9, basis: "target" },
              requested_at: "2026-12-07T00:00:00Z",
              outcome: {
                status: "computed",
                method: "gp_posterior_box",
                basis: "predicted",
                model_based: true,
                must_verify_experimentally: true,
                statement: "ok",
                rule: {},
                fraction_of_design_space_meeting_rule: 0.65,
                joint_feasibility: { joint_method: "product_of_independent_marginals" },
                ranges: [
                  { feature: "temperature_C", low: 34.5, high: 36.0, design_low: 33, design_high: 37, basis: "model mean" },
                  { feature: "feed_pct_d", low: 3.0, high: 5.5, design_low: 2, design_high: 6, basis: "model mean" },
                ],
                nor: {
                  ranges: [
                    { feature: "temperature_C", low: 34.8, high: 35.6, design_low: 33, design_high: 37, basis: "model mean" },
                    { feature: "feed_pct_d", low: 3.5, high: 5.0, design_low: 2, design_high: 6, basis: "model mean" },
                  ],
                },
                by_scale: [
                  {
                    scale_L: 2,
                    status: "computed",
                    par: {
                      fraction_meeting_rule: 0.72,
                      ranges: [
                        { feature: "temperature_C", low: 34.6, high: 35.9, design_low: 33, design_high: 37, basis: "model mean" },
                        { feature: "feed_pct_d", low: 3.2, high: 5.2, design_low: 2, design_high: 6, basis: "model mean" },
                      ],
                    },
                    nor: {
                      ranges: [
                        { feature: "temperature_C", low: 34.8, high: 35.4, design_low: 33, design_high: 37, basis: "model mean" },
                        { feature: "feed_pct_d", low: 3.8, high: 4.5, design_low: 2, design_high: 6, basis: "model mean" },
                      ],
                    },
                  },
                  {
                    scale_L: 50,
                    status: "observed_only",
                    n_measured_runs: 4,
                    measured_mean: 4.25,
                    meets_threshold_count: 4,
                  },
                ],
              },
            }}
            onResult={() => {}}
          />
          <RawDataInspector />
        </div>
      </WorkspaceSelectionProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Verify audit chain" }));
    expect(await screen.findByText(/Chain verified · 12 events/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Freeze Stage-6 CMC dossier" }));
    expect(await screen.findByText(/Immutable bundle · cmc_b1/)).toBeTruthy();
    expect(screen.getByText("Audit chain verified")).toBeTruthy();
    expect(screen.getByText(new RegExp(`sha256: ${"b".repeat(64)}`))).toBeTruthy();
    expect(screen.getByText(/dossier\.json · audit_verification\.json/)).toBeTruthy();
    expect(screen.getByText(/product_of_independent_marginals/)).toBeTruthy();
    expect(calls.some((c) => c.includes("/export/cmc-package"))).toBe(true);

    // Array by_scale pills: click 2 L, click NOR box -> registers & populates R-0001 in RawDataInspector
    fireEvent.click(screen.getByRole("button", { name: "2 L" }));
    fireEvent.click(screen.getByText("NOR", { selector: "text" }));
    expect(await screen.findByText("1 runs · 0 proposals selected")).toBeTruthy();
    expect(screen.getByText("R-0001")).toBeTruthy();

    // Observed-only scale renders honest status summary instead of hiding behind another scale
    fireEvent.click(screen.getByRole("button", { name: "50 L" }));
    expect(screen.getByText(/Scale 50 L: observed only \(4 measured runs/)).toBeTruthy();
  });

  it("suppresses redundant subpage CycleStepper inside WorkspaceSelectionProvider while keeping overview stepper", () => {
    const steps = [
      { key: "harmonize" as const, n: 1 as const, label: "Harmonize", state: "done" as const, detail: "Loaded", href: "/campaigns/cmp_ui/harmonize" },
      { key: "predict" as const, n: 2 as const, label: "Predict", state: "current" as const, detail: "Now", href: "/campaigns/cmp_ui/predict" },
      { key: "validate" as const, n: 3 as const, label: "Validate", state: "upcoming" as const, detail: "Next", href: "/campaigns/cmp_ui/validate" },
    ];
    const { rerender } = render(<CycleStepper steps={steps} round={1} active="predict" />);
    expect(screen.getByRole("navigation", { name: "Round 1 cycle" })).toBeTruthy();

    rerender(
      <WorkspaceSelectionProvider>
        <CycleStepper steps={steps} round={1} active="predict" />
      </WorkspaceSelectionProvider>,
    );
    expect(screen.queryByRole("navigation", { name: "Round 1 cycle" })).toBeNull();
  });
});
