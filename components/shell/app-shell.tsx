"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { Activity, ChevronsUpDown, FileText, FlaskConical, FolderOpen, LayoutDashboard, Loader2, Menu, Milestone, PanelLeft, PanelRight, Plus, Search, Settings, X, type LucideIcon } from "lucide-react";
import { StepBadge } from "@/components/kit/cycle-stepper";
import { WorkspaceMenu } from "@/components/shell/workspace-menu";
import { CommandPalette } from "@/components/shell/command-palette";
import { RunsPanel } from "@/components/shell/runs-panel";
import { ShellSlotsContext } from "@/components/shell/shell-slots";
import { matches, useBoolPref, useNumberPref, useStringPref } from "@/components/shell/use-layout-pref";
import { WorkspaceSelectionProvider, useWorkspaceSelection } from "@/components/workspace/selection-context";
import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState, ErrorState } from "@/components/ui/honest-state";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { CampaignsProvider, EngineDataProvider, isNotFound, useCampaigns, useOptionalCampaignData } from "@/hooks/use-engine";
import { isJobActive } from "@/lib/api";
import { campaignStage, cycleSteps } from "@/lib/campaign-stage";
import { HOME_ROUTE, SCALE_UP_ROUTE, SETTINGS_ROUTE, TWIN_ROUTE, campaignHref, parseCampaignPath, sectionFor, type CampaignPage, type RouteItem, type SectionKey } from "@/lib/routes";
import { cn } from "@/lib/utils";

const MAIN_ID = "main";
const INSPECTOR_INLINE = "(min-width: 1200px)";
const SIDEBAR_INLINE = "(min-width: 1024px)";

/** The global places, in the rail. Settings and the workspace menu sit at its foot. */
const SECTIONS = [
  { key: "campaigns", route: HOME_ROUTE, icon: FlaskConical },
  { key: "scale-up", route: SCALE_UP_ROUTE, icon: Milestone },
  { key: "twin", route: TWIN_ROUTE, icon: Activity },
] as const satisfies readonly { key: SectionKey; route: RouteItem; icon: LucideIcon }[];

/**
 * The workspace shell (app/design/layout.css): a 56px global rail (the banner:
 * brand, the sections, the command palette, Settings and the workspace menu),
 * a contextual sidebar (campaign switcher, the campaign's Harmonize / Predict /
 * Validate steps with their engine state, Report and Scale-up, or recent
 * campaigns outside one), the workspace under a 48px header row, a bottom
 * panel with the campaign's started runs, and inside /campaigns/[id] an
 * inspector (Selection and Guide tabs). Sidebar, inspector and bottom panel
 * collapse independently and remember their state and size; under 1024px the
 * sidebar and inspector are drawers, and on phones the rail becomes a top bar
 * with the navigation in a sheet.
 * Mounts what every page shares: the campaign list, and - inside
 * /campaigns/[id] - that campaign's engine data, keyed by id so switching
 * campaigns never shows the previous one's numbers.
 */
export function AppShell({ children, assistant }: { children: ReactNode; assistant?: ReactNode }) {
  const pathname = usePathname() ?? "/";
  const inCampaign = parseCampaignPath(pathname);
  const frame = (
    <Frame pathname={pathname} assistant={inCampaign ? assistant : null} campaignId={inCampaign?.id ?? null}>
      {children}
    </Frame>
  );
  return (
    <CampaignsProvider>
      <TooltipProvider delay={300}>
        {inCampaign ? (
          <EngineDataProvider key={inCampaign.id} campaignId={inCampaign.id}>
            <WorkspaceSelectionProvider>{frame}</WorkspaceSelectionProvider>
          </EngineDataProvider>
        ) : (
          frame
        )}
      </TooltipProvider>
    </CampaignsProvider>
  );
}

type Drawer = { which: "sidebar" | "inspector"; path: string } | null;

