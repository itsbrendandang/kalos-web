"use client";

import { useState } from "react";
import { Download, Lock, Loader2 } from "lucide-react";
import { StatusPill } from "@/components/workspace/epistemic-ui";
import { saveText } from "@/components/report/save-file";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { downloadCmcPackage, exportCmcPackage } from "@/lib/api";
import { EngineError, engineMessage } from "@/lib/engine-error";

export function CmcDossierPanel({ campaignId }: { campaignId: string }) {
  const [calibrate, setCalibrate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [bundleId, setBundleId] = useState<string | null>(null);
  const [digest, setDigest] = useState<string | null>(null);
  const [manifestFiles, setManifestFiles] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  async function freezePackage() {
    setBusy(true);
    setError(null);
    try {
      const res = await exportCmcPackage(campaignId, { calibrate_uncertainty: calibrate });
      setDigest(res.contentSha256);
      if (res.kind === "json") {
        const d = res.data;
        const bid = typeof d.bundle_id === "string" ? d.bundle_id : typeof d.id === "string" ? d.id : null;
        setBundleId(bid);
        const files = Array.isArray(d.files) ? d.files.map(String) : Array.isArray(d.sections) ? d.sections.map(String) : [];
        setManifestFiles(files);
      } else {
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
        {bundleId ? <StatusPill tone="good">Immutable bundle · {bundleId}</StatusPill> : null}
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

      {digest ? <p className="font-mono text-caption text-fg-muted">x-kalos-content-sha256: {digest}</p> : null}
      {manifestFiles.length > 0 ? (
        <p className="font-mono text-caption text-fg-muted">Sections: {manifestFiles.join(" · ")}</p>
      ) : null}
      {error ? <p className="text-caption text-bad">{error}</p> : null}
    </div>
  );
}
