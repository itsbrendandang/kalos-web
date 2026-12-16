/*
 * The bioprocess digital twin (kalos-engine POST /api/twin/bioprocess,
 * kalos/api/routers/twin.py, stateless): past fed-batch runs in, a fitted
 * fed-batch model and its prediction of proposed runs out.
 *
 * This file holds everything that is not React: the sheet reader (a blank or
 * non-numeric cell is reported with its row and column, never filled in), the
 * request builder, the call, and the mapping of every documented response.
 * No number shown on the page is computed here except unit-free bookkeeping
 * (row counts); predictions, bands, rates and reasons are the engine's.
 */
import { API, mutationHeaders } from "@/lib/api";
import { engineMessage } from "@/lib/engine-error";
import type { _Run as EngineTwinRun } from "@/lib/generated/engine-contracts";
import type { SheetTable } from "@/lib/sheet-columns";

/** Mirrors kalos/twins/service.py. The engine enforces them; the page checks first so the message is local. */
export const TWIN_LIMITS = { maxRuns: 8, minPoints: 3, maxPoints: 60, maxCandidates: 6 } as const;

/** The sheet's columns, exactly as they must be named. `volume_L` is read on each run's first row only. */
export const TWIN_COLUMNS = {
  run: "run",
  time: "time_h",
  biomass: "biomass_g_L",
  substrate: "substrate_g_L",
  product: "product_g_L",
  feed: "feed_L_h",
  volume: "volume_L",
} as const;

/** An optional column: the vessel each run was made in. Read on each run's first row; blank means not stated. */
export const TWIN_VESSEL_COLUMN = "vessel";

/** The engine's vessel keys (kalos/twins/vessels.py), from its published request schema. */
export type VesselKey = NonNullable<EngineTwinRun["vessel"]>;

/** The engine's own labels. A key the engine adds or drops fails the type check here. */
export const VESSEL_LABEL: Record<VesselKey, string> = {
  well_plate_6: "6-well plate",
  microbioreactor: "microbioreactor",
  shake_flask: "shake flask",
  bench_bioreactor: "bench bioreactor",
  pilot_bioreactor: "pilot bioreactor",
  production_bioreactor: "production bioreactor",
};
/** Earliest stage first, as the engine orders them (checked against its real response in the tests). */
/** The engine's instrument keys (kalos/twins/instruments.py), from its published request schema. */
export type InstrumentKey = NonNullable<EngineTwinRun["instrument"]>;

/**
 * Maker and model, as the engine labels them, for the menu shown before any response. Reference metadata the
 * engine copied from a public catalogue; a key the engine adds or drops fails the type check here.
 */
export const INSTRUMENT_LABEL: Record<InstrumentKey, string> = {
  beckman_coulter_biolector_xt: "Beckman Coulter (m2p-labs) BioLector XT",
  sartorius_ambr_15_cell_culture: "Sartorius ambr 15 cell culture",
  getinge_micro_matrix: "Getinge (Applikon) micro-Matrix",
  pioreactor_pioreactor_20ml: "Pioreactor 20ml",
  sartorius_ambr_250_high_throughput: "Sartorius ambr 250 high throughput",
  eppendorf_dasbox_mini_bioreactor_system: "Eppendorf DASbox Mini Bioreactor System",
};
export const INSTRUMENT_ORDER = Object.keys(INSTRUMENT_LABEL) as InstrumentKey[];

/** An instrument for a table cell or a menu. Null is "Not named": Kalos never picks an instrument for you. */
export const instrumentName = (key: string | null | undefined): string => (key && key in INSTRUMENT_LABEL ? INSTRUMENT_LABEL[key as InstrumentKey] : "Not named");

export const VESSEL_ORDER: readonly VesselKey[] = ["well_plate_6", "microbioreactor", "shake_flask", "bench_bioreactor", "pilot_bioreactor", "production_bioreactor"];

const cap = (text: string) => (text ? text[0].toUpperCase() + text.slice(1) : text);
/** A vessel for a table cell or a menu. Null is "Not stated": Kalos never infers a vessel from the volume. */
export const vesselName = (key: string | null | undefined): string => (key && key in VESSEL_LABEL ? cap(VESSEL_LABEL[key as VesselKey]) : "Not stated");
/** An engine stage label ("shake flask") as a row heading. */
export const stageName = cap;

