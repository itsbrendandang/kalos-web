"use client";

import { useState } from "react";
import { Download, Lock, Loader2 } from "lucide-react";
import { StatusPill } from "@/components/workspace/epistemic-ui";
import { saveText } from "@/components/report/save-file";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { downloadCmcPackage, exportCmcPackage } from "@/lib/api";
import { EngineError, engineMessage } from "@/lib/engine-error";

export function CmcDossierPanel({
  campaignId,
  rangesRequest,
}: {
  campaignId: string;
  rangesRequest?: { threshold: number; probability: number } | null;
}) {
  const [calibrate, setCalibrate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [bundleId, setBundleId] = useState<string | null>(null);
  const [digest, setDigest] = useState<string | null>(null);
  const [manifestFiles, setManifestFiles] = useState<string[]>([]);
  const [auditValid, setAuditValid] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function freezePackage() {
    setBusy(true);
    setError(null);
    try {
      const body: Record<string, unknown> = { calibrate_uncertainty: calibrate };
      if (rangesRequest) {
        body.threshold = rangesRequest.threshold;
        body.probability = rangesRequest.probability;
      }
      const res = await exportCmcPackage(campaignId, body);
      if (res.kind === "json") {
        const d = res.data;
        const bid = typeof d.bundle_id === "string" ? d.bundle_id : typeof d.id === "string" ? d.id : null;
        setBundleId(bid);
        const bodySha =
          typeof d.sha256 === "string"
            ? d.sha256
            : typeof d.dossier_sha256 === "string"
              ? d.dossier_sha256
              : res.contentSha256;
        setDigest(bodySha);
        const manifest = d.manifest as { file_digests?: Record<string, unknown> } | undefined;
        const files =
          manifest?.file_digests && typeof manifest.file_digests === "object"
            ? Object.keys(manifest.file_digests)
            : Array.isArray(d.files)
              ? d.files.map(String)
              : Array.isArray(d.sections)
                ? d.sections.map(String)
                : [];
        setManifestFiles(files);
        const audit = d.audit_verification as { valid?: unknown } | undefined;
        setAuditValid(typeof audit?.valid === "boolean" ? audit.valid : null);
      } else {
        setDigest(res.contentSha256);
        setAuditValid(null);
        setBundleId(res.filename ?? "cmc-bundle");
      }
    } catch (e) {
      const code = e instanceof EngineError ? e.code : "engine_error";
      setError(engineMessage({ code, error: e instanceof EngineError ? e.detail : null }).message);
    } finally {
      setBusy(false);
    }
  }

  async function downloadBundle(format: "zip" | "json") {
    if (!bundleId) return;
    setDownloading(true);
    setError(null);
    try {
      const res = await downloadCmcPackage(campaignId, bundleId, format);
      if (res.kind === "json") {
        saveText(`${bundleId}.json`, `${JSON.stringify(res.data, null, 2)}\n`, "application/json");
      } else {
        const url = URL.createObjectURL(res.blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = res.filename ?? `${bundleId}.${format}`;
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch (e) {
      const code = e instanceof EngineError ? e.code : "engine_error";
      setError(engineMessage({ code, error: e instanceof EngineError ? e.detail : null }).message);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Lock className="size-4 text-accent" aria-hidden />
          <span className="text-label font-medium text-fg">Stage-6 ICH Q8 / Q9 / Q11 CMC Dossier</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {bundleId ? <StatusPill tone="good">Immutable bundle · {bundleId}</StatusPill> : null}
          {auditValid != null ? (
            <StatusPill tone={auditValid ? "good" : "bad"}>
              {auditValid ? "Audit chain verified" : "Audit chain broken"}
            </StatusPill>
          ) : null}
        </div>
      </div>

      <p className="text-caption text-fg-muted">
        Freezes packet SHA-256 hashes, HarmonizeSpec, NOR/PAR operating ranges, clone history, gate decisions, track record, and verified audit chain into BlobStore.
      </p>

      <div className="flex flex-wrap items-center gap-4">
        <label className="inline-flex cursor-pointer items-center gap-2 text-caption text-fg">
          <Checkbox checked={calibrate} disabled={busy} onChange={() => setCalibrate((v) => !v)} />
          <span className="font-mono">calibrate_uncertainty</span>
        </label>
        <Button type="button" size="sm" disabled={busy} onClick={() => void freezePackage()}>
          {busy ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
          Freeze Stage-6 CMC dossier
        </Button>
        {bundleId ? (
          <>
            <Button type="button" size="sm" variant="outline" disabled={downloading} onClick={() => void downloadBundle("zip")}>
              <Download className="size-3.5" aria-hidden />
              Download ZIP
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={downloading} onClick={() => void downloadBundle("json")}>
              Download JSON
            </Button>
          </>
        ) : null}
      </div>

      {digest ? <p className="font-mono text-caption text-fg-muted">sha256: {digest}</p> : null}
      {manifestFiles.length > 0 ? (
        <p className="font-mono text-caption text-fg-muted">Sections: {manifestFiles.join(" · ")}</p>
      ) : null}
      {error ? <p className="text-caption text-bad">{error}</p> : null}
    </div>
  );
}