// Each region scrolls on its own: <main>, the sidebar nav, the inspector tabs and the bottom panel. <main> is
// `relative` so absolutely positioned descendants (every sr-only label) are contained and clipped by it; otherwise
// those escape to the page, make the document taller than the screen, and scrollIntoView (Validate's #record,
// #track-record) scrolls the window. overflow-clip on the frame keeps it from becoming a scroll container itself.
function Frame({ pathname, assistant, campaignId, children }: { pathname: string; assistant: ReactNode; campaignId: string | null; children: ReactNode }) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useBoolPref("sidebar", true);
  const [inspectorOpen, setInspectorOpen] = useBoolPref("inspector", true);
  const [inspectorW, setInspectorW] = useNumberPref("inspector.w", 340, 300, 380);
  const [drawerState, setDrawer] = useState<Drawer>(null);
  // A drawer belongs to the page it was opened on: following a link closes it.
  const drawer = drawerState?.path === pathname ? drawerState.which : null;
  const [headerEl, setHeaderEl] = useState<HTMLElement | null>(null);
  const [inspectorEl, setInspectorEl] = useState<HTMLElement | null>(null);
  const slots = useMemo(() => ({ header: headerEl, inspector: inspectorEl }), [headerEl, inspectorEl]);
  const section = sectionFor(pathname);

  const toggle = (which: "sidebar" | "inspector") => {
    const inline = matches(which === "sidebar" ? SIDEBAR_INLINE : INSPECTOR_INLINE);
    if (!inline) return setDrawer(drawer === which ? null : { which, path: pathname });
    if (which === "sidebar") setSidebarOpen(!sidebarOpen);
    else setInspectorOpen(!inspectorOpen);
  };

  return (
    <ShellSlotsContext.Provider value={slots}>
      <div className="flex h-dvh flex-col overflow-clip bg-bg md:flex-row print:block print:h-auto print:overflow-visible">
        <a
          href={`#${MAIN_ID}`}
          className="sr-only z-50 rounded-md bg-surface px-3 py-2 text-label text-fg focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
        >
          Skip to content
        </a>
        <Rail pathname={pathname} onOpenSheet={() => setSheetOpen(true)} onOpenPalette={() => setPaletteOpen(true)} />
        <aside
          aria-label="Sidebar"
          className={cn(
            "hidden w-(--sidebar-w) shrink-0 flex-col border-r border-edge bg-bg print:hidden",
            sidebarOpen && "lg:flex",
            drawer === "sidebar" && "max-lg:fixed max-lg:inset-y-0 max-lg:left-14 max-lg:z-30 md:max-lg:flex",
          )}
        >
          <SidebarContent pathname={pathname} />
        </aside>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-surface print:block">
          <div className="k-region-head print:hidden">
            <button
              type="button"
              onClick={() => toggle("sidebar")}
              aria-label="Toggle sidebar"
              title="Toggle sidebar"
              className="hidden size-8 shrink-0 place-items-center rounded-lg text-fg-muted hover:bg-hover hover:text-fg md:grid"
            >
              <PanelLeft className="size-4" aria-hidden />
            </button>
            {campaignId ? null : <p className="text-label text-fg">{SECTION_LABEL[section]}</p>}
            <div ref={setHeaderEl} className="flex min-w-0 flex-1 items-center gap-3" />
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Open command palette"
              className="hidden h-8 shrink-0 items-center gap-2 rounded-lg border border-edge px-2 text-caption text-fg-muted hover:bg-hover hover:text-fg sm:inline-flex"
            >
              <Search className="size-3.5" aria-hidden />
              Go to
              <span className="k-kbd" aria-hidden>
                ⌘K
              </span>
            </button>
            {assistant ? (
              <button
                type="button"
                onClick={() => toggle("inspector")}
                aria-label="Toggle inspector"
                title="Toggle inspector"
                className="grid size-8 shrink-0 place-items-center rounded-lg text-fg-muted hover:bg-hover hover:text-fg"
              >
                <PanelRight className="size-4" aria-hidden />
              </button>
            ) : null}
          </div>
          <main id={MAIN_ID} tabIndex={-1} className="relative min-h-0 min-w-0 flex-1 overflow-y-auto outline-none print:overflow-visible">
            <div className="mx-auto w-full max-w-[1400px] px-4 py-5 md:px-6 print:max-w-none print:p-0">
              <CampaignGate>{children}</CampaignGate>
            </div>
          </main>
          {campaignId ? <RunsPanel /> : null}
        </div>
        {assistant ? (
          <>
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize inspector"
              aria-valuemin={300}
              aria-valuemax={380}
              aria-valuenow={inspectorW}
              tabIndex={0}
              data-axis="x"
              className={cn("k-resize hidden print:hidden", inspectorOpen && "min-[1200px]:block")}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                e.currentTarget.dataset.dragging = "true";
              }}
              onPointerMove={(e) => {
                if (e.currentTarget.dataset.dragging === "true") setInspectorW(window.innerWidth - e.clientX);
              }}
              onPointerUp={(e) => {
                e.currentTarget.dataset.dragging = "false";
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowLeft") setInspectorW(inspectorW + 16);
                if (e.key === "ArrowRight") setInspectorW(inspectorW - 16);
              }}
            />
            <Inspector
              width={inspectorW}
              className={cn(
                "hidden print:hidden",
                inspectorOpen && "min-[1200px]:flex",
                drawer === "inspector" && "max-[1199px]:fixed max-[1199px]:inset-y-0 max-[1199px]:right-0 max-[1199px]:z-30 max-[1199px]:flex max-[1199px]:border-l max-[1199px]:border-edge",
              )}
              onClose={() => toggle("inspector")}
              selectionRef={setInspectorEl}
            >
              {assistant}
            </Inspector>
          </>
        ) : null}
        {drawer ? (
          <button
            type="button"
            aria-label="Close panel"
            onClick={() => setDrawer(null)}
            className={cn("fixed inset-0 z-20 hidden bg-black/25 max-[1199px]:block dark:bg-black/55", drawer === "sidebar" && "lg:hidden")}
          />
        ) : null}
        <MobileSheet open={sheetOpen} onOpenChange={setSheetOpen} pathname={pathname} />
        <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} campaignId={campaignId} />
      </div>
    </ShellSlotsContext.Provider>
  );
}

