import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  API,
  CampaignHasRunsError,
  appendCloneTiter,
  applyHarmonize,
  downloadCmcPackage,
  draftHarmonize,
  exportCmcPackage,
  getCloneTiterHistory,
  getClonesSummary,
  harmonizeIntoCampaign,
  listClones,
  putClone,
  verifyAuditChain,
} from "@/lib/api";

const CMP = "cmp_0123456789abcdef0123456789abcdef";

function fakeJsonResponse(ok: boolean, status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

describe("roadmap proxy client helpers (lib/api.ts)", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("draftHarmonize and applyHarmonize POST multipart FormData with CSRF headers", async () => {
    const file = new File(["run_id,titer\nr1,2.5\n"], "runs.csv", { type: "text/csv" });
    fetchMock.mockResolvedValueOnce(fakeJsonResponse(true, 200, { spec: { version: 1 }, spec_sha256: "abc", tables: [] }));
    const draft = await draftHarmonize([file], "offline");
    expect(draft.spec_sha256).toBe("abc");
    const [draftUrl, draftInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(draftUrl).toBe(`${API}/api/harmonize/draft`);
    expect(draftInit.method).toBe("POST");
    expect(draftInit.headers).toMatchObject({ "x-kalos-csrf": "1" });
    expect((draftInit.body as FormData).get("mode")).toBe("offline");

    fetchMock.mockResolvedValueOnce(fakeJsonResponse(true, 200, { preview_rows: [{ run_id: "r1" }], censored_total: 0 }));
    const applied = await applyHarmonize([file], { version: 1 }, true);
    expect(applied.preview_rows).toEqual([{ run_id: "r1" }]);
    const [applyUrl, applyInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(applyUrl).toBe(`${API}/api/harmonize/apply`);
    expect((applyInit.body as FormData).get("spec_json")).toBe(JSON.stringify({ version: 1 }));
    expect((applyInit.body as FormData).get("include_csv")).toBe("true");
  });

  it("harmonizeIntoCampaign sends options and surfaces 409 campaign_has_runs", async () => {
    const file = new File(["run_id,titer\nr1,2.5\n"], "runs.csv", { type: "text/csv" });
    fetchMock.mockResolvedValueOnce(fakeJsonResponse(true, 200, { target: "titer", harmonize: { censored_total: 0 } }));
    const okRes = await harmonizeIntoCampaign(CMP, [file], { version: 1 }, { target: "titer", anonymize: true, replace: true, asyncJob: true });
    expect(okRes.target).toBe("titer");
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${API}/api/campaigns/${CMP}/harmonize?async_job=true`);
    expect((init.body as FormData).get("anonymize")).toBe("true");
    expect((init.body as FormData).get("replace")).toBe("true");

    fetchMock.mockResolvedValueOnce(fakeJsonResponse(false, 409, { code: "campaign_has_runs", awaiting: 2, measured: 1 }));
    await expect(harmonizeIntoCampaign(CMP, [file], { version: 1 })).rejects.toBeInstanceOf(CampaignHasRunsError);
  });

  it("clone registry and titer-history helpers hit exact engine endpoints", async () => {
    fetchMock.mockResolvedValueOnce(fakeJsonResponse(true, 200, { campaign_id: CMP, clones: [], seen_in_data: [], unregistered_labels: [], max_clones: 200 }));
    await listClones(CMP);
    expect(fetchMock.mock.calls[0][0]).toBe(`${API}/api/campaigns/${CMP}/clones`);

    fetchMock.mockResolvedValueOnce(fakeJsonResponse(true, 200, { campaign_id: CMP, available: true }));
    await getClonesSummary(CMP);
    expect(fetchMock.mock.calls[1][0]).toBe(`${API}/api/campaigns/${CMP}/clones/summary`);

    fetchMock.mockResolvedValueOnce(fakeJsonResponse(true, 200, { campaign_id: CMP, clone: { label: "Clone 1", status: "lead", fields: {} } }));
    await putClone(CMP, "Clone 1", { status: "lead", host: "CHO-K1" });
    expect(fetchMock.mock.calls[2][0]).toBe(`${API}/api/campaigns/${CMP}/clones/Clone%201`);
    expect((fetchMock.mock.calls[2][1] as RequestInit).method).toBe("PUT");

    fetchMock.mockResolvedValueOnce(fakeJsonResponse(true, 200, { campaign_id: CMP, row: { id: 1 } }));
    await appendCloneTiter(CMP, "Clone 1", { basis: "harvest_titer", value: 4.2, unit: "g/L" });
    expect(fetchMock.mock.calls[3][0]).toBe(`${API}/api/campaigns/${CMP}/clones/Clone%201/titer-history`);
    expect((fetchMock.mock.calls[3][1] as RequestInit).method).toBe("POST");

    fetchMock.mockResolvedValueOnce(fakeJsonResponse(true, 200, { campaign_id: CMP, label: "Clone 1", limit: 20, history: { items: [], has_more: false, next_before_id: null }, notes: "" }));
    await getCloneTiterHistory(CMP, "Clone 1", { limit: 20, beforeId: 5 });
    expect(fetchMock.mock.calls[4][0]).toBe(`${API}/api/campaigns/${CMP}/clones/Clone%201/titer-history?limit=20&before_id=5`);
  });

  it("exportCmcPackage handles both JSON manifest responses and binary ZIP responses", async () => {
    const sha = "d".repeat(64);
    fetchMock.mockResolvedValueOnce(fakeJsonResponse(true, 200, { bundle_id: "cmc_123", digest: sha }, { "x-kalos-content-sha256": sha }));
    const jsonOut = await exportCmcPackage(CMP, { threshold: 2.5 });
    expect(jsonOut).toEqual({ kind: "json", data: { bundle_id: "cmc_123", digest: sha }, contentSha256: sha });
    expect(fetchMock.mock.calls[0][0]).toBe(`${API}/api/campaigns/${CMP}/export/cmc-package`);

    const zipBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04]);
    fetchMock.mockResolvedValueOnce(
      new Response(zipBytes, {
        status: 200,
        headers: {
          "content-type": "application/zip",
          "content-disposition": `attachment; filename="${CMP}-cmc.zip"`,
          "x-kalos-content-sha256": sha,
        },
      }),
    );
    const binOut = await exportCmcPackage(CMP);
    expect(binOut.kind).toBe("binary");
    if (binOut.kind === "binary") {
      expect(binOut.filename).toBe(`${CMP}-cmc.zip`);
      expect(binOut.contentType).toBe("application/zip");
      expect(binOut.contentSha256).toBe(sha);
      expect(new Uint8Array(await binOut.blob.arrayBuffer())).toEqual(zipBytes);
    }

    const bundleId = "cmc_0123456789abcdef0123456789abcdef";
    fetchMock.mockResolvedValueOnce(
      new Response(zipBytes, {
        status: 200,
        headers: {
          "content-type": "application/zip",
          "content-disposition": `attachment; filename="${CMP}-${bundleId}.zip"`,
          "x-kalos-content-sha256": sha,
        },
      }),
    );
    const dlOut = await downloadCmcPackage(CMP, bundleId, "zip");
    expect(fetchMock.mock.calls[2][0]).toBe(`${API}/api/campaigns/${CMP}/export/cmc-package/${bundleId}?format=zip`);
    expect(dlOut.kind).toBe("binary");
  });

  it("verifyAuditChain GETs /api/audit/verify with optional campaign_id", async () => {
    fetchMock.mockResolvedValueOnce(fakeJsonResponse(true, 200, { valid: true, checked_rows: 4 }));
    const tenantVerify = await verifyAuditChain();
    expect(tenantVerify.valid).toBe(true);
    expect(fetchMock.mock.calls[0][0]).toBe(`${API}/api/audit/verify`);

    fetchMock.mockResolvedValueOnce(fakeJsonResponse(true, 200, { valid: false, broken_seq_id: 3 }));
    const cmpVerify = await verifyAuditChain(CMP);
    expect(cmpVerify.broken_seq_id).toBe(3);
    expect(fetchMock.mock.calls[1][0]).toBe(`${API}/api/audit/verify?campaign_id=${CMP}`);
  });
});
