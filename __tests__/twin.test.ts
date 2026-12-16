import { afterEach, describe, expect, it, vi } from "vitest";
import { parseDelimited } from "@/lib/sheet-columns";
import {
  TWIN_LIMITS,
  TwinFormError,
  INSTRUMENT_LABEL,
  INSTRUMENT_ORDER,
  instrumentName,
  VESSEL_LABEL,
  VESSEL_ORDER,
  vesselFromCell,
  vesselName,
  TwinSheetError,
  buildTwinRequest,
  candidateFromDraft,
  dataKindPhrase,
  identifiabilityPhrase,
  isTwinReport,
  runBioprocessTwin,
  runsFromSheet,
  type CandidateDraft,
} from "@/lib/twin";
import { EXAMPLE_SHEET_CSV } from "@/lib/twin-example";
import instrumentsJson from "./fixtures/twin-instruments.json";
import reportJson from "./fixtures/twin-report.json";

const csv = EXAMPLE_SHEET_CSV;
const table = () => {
  const all = parseDelimited(csv);
  return { header: all[0], rows: all.slice(1).map((r) => [...r]) };
};
const draft = (over: Partial<CandidateDraft> = {}): CandidateDraft => ({
  id: "d1", label: "Next", x0: "0.3", s0: "18", p0: "0", v0: "2", duration: "30", vessel: "", instrument: "", profile: "constant", rate: "0.018", start: "9", growth: "", ...over,
});

describe("runsFromSheet", () => {
  it("reads the example sheet into five runs without changing a value", () => {
    const runs = runsFromSheet(table());
    expect(runs.map((r) => r.label)).toEqual(["past run 1", "past run 2", "past run 3", "past run 4", "past run 5"]);
    expect(runs[0].t_h).toHaveLength(16);
    expect(runs[0].v0_l).toBe(2);
    expect(runs.map((r) => r.vessel)).toEqual(Array(5).fill("bench_bioreactor"));
    expect(runs[0].biomass_g_l[0]).toBe(0.1916);
    expect(runs[0].feed_l_h.slice(0, 7)).toEqual([0, 0, 0, 0, 0, 0.01, 0.01]);
  });

  it("names the row and column of a blank cell and never fills it in", () => {
    const t = table();
    t.rows[3][t.header.indexOf("substrate_g_L")] = "";
    expect(() => runsFromSheet(t)).toThrow(/Row 5, column substrate_g_L: blank or not a number.*does not fill it in/);
  });

  it("rejects text such as <LOD rather than converting it", () => {
    const t = table();
    t.rows[0][t.header.indexOf("product_g_L")] = "<LOD";
    expect(() => runsFromSheet(t)).toThrow(/Row 2, column product_g_L/);
  });

  it("needs every column, the starting volume, and increasing times", () => {
    const t = table();
    expect(() => runsFromSheet({ header: t.header.filter((h) => h !== "feed_L_h"), rows: t.rows })).toThrow(/no column named feed_L_h/);
    const noVolume = table();
    noVolume.rows[0][noVolume.header.indexOf("volume_L")] = "";
    expect(() => runsFromSheet(noVolume)).toThrow(/Row 2, column volume_L/);
    const backwards = table();
    backwards.rows[2][backwards.header.indexOf("time_h")] = "0";
    expect(() => runsFromSheet(backwards)).toThrow(/Row 4, column time_h: times within a run must increase/);
  });

  it("enforces the engine's limits before sending", () => {
    const t = table();
    expect(() => runsFromSheet({ header: t.header, rows: t.rows.slice(0, 2) })).toThrow(new RegExp(`between ${TWIN_LIMITS.minPoints} and ${TWIN_LIMITS.maxPoints}`));
    expect(() => runsFromSheet({ header: t.header, rows: [] })).toThrow(TwinSheetError);
  });
});