const SECTION_LABEL: Record<SectionKey, string> = { campaigns: HOME_ROUTE.label, "scale-up": SCALE_UP_ROUTE.label, twin: TWIN_ROUTE.label, settings: SETTINGS_ROUTE.label };

/**
 * The inspector: Selection (what is picked in a chart or table; the page fills it through ShellSlot) and Guide
 * (the engine's next step, the round review and the record search). Both stay mounted so neither loses its state.
 */
function Inspector({
  width,
  className,
  onClose,
  selectionRef,
  children,
}: {
  width: number;
  className?: string;
  onClose: () => void;
  selectionRef: (el: HTMLElement | null) => void;
  children: ReactNode;
}) {
  const [tab, setTab] = useStringPref("inspector.tab", "guide", ["selection", "guide"] as const);
  const { selectedRunIds, selectedProposalIndices } = useWorkspaceSelection();
  const selected = selectedRunIds.size + selectedProposalIndices.size;
  // Picking something in a chart or table brings its details forward.
  const [seen, setSeen] = useState(0);
  if (selected !== seen) {
    setSeen(selected);
    if (selected > 0 && tab !== "selection") setTab("selection");
  }
  return (
    <div role="region" aria-label="Inspector" style={{ width }} className={cn("max-w-full shrink-0 flex-col bg-bg", className)}>
      <div className="k-region-head">
        <div role="tablist" aria-label="Inspector" className="k-tabs">
          {(["selection", "guide"] as const).map((t) => (
            <button key={t} type="button" role="tab" id={`inspector-tab-${t}`} aria-selected={tab === t} aria-controls={`inspector-panel-${t}`} onClick={() => setTab(t)} className="k-tab">
              {t === "selection" ? "Selection" : "Guide"}
              {t === "selection" && selected > 0 ? <span className="k-num ml-1.5 text-caption text-fg-muted">{selected}</span> : null}
            </button>
          ))}
        </div>
        <span className="flex-1" />
        <button type="button" onClick={onClose} aria-label="Close inspector" className="grid size-8 place-items-center rounded-lg text-fg-muted hover:bg-hover hover:text-fg">
          <X className="size-4" aria-hidden />
        </button>
      </div>
      <div
        ref={selectionRef}
        role="tabpanel"
        id="inspector-panel-selection"
        aria-labelledby="inspector-tab-selection"
        hidden={tab !== "selection"}
        className="relative min-h-0 flex-1 overflow-y-auto"
      />
      <div role="tabpanel" id="inspector-panel-guide" aria-labelledby="inspector-tab-guide" hidden={tab !== "guide"} className="relative min-h-0 flex-1 overflow-y-auto">
        <div data-slot="assistant" className="flex min-h-full flex-col">
          {children}
        </div>
      </div>
    </div>
  );
}

