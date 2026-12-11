"use client";

import type { ReactNode } from "react";
import { CampaignCommandBar } from "@/components/workspace/campaign-command-bar";
import { RawDataInspector } from "@/components/workspace/raw-data-inspector";
import { WorkspaceSelectionProvider } from "@/components/workspace/selection-context";

export function CampaignWorkspaceFrame({ children }: { children: ReactNode }) {
  return (
    <WorkspaceSelectionProvider>
      <div className="flex min-w-0 flex-col">
        <CampaignCommandBar />
        <div className="min-w-0">{children}</div>
        <RawDataInspector />
      </div>
    </WorkspaceSelectionProvider>
  );
}
