import type { Metadata } from "next";
import type { ReactNode } from "react";
import { CampaignWorkspaceFrame } from "@/components/workspace/campaign-workspace-frame";

export const metadata: Metadata = { title: "Campaign" };

export default function Layout({ children }: { children: ReactNode }) {
  return <CampaignWorkspaceFrame>{children}</CampaignWorkspaceFrame>;
}