const squash = (text: string) => text.trim().toLowerCase().replace(/[\s_-]+/g, " ");
/** A sheet cell as a vessel: the engine's key or its label, ignoring case, spaces, hyphens and underscores. */
export function vesselFromCell(raw: string | undefined): VesselKey | null | "unknown" {
  const t = squash(raw ?? "");
  if (t === "") return null;
  return VESSEL_ORDER.find((k) => squash(k) === t || squash(VESSEL_LABEL[k]) === t) ?? "unknown";
}

export type RunKind = "measured" | "synthetic_reference";

export type TwinFeed =
  | { profile: "none" }
  | { profile: "constant"; rate_l_h: number; start_h: number }
  | { profile: "exponential"; f0_l_h: number; growth_per_h: number; start_h: number; max_rate_l_h?: number }
  | { profile: "sampled"; t_h: number[]; rates_l_h: number[] };

/** One past run as read from the sheet (no `kind`: the person states it for the whole sheet). */
export type SheetRun = {
  label: string;
  /** As stated in the sheet's vessel column; null when the column is absent or the cell is blank. */
  vessel: VesselKey | null;
  v0_l: number;
  t_h: number[];
  biomass_g_l: number[];
  substrate_g_l: number[];
  product_g_l: number[];
  feed_l_h: number[];
};

export type TwinCandidate = {
  label: string;
  x0_g_l: number;
  s0_g_l: number;
  p0_g_l: number;
  v0_l: number;
  duration_h: number;
  feed: TwinFeed;
  /** Left out when not stated. */
  vessel?: VesselKey;
  /** Left out when not named. */
  instrument?: InstrumentKey;
};

export type TwinRequest = {
  s_feed_g_l: number;
  runs: (Omit<SheetRun, "feed_l_h" | "vessel"> & { kind: RunKind; feed: TwinFeed; vessel?: VesselKey })[];
  candidates: TwinCandidate[];
  validate: boolean;
  /** Predict the runs in the latest vessel from the runs in earlier vessels (one more fit). */
  scale_up_check: boolean;
};

export class TwinSheetError extends Error {}
export class TwinFormError extends Error {}

