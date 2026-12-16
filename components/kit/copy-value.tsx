"use client";

import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * A value that copies on click. `value` is what lands on the clipboard (the
 * unrounded engine number or the full id); children are what is shown.
 */
export function CopyValue({ value, children, label, className }: { value: string; children: ReactNode; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    } catch {
      /* clipboard unavailable: the value stays selectable text */
    }
  }
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        void copy();
      }}
      title={copied ? "Copied" : `Copy ${label ?? value}`}
      aria-label={`Copy ${label ?? value}`}
      data-copied={copied}
      className={cn("k-copy k-num", className)}
    >
      {children}
      <span className="sr-only" role="status">
        {copied ? "Copied" : ""}
      </span>
    </button>
  );
}