describe("vessels", () => {
  it("lists the engine's vessels in the engine's order, with the engine's labels", () => {
    const stages = reportJson.progression.stages.filter((s) => s.kind === "vessel");
    expect(stages.map((s) => s.key)).toEqual([...VESSEL_ORDER]);
    expect(stages.map((s) => s.label)).toEqual(VESSEL_ORDER.map((k) => VESSEL_LABEL[k]));
  });

  it("reads a vessel by key or label and never guesses one", () => {
    expect(vesselFromCell("6-Well Plate")).toBe("well_plate_6");
    expect(vesselFromCell("shake_flask")).toBe("shake_flask");
    expect(vesselFromCell(" Pilot  bioreactor ")).toBe("pilot_bioreactor");
    expect(vesselFromCell("")).toBeNull();
    expect(vesselFromCell("2 L tank")).toBe("unknown");
    expect(vesselName(null)).toBe("Not stated");
    expect(vesselName("bench_bioreactor")).toBe("Bench bioreactor");
  });

  it("leaves the vessel unstated when the sheet has no vessel column or the cell is blank", () => {
    const t = table();
    const at = t.header.indexOf("vessel");
    const without = { header: t.header.filter((_, i) => i !== at), rows: t.rows.map((r) => r.filter((_, i) => i !== at)) };
    expect(runsFromSheet(without).every((r) => r.vessel === null)).toBe(true);
    const blank = table();
    blank.rows.forEach((r) => (r[at] = ""));
    const runs = runsFromSheet(blank);
    expect(runs.every((r) => r.vessel === null)).toBe(true);
    const req = buildTwinRequest({ runs, kind: "measured", sFeedRaw: "400", candidates: [draft()], validate: false });
    expect(req.runs.some((r) => "vessel" in r)).toBe(false);
    expect("vessel" in req.candidates[0]).toBe(false);
  });

  it("names the row of a vessel it does not know, or of a run that changes vessel", () => {
    const t = table();
    const at = t.header.indexOf("vessel");
    t.rows[0][at] = "bathtub";
    expect(() => runsFromSheet(t)).toThrow(/Row 2, column vessel: not a vessel Kalos knows/);
    const u = table();
    u.rows[2][at] = "shake flask";
    expect(() => runsFromSheet(u)).toThrow(/Row 4, column vessel: a run is made in one vessel/);
  });

  it("sends the stated vessel on runs and proposed runs", () => {
    const req = buildTwinRequest({ runs: runsFromSheet(table()), kind: "synthetic_reference", sFeedRaw: "400", candidates: [draft({ vessel: "pilot_bioreactor" })], validate: false });
    expect(req.runs.every((r) => r.vessel === "bench_bioreactor")).toBe(true);
    expect(req.candidates[0].vessel).toBe("pilot_bioreactor");
    expect(req.scale_up_check).toBe(false);
  });
});

describe("instruments", () => {
  it("labels an instrument as the engine does and never names one itself", () => {
    for (const i of instrumentsJson.instruments.stated) expect(INSTRUMENT_LABEL[i.key as keyof typeof INSTRUMENT_LABEL]).toBe(i.label);
    expect(INSTRUMENT_ORDER).toHaveLength(6);
    expect(instrumentName(null)).toBe("Not named");
    expect(instrumentName("kettle")).toBe("Not named");
  });

  it("sends an instrument only when one is named", () => {
    const build = (candidates: CandidateDraft[]) => buildTwinRequest({ runs: runsFromSheet(table()), kind: "synthetic_reference", sFeedRaw: "400", candidates, validate: false });
    expect("instrument" in build([draft()]).candidates[0]).toBe(false);
    expect(build([draft({ instrument: "sartorius_ambr_250_high_throughput" })]).candidates[0].instrument).toBe("sartorius_ambr_250_high_throughput");
  });
});

