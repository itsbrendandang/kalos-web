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
import reportJson from "./fixtures/twin-report.json";

/*
 * The Digital twin page with fetch as the only seam: the example sheet is the
 * app's own (lib/twin-example.ts), and the report is the engine's real answer to it
 * (__tests__/fixtures/twin-report.json, generated through POST /api/twin/bioprocess).
 */
const report = reportJson as unknown as TwinReport;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

let twinCalls: Record<string, unknown>[] = [];
let answer: () => Response = () => json({ ...report, validation: null, validation_requested: false });

beforeEach(() => {
  twinCalls = [];
  answer = () => json({ ...report, validation: null, validation_requested: false });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/api/twin/bioprocess")) {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        twinCalls.push(body);
        return body.validate ? json(report) : answer();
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
    expect(sent.candidates).toHaveLength(3);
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
    expect(within(table).getByText(/No: the model has not seen conditions like these/)).toBeTruthy();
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