const cellNumber = (raw: string | undefined): number | null => {
  const t = (raw ?? "").trim();
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

/**
 * The sheet as runs. Rows are grouped by the `run` column in the order they
 * appear. Every problem names the sheet row (1 = the header) and the column;
 * nothing is imputed, reordered or dropped.
 */
export function runsFromSheet(table: Pick<SheetTable, "header" | "rows">): SheetRun[] {
  const C = TWIN_COLUMNS;
  const missing = Object.values(C).filter((name) => !table.header.includes(name));
  if (missing.length > 0) {
    throw new TwinSheetError(`The sheet has no column named ${missing.join(", ")}. Column names must match exactly.`);
  }
  const at = (name: string) => table.header.indexOf(name);
  const idx = { run: at(C.run), time: at(C.time), biomass: at(C.biomass), substrate: at(C.substrate), product: at(C.product), feed: at(C.feed), volume: at(C.volume) };
  const vesselAt = at(TWIN_VESSEL_COLUMN);
  const vesselOf = (row: string[], sheetRow: number): VesselKey | null => {
    if (vesselAt < 0) return null;
    const v = vesselFromCell(row[vesselAt]);
    if (v === "unknown") {
      throw new TwinSheetError(
        `Row ${sheetRow}, column ${TWIN_VESSEL_COLUMN}: not a vessel Kalos knows. Use one of: ${VESSEL_ORDER.map((k) => VESSEL_LABEL[k]).join(", ")}; or leave the cell blank.`,
      );
    }
    return v;
  };
  const runs = new Map<string, SheetRun>();
  table.rows.forEach((row, i) => {
    if (row.every((c) => (c ?? "").trim() === "")) return; // a fully blank line is not a data row
    const sheetRow = i + 2;
    const label = (row[idx.run] ?? "").trim();
    if (label === "") throw new TwinSheetError(`Row ${sheetRow}: the ${C.run} cell is blank. Every row needs its run's name.`);
    const need = (col: keyof typeof idx, name: string): number => {
      const n = cellNumber(row[idx[col]]);
      if (n == null) {
        throw new TwinSheetError(`Row ${sheetRow}, column ${name}: blank or not a number. Supply the value or remove the row; Kalos does not fill it in.`);
      }
      return n;
    };
    let run = runs.get(label);
    if (!run) {
      const v0 = cellNumber(row[idx.volume]);
      if (v0 == null || v0 <= 0) {
        throw new TwinSheetError(`Row ${sheetRow}, column ${C.volume}: the first row of each run needs the starting volume in litres.`);
      }
      run = { label, vessel: vesselOf(row, sheetRow), v0_l: v0, t_h: [], biomass_g_l: [], substrate_g_l: [], product_g_l: [], feed_l_h: [] };
      runs.set(label, run);
    } else {
      const later = vesselOf(row, sheetRow);
      if (later != null && later !== run.vessel) {
        throw new TwinSheetError(`Row ${sheetRow}, column ${TWIN_VESSEL_COLUMN}: a run is made in one vessel, and this row differs from the run's first row.`);
      }
    }
    const t = need("time", C.time);
    if (run.t_h.length > 0 && t <= run.t_h[run.t_h.length - 1]) {
      throw new TwinSheetError(`Row ${sheetRow}, column ${C.time}: times within a run must increase from row to row.`);
    }
    const values = { biomass: need("biomass", C.biomass), substrate: need("substrate", C.substrate), product: need("product", C.product), feed: need("feed", C.feed) };
    for (const [key, name] of [["biomass", C.biomass], ["substrate", C.substrate], ["product", C.product], ["feed", C.feed]] as const) {
      if (values[key] < 0) throw new TwinSheetError(`Row ${sheetRow}, column ${name}: negative values are not accepted.`);
    }
    run.t_h.push(t);
    run.biomass_g_l.push(values.biomass);
    run.substrate_g_l.push(values.substrate);
    run.product_g_l.push(values.product);
    run.feed_l_h.push(values.feed);
  });
  const out = [...runs.values()];
  if (out.length === 0) throw new TwinSheetError("The sheet has a header but no data rows.");
  if (out.length > TWIN_LIMITS.maxRuns) {
    throw new TwinSheetError(`The sheet has ${out.length} runs. The twin takes at most ${TWIN_LIMITS.maxRuns} in one fit.`);
  }
  for (const r of out) {
    if (r.t_h.length < TWIN_LIMITS.minPoints || r.t_h.length > TWIN_LIMITS.maxPoints) {
      throw new TwinSheetError(
        `Run ${r.label} has ${r.t_h.length} time points. Each run needs between ${TWIN_LIMITS.minPoints} and ${TWIN_LIMITS.maxPoints}.`,
      );
    }
  }
  return out;
}

/** A proposed run as typed in the form: every number is a string until it is checked. */
export type CandidateDraft = {
  id: string;
  label: string;
  x0: string;
  s0: string;
  p0: string;
  v0: string;
  duration: string;
  /** "" is not stated. */
  vessel: VesselKey | "";
  /** "" is not named. Reference information only: it changes no prediction. */
  instrument: InstrumentKey | "";
  profile: "none" | "constant" | "exponential";
  rate: string;
  start: string;
  growth: string;
};

const draftNumber = (raw: string, what: string, label: string, opts: { min?: number; above?: number } = {}): number => {
  const n = cellNumber(raw);
  if (n == null) throw new TwinFormError(`${label}: enter ${what}.`);
  if (opts.min != null && n < opts.min) throw new TwinFormError(`${label}: ${what} cannot be below ${opts.min}.`);
  if (opts.above != null && n <= opts.above) throw new TwinFormError(`${label}: ${what} must be above ${opts.above}.`);
  return n;
};

export function candidateFromDraft(d: CandidateDraft, position: number): TwinCandidate {
  const label = d.label.trim() || `Proposed run ${position}`;
  let feed: TwinFeed = { profile: "none" };
  if (d.profile === "constant") {
    feed = { profile: "constant", rate_l_h: draftNumber(d.rate, "the feed rate", label, { min: 0 }), start_h: draftNumber(d.start, "the hour feeding starts", label, { min: 0 }) };
  } else if (d.profile === "exponential") {
    feed = {
      profile: "exponential",
      f0_l_h: draftNumber(d.rate, "the starting feed rate", label, { min: 0 }),
      growth_per_h: draftNumber(d.growth, "the feed growth rate", label),
      start_h: draftNumber(d.start, "the hour feeding starts", label, { min: 0 }),
    };
  }
  return {
    label: label.slice(0, 80),
    x0_g_l: draftNumber(d.x0, "the starting biomass", label, { min: 0 }),
    s0_g_l: draftNumber(d.s0, "the starting substrate", label, { min: 0 }),
    p0_g_l: draftNumber(d.p0, "the starting product", label, { min: 0 }),
    v0_l: draftNumber(d.v0, "the starting volume", label, { above: 0 }),
    duration_h: draftNumber(d.duration, "the run length", label, { above: 0 }),
    feed,
    ...(d.vessel ? { vessel: d.vessel } : {}),
    ...(d.instrument ? { instrument: d.instrument } : {}),
  };
}

export function buildTwinRequest(input: {
  runs: SheetRun[];
  kind: RunKind | null;
  sFeedRaw: string;
  candidates: CandidateDraft[];
  validate: boolean;
}): TwinRequest {
  if (input.runs.length === 0) throw new TwinFormError("Choose a sheet of past runs first.");
  if (input.kind == null) throw new TwinFormError("Say whether these runs were measured in the lab or simulated.");
  const sFeed = cellNumber(input.sFeedRaw);
  if (sFeed == null || sFeed <= 0) throw new TwinFormError("Enter the substrate concentration of the feed, in g/L.");
  if (input.candidates.length > TWIN_LIMITS.maxCandidates) {
    throw new TwinFormError(`At most ${TWIN_LIMITS.maxCandidates} proposed runs in one request.`);
  }
  const kind = input.kind;
  return {
    s_feed_g_l: sFeed,
    runs: input.runs.map((r) => ({
      label: r.label.slice(0, 80),
      kind,
      v0_l: r.v0_l,
      t_h: r.t_h,
      biomass_g_l: r.biomass_g_l,
      substrate_g_l: r.substrate_g_l,
      product_g_l: r.product_g_l,
      feed: { profile: "sampled", t_h: r.t_h, rates_l_h: r.feed_l_h },
      ...(r.vessel ? { vessel: r.vessel } : {}),
    })),
    candidates: input.candidates.map((c, i) => candidateFromDraft(c, i + 1)),
    validate: input.validate,
    scale_up_check: false,
  };
}

/* ------------------------------------------------------------------ response */

export type Channel = "X" | "S" | "P";
export const CHANNELS: readonly Channel[] = ["P", "X", "S"];
export const CHANNEL_LABEL: Record<Channel, string> = { X: "Biomass", S: "Substrate", P: "Product" };

export type TwinFinal = { central: number | null; lower: number | null; upper: number | null };

export type TwinPrediction = {
  status: "predicted" | "not_judged";
  label: string;
  reason: string;
  fix: string;
  kind: string;
  wet_lab_verified: boolean;
  level: number;
  observation_names: Channel[];
  t: number[] | null;
  median: (number | null)[][] | null;
  lower: (number | null)[][] | null;
  upper: (number | null)[][] | null;
  final: Partial<Record<Channel, TwinFinal>>;
  final_volume_l: number | null;
  /** Volume of the central trajectory at each time point (starting volume plus the feed). */
  volume_l?: (number | null)[] | null;
  /** The vessel stated for this proposed run; absent from an engine without vessels. */
  vessel?: VesselKey | null;
  /** The instrument named for this proposed run; absent from an engine without instruments. */
  instrument?: InstrumentKey | null;
  extrapolation: string[];
  method: string;
  caveat: string;
};

export type TwinParameter = { estimate: number | null; ci_lower: number | null; ci_upper: number | null; at_bound: boolean };

export type TwinStatus = {
  fitted: boolean;
  can_predict: boolean;
  n_runs?: number;
  data_kinds?: string[];
  wet_lab_verified?: boolean;
  reason?: string;
  fix?: string;
  fit_nrmse?: number | null;
  identifiability?: string;
  identifiability_reason?: string;
  parameters?: Record<string, TwinParameter>;
  parameter_ci_level?: number;
  parameter_ci_caveat?: string;
};

export type TwinValidationRun = {
  run: string;
  status: "predicted" | "not_judged";
  reason?: string;
  band_hit_rate?: number | null;
  final_product_predicted?: number | null;
  final_product_observed?: number | null;
  final_product_in_band?: boolean;
  extrapolation?: string[];
};

export type TwinValidation = {
  status: "measured" | "not_judged";
  reason: string;
  fix: string;
  n_runs: number;
  n_points: number;
  level: number;
  band_hit_rate: number | null;
  per_run: TwinValidationRun[];
  data_kinds: string[];
  note: string;
};

/** One stage of the plate-to-clinic progression. Counts and volumes are the engine's, from the runs sent. */
export type TwinStage = {
  key: string;
  label: string;
  kind: "vessel" | "clinical";
  modelled: boolean;
  n_runs: number;
  runs: string[];
  v0_l_min: number | null;
  v0_l_max: number | null;
  proposed: string[];
  note: string;
};

export type TwinProgression = {
  stages: TwinStage[];
  n_runs_unstated: number;
  proposed_unstated: string[];
  fitted_vessels: string[];
  scale_up_check: { possible: boolean; reason: string; fix: string; held_out_vessel: string | null };
  note: string;
  definition_note: string;
};

/** The runs in the latest vessel, predicted from a fit to the runs in earlier vessels. */
export type ScaleUpCheck = {
  status: "measured" | "not_judged";
  reason: string;
  fix: string;
  held_out_vessel: string | null;
  fitted_vessels: string[];
  n_runs_fitted: number;
  n_runs_held_out: number;
  n_points: number;
  level: number;
  band_hit_rate: number | null;
  per_run: TwinValidationRun[];
  data_kinds: string[];
  note: string;
};

/** One instrument named in the request: the engine's copy of a public catalogue entry. Kalos has not checked it. */
export type TwinInstrument = {
  key: InstrumentKey;
  label: string;
  device_type: string;
  vessel: VesselKey;
  vessel_label: string;
  software_access: string;
  software_access_label: string;
  hardware_evidence: string;
  hardware_evidence_label: string;
  /** True when the catalogue lists a route another program could call. Kalos uses none of them. */
  route_listed: boolean;
  handoff_note: string;
  source_url: string;
  runs: string[];
  proposed: string[];
  vessel_notes: string[];
};

export type TwinInstruments = {
  stated: TwinInstrument[];
  n_runs_unstated: number;
  proposed_unstated: string[];
  catalogue: { name: string; url: string; repository: string; commit: string; generated: string; license: string };
  note: string;
};

export type TwinReport = {
  twin: TwinStatus;
  model: { name: string; note: string; s_feed_g_l: number; level: number; seed: number; n_samples: number; observation_names: Channel[] };
  runs: { label: string; kind: string; n_points: number; duration_h: number; v0_l: number; peak_feed_l_h: number; vessel?: VesselKey | null }[];
  /** Absent from an engine that predates vessels; the page then shows no progression. */
  progression?: TwinProgression;
  /** Absent from an engine that predates instruments; the page then shows no instrument block. */
  instruments?: TwinInstruments;
  data_kinds: string[];
  fitted: { label: string; t: number[] | null; fit: (number | null)[][] | null }[];
  predictions: TwinPrediction[];
  ranked_by: Channel;
  validation: TwinValidation | null;
  validation_requested: boolean;
  scale_up_check?: ScaleUpCheck | null;
  scale_up_check_requested?: boolean;
};

export type TwinResult =
  | { kind: "report"; report: TwinReport }
  | { kind: "invalid"; message: string }
  | { kind: "busy"; retryAfterSeconds: number | null }
  | { kind: "auth"; message: string; signIn: boolean }
  | { kind: "upload"; message: string }
  | { kind: "unavailable"; message: string };

/** A 200 body is a report only when it has the engine's shape; anything else is an engine error, never charted. */
export function isTwinReport(v: unknown): v is TwinReport {
  if (typeof v !== "object" || v === null) return false;
  const o = v as Record<string, unknown>;
  const twin = o.twin as Record<string, unknown> | null | undefined;
  const model = o.model as Record<string, unknown> | null | undefined;
  return (
    typeof twin === "object" && twin !== null && typeof twin.can_predict === "boolean" &&
    typeof model === "object" && model !== null && typeof model.level === "number" &&
    Array.isArray(o.runs) && Array.isArray(o.predictions) && Array.isArray(o.fitted) && Array.isArray(o.data_kinds)
  );
}

const FORBIDDEN_COPY: Record<string, string> = {
  insufficient_scope: "Your account can read campaigns but not run analyses, which the twin needs. Ask an organization admin for write access.",
  mfa_required: "Your organization requires two-step sign-in before running analyses. Set it up in Settings, then try again.",
  step_up_required: "Confirm your sign-in again, then run the twin.",
  organization_not_provisioned: "Your organization is not set up on the analysis service yet. Ask your administrator.",
};

const str = (v: unknown): string | undefined => (typeof v === "string" && v.length > 0 ? v : undefined);

export const TWIN_PATH = "/api/twin/bioprocess";

export async function runBioprocessTwin(request: TwinRequest): Promise<TwinResult> {
  let r: Response;
  try {
    r = await fetch(`${API}${TWIN_PATH}`, {
      method: "POST",
      body: JSON.stringify(request),
      headers: mutationHeaders({ Accept: "application/json", "Content-Type": "application/json" }),
    });
  } catch {
    return { kind: "unavailable", message: engineMessage({ code: "engine_unreachable" }).message };
  }
  let body: Record<string, unknown> | null = null;
  try {
    const v: unknown = await r.json();
    body = typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    body = null;
  }
  if (r.status === 200) {
    return isTwinReport(body)
      ? { kind: "report", report: body }
      : { kind: "unavailable", message: "The analysis service answered in a form this page cannot read. Nothing was charted. Try again in a moment." };
  }
  const code = str(body?.code);
  const error = str(body?.error);
  if (r.status === 422) {
    return { kind: "invalid", message: error ?? "The analysis service could not use these runs." };
  }
  if (r.status === 503 && code !== "engine_credentials_unavailable") {
    const parsed = Number(r.headers.get("retry-after") ?? Number.NaN);
    return { kind: "busy", retryAfterSeconds: Number.isFinite(parsed) ? parsed : null };
  }
  if (r.status === 401) return { kind: "auth", message: engineMessage({ code: "unauthenticated" }).message, signIn: true };
  if (r.status === 403) {
    return {
      kind: "auth",
      message: (code && FORBIDDEN_COPY[code]) ?? "The analysis service did not accept this request for your account. Sign in again, or ask your organization admin.",
      signIn: false,
    };
  }
  if (r.status === 400 || r.status === 413) {
    return { kind: "upload", message: engineMessage({ code: code ?? (r.status === 413 ? "payload_too_large" : null), error }).message };
  }
  const fallback = r.status === 429 ? "rate_limited" : r.status === 504 ? "engine_timeout" : r.status === 502 ? "engine_unreachable" : "engine_error";
  return { kind: "unavailable", message: engineMessage({ code: code ?? fallback }).message };
}

/* ------------------------------------------------------------- plain wording */

/** The engine's identifiability verdict in plain words (the engine's own sentence stays one click down). */
export function identifiabilityPhrase(verdict: string | undefined): string {
  if (verdict === "identifiable") return "These runs pin down every model parameter.";
  if (verdict === "weakly identifiable") return "These runs pin down some model parameters only loosely, so treat the bands as rough.";
  if (verdict === "not identifiable") return "These runs cannot separate the model's parameters.";
  return "The engine did not report how well the parameters are pinned down.";
}

/** What kind of data the fit used, in one sentence. Only the engine's `data_kinds` decides. */
export function dataKindPhrase(kinds: readonly string[]): string {
  if (kinds.length === 1 && kinds[0] === "measured") return "Fitted to runs stated as measured in the lab.";
  if (kinds.length === 1 && kinds[0] === "synthetic_reference") return "Fitted to simulated runs, not lab data.";
  return "Fitted to a mix of measured and simulated runs.";
}