describe("buildTwinRequest", () => {
  const runs = runsFromSheet(table());

  it("sends the sheet's feed as a sampled profile and the stated kind on every run", () => {
    const req = buildTwinRequest({ runs, kind: "synthetic_reference", sFeedRaw: "400", candidates: [draft()], validate: false });
    expect(req.s_feed_g_l).toBe(400);
    expect(req.runs).toHaveLength(5);
    expect(req.runs.every((r) => r.kind === "synthetic_reference")).toBe(true);
    expect(req.runs[0].feed).toEqual({ profile: "sampled", t_h: runs[0].t_h, rates_l_h: runs[0].feed_l_h });
    expect(req.candidates[0]).toEqual({ label: "Next", x0_g_l: 0.3, s0_g_l: 18, p0_g_l: 0, v0_l: 2, duration_h: 30, feed: { profile: "constant", rate_l_h: 0.018, start_h: 9 } });
  });

  it("has no default for the kind of data or the feed concentration", () => {
    expect(() => buildTwinRequest({ runs, kind: null, sFeedRaw: "400", candidates: [], validate: false })).toThrow(/measured in the lab or simulated/);
    expect(() => buildTwinRequest({ runs, kind: "measured", sFeedRaw: "", candidates: [], validate: false })).toThrow(TwinFormError);
    expect(() => buildTwinRequest({ runs, kind: "measured", sFeedRaw: "0", candidates: [], validate: false })).toThrow(TwinFormError);
  });

  it("an empty field in a proposed run is an error, never zero", () => {
    expect(() => candidateFromDraft(draft({ rate: "" }), 1)).toThrow(/Next: enter the feed rate/);
    expect(() => candidateFromDraft(draft({ v0: "0" }), 1)).toThrow(/starting volume must be above 0/);
    expect(candidateFromDraft(draft({ profile: "none", rate: "" }), 1).feed).toEqual({ profile: "none" });
    expect(candidateFromDraft(draft({ profile: "exponential", rate: "0.006", growth: "0.08" }), 1).feed).toEqual({ profile: "exponential", f0_l_h: 0.006, growth_per_h: 0.08, start_h: 9 });
  });
});

describe("runBioprocessTwin", () => {
  const request = buildTwinRequest({ runs: runsFromSheet(table()), kind: "synthetic_reference", sFeedRaw: "400", candidates: [draft()], validate: false });
  const respond = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } })));
  afterEach(() => vi.unstubAllGlobals());

  it("posts JSON to the twin route and accepts the engine's real report", async () => {
    respond(reportJson);
    const out = await runBioprocessTwin(request);
    expect(out.kind).toBe("report");
    const [url, init] = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(String(url)).toMatch(/\/api\/twin\/bioprocess$/);
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body).runs).toHaveLength(5);
  });

  it("does not chart a 200 that is not a report", async () => {
    respond({ ok: true });
    expect((await runBioprocessTwin(request)).kind).toBe("unavailable");
    expect(isTwinReport(reportJson)).toBe(true);
    expect(isTwinReport({ ...reportJson, twin: null })).toBe(false);
  });

  it("maps the engine's refusals", async () => {
    respond({ error: "run 1: concentrations must be >= 0", code: "invalid_runs" }, 422);
    expect(await runBioprocessTwin(request)).toEqual({ kind: "invalid", message: "run 1: concentrations must be >= 0" });
    respond({ error: "busy", code: "engine_busy" }, 503, { "Retry-After": "60" });
    expect(await runBioprocessTwin(request)).toEqual({ kind: "busy", retryAfterSeconds: 60 });
    respond({ code: "insufficient_scope" }, 403);
    expect(await runBioprocessTwin(request)).toMatchObject({ kind: "auth", signIn: false });
    respond({}, 401);
    expect(await runBioprocessTwin(request)).toMatchObject({ kind: "auth", signIn: true });
    respond({}, 504);
    expect((await runBioprocessTwin(request)).kind).toBe("unavailable");
  });

  it("a network failure is unavailable, not a result", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
    expect((await runBioprocessTwin(request)).kind).toBe("unavailable");
  });
});

describe("plain wording", () => {
  it("never upgrades simulated data to measured", () => {
    expect(dataKindPhrase(["synthetic_reference"])).toMatch(/simulated runs, not lab data/);
    expect(dataKindPhrase(["measured"])).toMatch(/measured in the lab/);
    expect(dataKindPhrase(["measured", "synthetic_reference"])).toMatch(/mix/);
  });
  it("words each identifiability verdict", () => {
    expect(identifiabilityPhrase("identifiable")).toMatch(/pin down every/);
    expect(identifiabilityPhrase("weakly identifiable")).toMatch(/loosely/);
    expect(identifiabilityPhrase(undefined)).toMatch(/did not report/);
  });
});
