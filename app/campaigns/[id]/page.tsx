"use client";

import Link from "next/link";
import { HowItWorks, WhatKalosNeeds } from "@/components/home/how-it-works";
import { PageHeader } from "@/components/kit/page-header";
import { SourceLine, formatTimestamp, shortHash } from "@/components/kit/source-line";
import { CampaignActivity } from "@/components/overview/activity";
import { EvidenceRow } from "@/components/overview/evidence-row";
import { ScaleTrackLine } from "@/components/overview/scale-track";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { LoadingSkeleton } from "@/components/ui/honest-state";
import { Skeleton } from "@/components/ui/skeleton";
import { useCampaign, useCampaignDetail, useCampaignId, useLatest } from "@/hooks/use-engine";
import { campaignStage } from "@/lib/campaign-stage";
import { formatValue } from "@/lib/num";
import { analysisSource } from "@/lib/overview";
import { goalOf } from "@/lib/report-package";
import { campaignHref, stageHref } from "@/lib/routes";
import { BestSoFarChart } from "@/components/campaign/best-so-far-chart";
import { OutcomeDistribution } from "@/components/viz/charts/outcome-distribution";
import { ParityPlot } from "@/components/viz/charts/parity-plot";
import { toParity } from "@/lib/viz-data/parity-plot";
import { sourceFromAnalysis } from "@/lib/source";
import { targetUnitOf } from "@/lib/api";

const count = (v: number | null | undefined) => formatValue(v, { quantity: "count" }).text;

/**
 * One campaign at a glance: single primary action in the header, an unboxed
 * horizontal telemetry strip, and an asymmetric 2-column stage placing
 * scientific trajectory and diagnostic plots left and round state, activity,
 * scale-up, and provenance right.
 */
export default function OverviewPage() {
  const id = useCampaignId();
  const detail = useCampaignDetail();
  const campaign = useCampaign();
  const latest = useLatest();

  // A failed detail request is shown by the app shell (connection problem or "not found").
  if (!detail.data || !campaign.data || latest.status === "loading") return <OverviewSkeleton />;

  const meta = detail.data.campaign;
  const summary = campaign.data;
  const active = summary.has_campaign ? summary : null;
  const analysis = latest.data?.has_data ? latest.data : null;
  // When the analysis failed to load, the engine's own stage still decides; `seeded` stands in for "has an analysis".
  const stage = campaignStage(latest.data ?? { has_data: meta.seeded }, summary, id);
  const target = active?.target ?? analysis?.target ?? null;
  const badges = (
    <>
      {meta.archived ? <Badge tone="warn">Archived, read-only</Badge> : null}
    </>
  );
  const primaryAction = (
    <Link href={stage.next.href} className={buttonVariants()}>
      {stage.next.action}
    </Link>
  );

  if (!target) {
    return (
      <div className="flex flex-col gap-8">
        <PageHeader
          eyebrow="No data yet"
          title={meta.name}
          meta={badges}
          description="Bring the runs you already have on Harmonize and choose the target outcome."
          action={primaryAction}
        />
        <CampaignActivity harmonizeHref={campaignHref(id, "harmonize")} />
        <WhatKalosNeeds className="pt-2" />
        <HowItWorks />
      </div>
    );
  }

  const source = analysisSource(latest.data, active?.pending);
  const goal = goalOf(analysis, active).direction;
  const outOfSync = active?.analysis_in_sync === false;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow={stage.round != null ? `Round ${count(stage.round)}` : undefined}
        title={meta.name}
        meta={badges}
        action={primaryAction}
        description={
          <>
            {goal === "minimize" ? "Minimize" : "Maximize"} <span className="font-mono text-code text-fg">{target}</span>
            {active ? `, ${count(active.n_base)} measured rows` : ""}
            {source.dataset ? `, from ${source.dataset}` : ""}.
          </>
        }
      />

      <EvidenceRow campaign={active} analysis={analysis} analysisFailed={latest.status === "error"} predictHref={campaignHref(id, "predict")} />

      {active ? <BestSoFarChart campaign={active} analysis={analysis} /> : null}

      <div className="grid min-w-0 gap-8 lg:grid-cols-[1.5fr_1fr]">
        <div className="flex min-w-0 flex-col gap-8">
          {analysis ? (
            <section aria-label="Held-out evidence from the current analysis" className="grid min-w-0 gap-8 md:grid-cols-2">
              <ParityPlot
                bare
                data={toParity(analysis)}
                target={analysis.target}
                unit={targetUnitOf(analysis)}
                perProposal={Array.isArray(analysis.interval_levels) && analysis.interval_levels.length > 0}
                source={sourceFromAnalysis(analysis, "oof, conformal_q, conformal_coverage", "derived", "Held-out measured/predicted pairs")}
              />
              <OutcomeDistribution analysis={analysis} />
            </section>
          ) : null}
        </div>

        <aside aria-label="Round status and provenance" className="flex min-w-0 flex-col gap-6 lg:border-l lg:border-border lg:pl-8">
          <div className="flex flex-col gap-1.5">
            <h2 className="text-heading text-fg">Cycle progress</h2>
            <p className="text-body text-fg-muted">{stage.next.reason}</p>
          </div>

          <CampaignActivity harmonizeHref={campaignHref(id, "harmonize")} />
          <ScaleTrackLine campaignId={id} />

          {outOfSync ? (
            <p className="border-t border-border pt-4 text-body text-fg-muted">
              The analysis {source.timestamp != null ? `from ${formatTimestamp(source.timestamp)} ` : ""}predates this round&apos;s changes (runs started or
              results recorded since), so model reliability reflects that earlier fit.{" "}
              <Link href={stageHref(id, "learn")} className="text-accent hover:underline">
                Re-analyze on Validate
              </Link>{" "}
              once the results are in.
            </p>
          ) : null}

          <SourceLine
            parts={[
              { label: "Dataset", value: source.dataset },
              { label: "Analysis", value: analysis ? formatTimestamp(source.timestamp) : null },
              { label: "Engine", value: source.engineVersion },
              { label: "Provenance", value: source.provenance ? shortHash(source.provenance) : null, title: source.provenance ?? undefined },
            ]}
            className="border-t border-border pt-4"
          />
        </aside>
      </div>
    </div>
  );
}

function OverviewSkeleton() {
  return (
    <div className="flex flex-col gap-8" role="status" aria-label="Loading the campaign">
      <div className="space-y-2">
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-7 w-72" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="grid gap-4 border-y border-border py-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-24 rounded-lg" />
        ))}
      </div>
      <div className="grid gap-8 xl:grid-cols-[1.65fr_1fr]">
        <LoadingSkeleton variant="chart" />
        <Skeleton className="h-56 w-full rounded-lg" />
      </div>
    </div>
  );
}