/** Inside a campaign, an unknown (or another tenant's) id is a plain "not found", not an engine outage. */
function CampaignGate({ children }: { children: ReactNode }) {
  const data = useOptionalCampaignData();
  if (!data) return <>{children}</>;
  if (isNotFound(data.detail)) {
    return (
      <EmptyState
        icon={FolderOpen}
        title="Campaign not found"
        description="This campaign does not exist, or it belongs to another organization."
        action={
          <Link href="/" className={buttonVariants({ variant: "outline" })}>
            All campaigns
          </Link>
        }
      />
    );
  }
  if (data.detail.status === "error") {
    return <ErrorState onRetry={() => void data.detail.refresh()} busy={data.detail.refreshing} />;
  }
  return <>{children}</>;
}

function Brand() {
  return (
    <Link href="/" aria-label="Kalos, all campaigns" className="grid h-9 place-items-center rounded-lg px-1.5 md:w-9">
      <span className="k-wordmark md:hidden">Kalos</span>
      <span className="k-wordmark hidden md:inline" aria-hidden>
        K
      </span>
    </Link>
  );
}

/**
 * The global rail (the banner landmark). From 768px a 56px column: brand, the sections as icons with tooltips (the
 * current one a charcoal fill), then the command palette, Settings and the workspace menu at its foot. On phones the
 * same element is a 48px top bar with a menu button; the sections move into the sheet.
 */
function Rail({ pathname, onOpenSheet, onOpenPalette }: { pathname: string; onOpenSheet: () => void; onOpenPalette: () => void }) {
  const section = sectionFor(pathname);
  return (
    <header className="flex h-12 shrink-0 items-center gap-1 border-b border-edge bg-nav px-2 md:h-auto md:w-14 md:flex-col md:gap-2 md:border-r md:border-b-0 md:px-0 md:py-1.5 print:hidden">
      <button type="button" onClick={onOpenSheet} aria-label="Open navigation" className="grid size-9 place-items-center rounded-lg text-fg hover:bg-hover md:hidden">
        <Menu className="size-5" aria-hidden />
      </button>
      <Brand />
      <nav aria-label="Sections" className="hidden md:block">
        <ul className="flex flex-col items-center gap-1">
          {SECTIONS.map(({ key, route, icon: Icon }) => (
            <li key={key}>
              <Tooltip>
                <TooltipTrigger render={<Link href={route.href} aria-label={route.label} aria-current={key === section ? "page" : undefined} className={cn("k-rail-item", key === section && "bg-ink text-ink-fg")} />}>
                  <Icon className="size-[18px]" aria-hidden />
                </TooltipTrigger>
                <TooltipContent side="right">{route.label}</TooltipContent>
              </Tooltip>
            </li>
          ))}
        </ul>
      </nav>
      <span className="flex-1" />
      <Tooltip>
        <TooltipTrigger render={<button type="button" onClick={onOpenPalette} aria-label="Search pages and campaigns" className="k-rail-item" />}>
          <Search className="size-[18px]" aria-hidden />
        </TooltipTrigger>
        <TooltipContent side="right">Go to (Cmd or Ctrl + K)</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger
          render={<Link href={SETTINGS_ROUTE.href} aria-label={SETTINGS_ROUTE.label} aria-current={section === "settings" ? "page" : undefined} className="k-rail-item hidden md:grid" />}
        >
          <Settings className="size-[18px]" aria-hidden />
        </TooltipTrigger>
        <TooltipContent side="right">{SETTINGS_ROUTE.label}</TooltipContent>
      </Tooltip>
      <WorkspaceMenu side="right" className="hover:bg-hover" />
    </header>
  );
}

