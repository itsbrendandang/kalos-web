"use client";

import { useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { AlertTriangle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";

export const MIN_OVERRIDE_REASON = 20;

export function GateOverrideModal({
  open,
  gateKey,
  blockers,
  busy,
  error,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  gateKey: string;
  blockers: string[];
  busy: boolean;
  error: string | null;
  onOpenChange: (open: boolean) => void;
  onConfirm: (overrideReason: string) => void;
}) {
  const [ack, setAck] = useState(false);
  const [reason, setReason] = useState("");
  const trimmed = reason.trim();
  const ready = ack && trimmed.length >= MIN_OVERRIDE_REASON && !busy;

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setAck(false);
          setReason("");
        }
        onOpenChange(next);
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/50" />
        <Dialog.Popup
          aria-label={`Override blockers for gate ${gateKey}`}
          className="fixed top-1/2 left-1/2 z-50 w-full max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-xl border border-bad/40 bg-surface p-5"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-bad" aria-hidden />
            <div className="min-w-0 flex-1">
              <Dialog.Title className="text-heading font-semibold text-fg">
                409 gate_blocked · Gate {gateKey}
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-body text-fg-muted">
                Advancing to &ldquo;Go&rdquo; is blocked by critical stage-gate evidence. Confirm an explicit override and record a rationale in the append-only audit log.
              </Dialog.Description>
            </div>
          </div>

          {blockers.length > 0 ? (
            <ul className="mt-4 flex flex-col gap-1.5 rounded-lg border border-bad/30 bg-bad-soft/50 p-3 text-caption text-fg">
              {blockers.map((b, i) => (
                <li key={`${b}-${i}`}>• {b}</li>
              ))}
            </ul>
          ) : null}

          <div className="mt-4 flex flex-col gap-3">
            <label className="flex cursor-pointer items-start gap-2 text-body text-fg">
              <Checkbox checked={ack} onChange={() => setAck((v) => !v)} className="mt-0.5" />
              <span>I acknowledge these blockers and authorize an explicit Go override (`override: true`).</span>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-label text-fg">Override rationale (min {MIN_OVERRIDE_REASON} chars)</span>
              <textarea
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Explain risk mitigation, orthogonal data, or pilot scope..."
                className="w-full rounded-lg border border-border-input bg-bg/60 p-2.5 text-body text-fg placeholder:text-fg-muted"
              />
              <span className="text-caption text-fg-muted tabular-nums">
                {trimmed.length} / {MIN_OVERRIDE_REASON} minimum characters
              </span>
            </label>

            {error ? <p className="text-caption text-bad">{error}</p> : null}

            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={!ready}
                onClick={() => {
                  const val = trimmed;
                  setAck(false);
                  setReason("");
                  onConfirm(val);
                }}
              >
                {busy ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
                Record Go with override
              </Button>
            </div>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
