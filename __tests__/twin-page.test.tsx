// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { AnchorHTMLAttributes, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import TwinPage from "@/app/twin/page";
import type { TwinReport } from "@/lib/twin";
import instrumentsJson from "./fixtures/twin-instruments.json";
import reportJson from "./fixtures/twin-report.json";
import scaleUpJson from "./fixtures/twin-scale-up.json";

/*
 * The Digital twin page with fetch as the only seam: the example sheet is the
 * app's own (lib/twin-example.ts), and the report is the engine's real answer to it
 * (__tests__/fixtures/twin-report.json, generated through POST /api/twin/bioprocess).
 */
const report = reportJson as unknown as TwinReport;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

let twinCalls: Record<string, unknown>[] = [];
const fresh = (r: TwinReport) => ({ ...r, validation: null, validation_requested: false, scale_up_check: null, scale_up_check_requested: false });
/** The same fit with runs in two vessels: the engine's real progression and scale-up check for its own synthetic runs. */
const twoVessels = { ...report, runs: scaleUpJson.runs, progression: scaleUpJson.progression } as unknown as TwinReport;
let answer: () => Response = () => json(fresh(report));
let scaleAnswer: () => Response = () => json(report);

beforeEach(() => {
  twinCalls = [];
  answer = () => json(fresh(report));
  scaleAnswer = () => json(report);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/api/twin/bioprocess")) {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        twinCalls.push(body);
        if (body.scale_up_check) return scaleAnswer();
        return body.validate ? json({ ...report, scale_up_check: null, scale_up_check_requested: false }) : answer();
      }
      return json({}, 404);
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function loadExampleAndRun() {
  render(<TwinPage />);
  fireEvent.click(screen.getByRole("button", { name: "Load the simulated example" }));
  await screen.findByText("Read from the sheet: 5 runs");
  fireEvent.click(screen.getByRole("button", { name: "Fit and predict" }));
}

describe("Digital twin page", () => {
  it("says up front that the evidence is simulated only", () => {
    render(<TwinPage />);
    expect(screen.getByRole("heading", { name: "Digital twin" })).toBeTruthy();
    expect(screen.getByText(/from simulated cultures only/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Fit and predict" })).toBeNull();
  });

  it("loads the example as simulated data, badged, and sends it unchanged", async () => {
    await loadExampleAndRun();
    await waitFor(() => expect(twinCalls).toHaveLength(1));
    const sent = twinCalls[0] as { runs: { kind: string; t_h: number[] }[]; candidates: unknown[]; validate: boolean; s_feed_g_l: number };
    expect(sent.runs).toHaveLength(5);
    expect(sent.runs.every((r) => r.kind === "synthetic_reference")).toBe(true);
    expect(sent.candidates).toHaveLength(4);
    expect((sent.runs as unknown as { vessel?: string }[]).every((r) => r.vessel === "bench_bioreactor")).toBe(true);
    expect((sent.candidates as { vessel?: string }[]).map((c) => c.vessel)).toEqual(["bench_bioreactor", "bench_bioreactor", "bench_bioreactor", "pilot_bioreactor"]);
    expect(sent.validate).toBe(false);
    expect(sent.s_feed_g_l).toBe(400);
    expect((await screen.findAllByText("Example data")).length).toBeGreaterThan(0);
  });

  it("shows the prediction as a prediction, flags the run outside the fitted range, and never says calibrated", async () => {
    await loadExampleAndRun();
    const top = report.predictions[0];
    const headline = await screen.findByText(new RegExp(`Highest predicted final product: ${top.label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
    expect(headline.textContent).toMatch(/outside the range of the fitted runs/);
    expect(screen.getByText(/Fitted to simulated runs, not lab data/)).toBeTruthy();
    const table = screen.getByRole("columnheader", { name: "Proposed run" }).closest("table")!;
    expect(within(table).getAllByRole("row")).toHaveLength(1 + report.predictions.length);
    expect(within(table).getAllByText(/No: the model has not seen conditions like these/)).toHaveLength(report.predictions.filter((p) => p.extrapolation.length > 0).length);
    expect(within(table).getByText(top.extrapolation[0])).toBeTruthy();
    expect(within(table).getAllByText("Yes")).toHaveLength(report.predictions.filter((p) => p.extrapolation.length === 0).length);
    expect(document.body.textContent).toMatch(/90% model band/);
    expect(document.body.textContent?.replace(/not a calibrated interval/g, "")).not.toMatch(/calibrated/i);
    expect(screen.getByText(/Not run yet/)).toBeTruthy();
  });

  it("runs the held-out check as a second request and reports the engine's measured rate", async () => {
    await loadExampleAndRun();
    fireEvent.click(await screen.findByRole("button", { name: "Run the check" }));
    await waitFor(() => expect(twinCalls).toHaveLength(2));
    expect(twinCalls[1].validate).toBe(true);
    const v = report.validation!;
    const sentence = await screen.findByText(new RegExp(`^${Math.round(v.band_hit_rate! * 100)}% of the held-out values`));
    expect(sentence.textContent).toContain(`${v.n_points} time points`);
    const checkTable = screen.getByRole("columnheader", { name: "Held-out run" }).closest("table")!;
    expect(within(checkTable).getAllByRole("row")).toHaveLength(1 + v.per_run.length);
  });

  it("lists every stage from plate to clinic with the engine's counts, and says the clinical stage is not modelled", async () => {
    await loadExampleAndRun();
    const table = (await screen.findByRole("columnheader", { name: "Stage" })).closest("table")!;
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.map((r) => within(r).getAllByRole("cell")[1].textContent)).toEqual([
      "6-well plate",
      "Microbioreactor",
      "Shake flask",
      "Bench bioreactor",
      "Pilot bioreactor",
      "Production bioreactor",
      "Phase 1 clinical trial",
    ]);
    const cells = (i: number) => within(rows[i]).getAllByRole("cell").map((c) => (c.textContent ?? "").replace(/[\u00a0\u202f]/g, " "));
    expect(cells(3).slice(2, 4)).toEqual(["5", "2 L"]);
    expect(cells(3)[5]).toBe("Fitted");
    expect(cells(4)[2]).toBe("0");
    expect(cells(4)[4]).toBe("D: B at 200 L, 2.8 L/h from 9 h");
    expect(cells(4)[5]).toBe("No fitted run here");
    expect(cells(0)[5]).toBe("No runs");
    expect(cells(6)[2]).toBe("n/a");
    expect(cells(6)[5]).toMatch(/^Not modelled.*says nothing about a clinical outcome/);
    // One vessel only: the engine's reason and fix, and no button to run a check that cannot be scored.
    expect(screen.getByText(/every run is in one vessel type \(bench bioreactor\)/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Run the check across vessels" })).toBeNull();
    // The proposed run in a vessel with no fitted run is flagged by the engine in the ranking table.
    expect(screen.getByText("vessel pilot bioreactor is not among the fitted runs' vessels (bench bioreactor)")).toBeTruthy();
  });

  it("runs the check across vessels as its own request and keeps a check already run", async () => {
    answer = () => json(fresh(twoVessels));
    scaleAnswer = () => json({ ...fresh(twoVessels), scale_up_check: scaleUpJson.scale_up_check, scale_up_check_requested: true });
    await loadExampleAndRun();
    fireEvent.click(await screen.findByRole("button", { name: "Run the check across vessels" }));
    await waitFor(() => expect(twinCalls).toHaveLength(2));
    expect(twinCalls[1].scale_up_check).toBe(true);
    expect(twinCalls[1].validate).toBe(false);
    const c = scaleUpJson.scale_up_check;
    const sentence = await screen.findByText(new RegExp(`^${Math.round(c.band_hit_rate * 100)}% of the held-out values`));
    expect(sentence.textContent).toContain(`${c.n_points} time points, over ${c.n_runs_held_out} bench bioreactor runs`);
    expect(sentence.textContent).toContain(`The fit used ${c.n_runs_fitted} runs from: shake flask.`);
    const held = screen.getByRole("columnheader", { name: "Held-out bench bioreactor run" }).closest("table")!;
    expect(within(held).getAllByRole("row")).toHaveLength(1 + c.per_run.length);
    expect(document.body.textContent?.replace(/not a calibrated interval/g, "")).not.toMatch(/calibrated/i);
  });

  it("shows what the catalogue says about the named instrument, and that Kalos sends nothing to it", async () => {
    const named = instrumentsJson.instruments.stated.find((i) => i.key === "sartorius_ambr_250_high_throughput")!;
    const top = report.predictions.find((p) => p.status === "predicted")!;
    answer = () =>
      json({
        ...fresh(report),
        instruments: instrumentsJson.instruments,
        predictions: report.predictions.map((p) => (p.label === top.label ? { ...p, instrument: named.key } : p)),
      });
    await loadExampleAndRun();
    const block = (await screen.findByRole("heading", { name: "Getting it onto the instrument" })).parentElement!;
    expect(within(block).getByText(named.software_access_label)).toBeTruthy();
    expect(within(block).getByText(named.handoff_note)).toBeTruthy();
    expect(within(block).getByText(/has no driver for any instrument and sends nothing to one/)).toBeTruthy();
    expect(within(block).getByRole("link", { name: "its source for this entry" }).getAttribute("href")).toBe(named.source_url);
    // Named on one run only: the table says so for it and "Not named" for the rest.
    expect(screen.getAllByText(named.label).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Not named").length).toBe(report.predictions.length - 1);
  });

  it("shows no instrument block when none is named", async () => {
    await loadExampleAndRun();
    await screen.findByRole("heading", { name: "Fit" });
    expect(screen.queryByRole("heading", { name: "Getting it onto the instrument" })).toBeNull();
  });

  it("shows the engine's refusal with its reason and fix, and no numbers", async () => {
    answer = () =>
      json({
        ...report,
        validation: null,
        twin: { fitted: true, can_predict: false, n_runs: 5, data_kinds: ["synthetic_reference"], wet_lab_verified: false, reason: "too few observations for five parameters", fix: "add time points or runs" },
        predictions: report.predictions.map((p) => ({ ...p, status: "not_judged", reason: "too few observations for five parameters", fix: "add time points or runs", t: null, median: null, lower: null, upper: null, final: {}, final_volume_l: null })),
      });
    await loadExampleAndRun();
    expect(await screen.findByText("Kalos did not predict the proposed runs")).toBeTruthy();
    expect(screen.getAllByText(/too few observations for five parameters/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/add time points or runs/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Highest predicted final product/)).toBeNull();
    expect(document.querySelector("svg[role='img']")).toBeNull();
  });

  it("reports unusable data from the engine without charting anything", async () => {
    answer = () => json({ error: "run 2: times must be finite and strictly increasing", code: "invalid_runs" }, 422);
    await loadExampleAndRun();
    expect(await screen.findByText("The engine could not use these runs")).toBeTruthy();
    expect(screen.getByText("run 2: times must be finite and strictly increasing")).toBeTruthy();
  });
});
