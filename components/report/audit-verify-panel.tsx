"use client";

import { useState } from "react";
import { Loader2, ShieldAlert, ShieldCheck } from "lucide-react";
import { StatusPill } from "@/components/workspace/epistemic-ui";
import { Button } from "@/components/ui/button";
import { verifyAuditChain, type AuditVerifyResult } from "@/lib/api";
import { EngineError, engineMessage } from "@/lib/engine-error";
import type { DataPackage } from "@/lib/report-package";

export function AuditVerifyPanel({
  campaignId,
  pkg,
  harmonize,
}: {
  campaignId: string;
  pkg: DataPackage;
  harmonize?: Record<string, unknown> | null;
}) {
  const [audit, setAudit] = useState<AuditVerifyResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const a = pkg as unknown as Record<string, unknown>;
  const rawProv = (a.provenance as Record<string, unknown> | undefined) ?? {};
  const verifiedHashes =
    (harmonize?.source_hashes as Record<string, string> | undefined) ??
    (rawProv.packet_source_hashes as Record<string, string> | undefined) ??
    null;
  const callerSupplied =
    (harmonize?.caller_supplied_source_hashes as Record<string, string> | undefined) ??
    (rawProv.caller_supplied_source_hashes as Record<string, string> | undefined) ??
    null;

  async function checkChain() {
    setBusy(true);
    setError(null);
    try {
      const res = await verifyAuditChain(campaignId);
      setAudit(res);
    } catch (e) {
      const code = e instanceof EngineError ? e.code : "engine_error";
      setError(engineMessage({ code, error: e instanceof EngineError ? e.detail : null }).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-label font-medium text-fg">Audit chain integrity &amp; provenance</span>
          {audit ? (
            <StatusPill tone={audit.valid ? "good" : "bad"}>
              {audit.valid ? <ShieldCheck className="size-3.5" aria-hidden /> : <ShieldAlert className="size-3.5" aria-hidden />}
              {audit.valid
                ? `Chain verified · ${audit.checked_rows ?? 0} events`
                : `Tampered / broken @ #${audit.broken_seq_id ?? "?"}`}
            </StatusPill>
          ) : null}
        </div>
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void checkChain()}>
          {busy ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
          Verify audit chain
        </Button>
      </div>

      {audit?.head_hash ? (
        <p className="font-mono text-caption text-fg-muted">head_hash: {audit.head_hash}</p>
      ) : null}
      {error ? <p className="text-caption text-bad">{error}</p> : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-good/30 bg-good-soft/30 p-3">
          <p className="font-mono text-caption font-medium text-good">ENGINE-VERIFIED PROVENANCE</p>
          <p className="mt-1 font-mono text-caption break-all text-fg-muted">
            input_sha256: {pkg.provenance.input_sha256 ?? "n/a"}
          </p>
          <p className="font-mono text-caption break-all text-fg-muted">
            provenance_sha256: {pkg.provenance.provenance_sha256 ?? "n/a"}
          </p>
          {verifiedHashes ? (
            <ul className="mt-1 font-mono text-caption text-fg">
              {Object.entries(verifiedHashes).map(([file, h]) => (
                <li key={file}>
                  {file}: {h.slice(0, 14)}
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <div className="rounded-lg border border-warn/30 bg-warn-soft/30 p-3">
          <p className="font-mono text-caption font-medium text-warn">CALLER-SUPPLIED · UNVERIFIED</p>
          {callerSupplied && Object.keys(callerSupplied).length > 0 ? (
            <ul className="mt-1 font-mono text-caption text-fg">
              {Object.entries(callerSupplied).map(([k, v]) => (
                <li key={k}>
                  {k}: {String(v)} (unverified: true)
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-caption text-fg-muted">No caller-supplied metadata present.</p>
          )}
        </div>
      </div>
    </div>
  );
}