/** The sections as text rows, for the phone sheet. */
function SectionRows({ section }: { section: SectionKey }) {
  return (
    <ul className="flex flex-col gap-px">
      {SECTIONS.map(({ key, route, icon }) => (
        <li key={key}>
          <NavLink href={route.href} icon={icon} active={key === section}>
            {route.label}
          </NavLink>
        </li>
      ))}
    </ul>
  );
}

function SidebarContent({ pathname }: { pathname: string }) {
  const here = parseCampaignPath(pathname);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="k-region-head px-2">
        <CampaignSwitcher currentId={here?.id ?? null} />
      </div>
      <nav aria-label="Primary" className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-2">
        {here ? <CampaignNav page={here.page} /> : <RecentCampaigns />}
      </nav>
    </div>
  );
}

function NavLink({
  href,
  icon: Icon,
  active,
  children,
  className,
}: {
  href: string;
  icon?: LucideIcon;
  active: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn("k-side-row text-label", className)}
    >
      {Icon ? <Icon className="size-4 shrink-0" aria-hidden /> : null}
      <span className="min-w-0 flex-1 truncate">{children}</span>
    </Link>
  );
}

/** The campaign's own navigation: Overview, the three cycle steps with their engine state, Report, and the scale-up track. */
function CampaignNav({ page }: { page: CampaignPage }) {
  const data = useOptionalCampaignData();
  if (!data) return null;
  const id = data.campaignId;
  const latest = data.latest.data;
  const summary = data.campaign.data;
  const stage = latest && summary ? campaignStage(latest, summary, id) : null;
  const steps = stage ? cycleSteps(stage, id) : null;
  const job = data.upload.job;
  const uploading = isJobActive(job);
  return (
    <div className="flex flex-col gap-px">
      <p className="px-2 pb-1 text-caption text-fg-muted">This campaign</p>
      <NavLink href={campaignHref(id)} icon={LayoutDashboard} active={page === ""}>
        Overview
      </NavLink>
      <p className="px-2 pt-3 pb-1 text-caption text-fg-muted">{stage?.round != null ? `Round ${stage.round}` : "Cycle"}</p>
      {(steps ?? []).map((s) => {
        const busy = (s.key === "harmonize" && uploading) || (s.key === "validate" && data.reanalysis.running);
        return (
          <Link
            key={s.key}
            href={s.href}
            aria-current={page === s.key ? "page" : undefined}
            className="k-side-row items-start py-1.5"
          >
            <StepBadge n={s.n} state={s.state} />
            <span className="min-w-0 flex-1">
              <span className="block text-label">{s.label}</span>
              <span className="flex items-center gap-1 truncate text-caption text-fg-muted">
                {busy ? <Loader2 className="size-3 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden /> : null}
                <span className="truncate">{busy ? (s.key === "harmonize" ? `Analyzing ${Math.round((job?.progress ?? 0) * 100)}%` : "Re-analyzing") : s.detail}</span>
              </span>
            </span>
          </Link>
        );
      })}
      {!steps ? (
        <div className="flex flex-col gap-2 px-2 py-2" aria-hidden>
          {[0, 1, 2].map((i) => (
            <span key={i} className="h-8 rounded-lg bg-subtle" />
          ))}
        </div>
      ) : null}
      <div className="pt-2">
        <NavLink href={campaignHref(id, "report")} icon={FileText} active={page === "report"}>
          Report and export
        </NavLink>
        <NavLink href={campaignHref(id, "scale-up")} icon={Milestone} active={page === "scale-up"}>
          Scale-up track
        </NavLink>
      </div>
    </div>
  );
}

function RecentCampaigns() {
  const campaigns = useCampaigns();
  const list = (campaigns.data ?? []).slice().sort((a, b) => b.updated_at - a.updated_at).slice(0, 6);
  if (list.length === 0) return null;
  return (
    <div className="flex flex-col gap-px">
      <p className="px-2 pb-1 text-caption text-fg-muted">Recent campaigns</p>
      {list.map((c) => (
        <NavLink key={c.id} href={campaignHref(c.id)} icon={FolderOpen} active={false}>
          {c.name}
        </NavLink>
      ))}
    </div>
  );
}

function CampaignSwitcher({ currentId }: { currentId: string | null }) {
  const router = useRouter();
  const campaigns = useCampaigns();
  const data = useOptionalCampaignData();
  const currentName = data?.detail.data?.campaign.name ?? (currentId ? "Loading campaign" : "Choose a campaign");
  const list = (campaigns.data ?? []).slice().sort((a, b) => b.updated_at - a.updated_at);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Switch campaign (current: ${currentName})`}
        className="flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left hover:bg-hover data-popup-open:bg-hover"
      >
        <span className="min-w-0 flex-1 truncate text-label text-fg">{currentName}</span>
        <ChevronsUpDown className="size-4 shrink-0 text-fg-muted" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="bottom" align="start" sideOffset={6} className="w-60">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Campaigns</DropdownMenuLabel>
          {campaigns.status === "error" ? <DropdownMenuItem disabled>Could not load campaigns</DropdownMenuItem> : null}
          {campaigns.status === "loading" ? <DropdownMenuItem disabled>Loading...</DropdownMenuItem> : null}
          {list.map((c) => (
            <DropdownMenuItem key={c.id} onClick={() => router.push(campaignHref(c.id))} className={cn(c.id === currentId && "font-medium")}>
              <span className="truncate">{c.name}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => router.push("/?new=1")}>
          <Plus aria-hidden />
          New campaign
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => router.push("/")}>
          <LayoutDashboard aria-hidden />
          All campaigns
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function MobileSheet({ open, onOpenChange, pathname }: { open: boolean; onOpenChange: (open: boolean) => void; pathname: string }) {
  const section = sectionFor(pathname);
  // Following any link closes the sheet.
  const closeOnNavigate = (target: EventTarget) => {
    if (target instanceof Element && target.closest("a")) onOpenChange(false);
  };
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/30 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 md:hidden dark:bg-black/60" />
        <Dialog.Popup
          aria-label="Navigation"
          onClickCapture={(e) => closeOnNavigate(e.target)}
          className="fixed inset-y-0 left-0 z-50 flex w-[85vw] max-w-xs flex-col border-r border-border bg-bg transition-transform duration-200 data-ending-style:-translate-x-full data-starting-style:-translate-x-full md:hidden"
        >
          <div className="flex h-12 shrink-0 items-center justify-between border-b border-edge bg-nav pr-2 pl-4">
            <Dialog.Title className="text-label text-fg">Navigation</Dialog.Title>
            <Dialog.Close aria-label="Close navigation" className="grid size-9 place-items-center rounded-lg text-fg-muted hover:bg-hover hover:text-fg">
              <X className="size-5" aria-hidden />
            </Dialog.Close>
          </div>
          <nav aria-label="Sections" className="flex flex-col gap-px border-b border-edge p-2">
            <SectionRows section={section} />
            <NavLink href={SETTINGS_ROUTE.href} icon={Settings} active={section === "settings"}>
              {SETTINGS_ROUTE.label}
            </NavLink>
          </nav>
          <SidebarContent pathname={pathname} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
