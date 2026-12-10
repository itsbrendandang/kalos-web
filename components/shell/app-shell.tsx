"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { Dialog } from "@base-ui/react/dialog";
import {
  ChevronsUpDown,
  FileText,
  FlaskConical,
  FolderOpen,
  LayoutDashboard,
  Loader2,
  Menu,
  Milestone,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRight,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  X,
  type LucideIcon,
} from "lucide-react";
import { WorkspaceMenu } from "@/components/shell/workspace-menu";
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
import { TooltipProvider } from "@/components/ui/tooltip";
import { CampaignsProvider, EngineDataProvider, isNotFound, useCampaigns, useOptionalCampaignData } from "@/hooks/use-engine";
import { isJobActive } from "@/lib/api";
import { campaignStage } from "@/lib/campaign-stage";
import { HOME_ROUTE, SCALE_UP_ROUTE, SETTINGS_ROUTE, campaignHref, parseCampaignPath, sectionFor, type CampaignPage, type RouteItem, type SectionKey } from "@/lib/routes";
import { cn } from "@/lib/utils";

const MAIN_ID = "main";
const SIDEBAR_STORAGE_KEY = "kalos.sidebar.collapsed";

type ShellContextValue = {
  sidebarCollapsed: boolean;
  closeAssistant: (() => void) | null;
};

const ShellContext = createContext<ShellContextValue>({
  sidebarCollapsed: false,
  closeAssistant: null,
});

/** Whether the desktop sidebar is collapsed. Defaults to false outside AppShell. */
export function useSidebarCollapsed(): boolean {
  return useContext(ShellContext).sidebarCollapsed;
}

/** Closes the assistant command dialog when mounted inside AppShell, or null elsewhere. */
export function useCloseAssistant(): (() => void) | null {
  return useContext(ShellContext).closeAssistant;
}

function createStoredFlag(key: string) {
  const listeners = new Set<() => void>();
  let mem = false;
  const storage = () => {
    try {
      return typeof window !== "undefined" && window.localStorage && typeof window.localStorage.getItem === "function"
        ? window.localStorage
        : null;
    } catch {
      return null;
    }
  };
  const read = () => {
    const s = storage();
    if (!s) return mem;
    try {
      return s.getItem(key) === "1";
    } catch {
      return mem;
    }
  };
  const write = (next: boolean) => {
    mem = next;
    const s = storage();
    if (s) {
      try {
        s.setItem(key, next ? "1" : "0");
      } catch {
        // Storage blocked (private mode): ignore and still notify in-memory listeners.
      }
    }
    listeners.forEach((l) => l());
  };
  const subscribe = (onChange: () => void) => {
    listeners.add(onChange);
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === key) onChange();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(onChange);
      window.removeEventListener("storage", onStorage);
    };
  };
  return { read, write, subscribe };
}

const sidebarFlag = createStoredFlag(SIDEBAR_STORAGE_KEY);

function useStoredFlag(flag: ReturnType<typeof createStoredFlag>): [boolean, (next: boolean) => void] {
  const value = useSyncExternalStore(flag.subscribe, flag.read, () => false);
  return [value, flag.write];
}

const SECTIONS = [
  { key: "campaigns", route: HOME_ROUTE, icon: LayoutDashboard },
  { key: "scale-up", route: SCALE_UP_ROUTE, icon: Milestone },
  { key: "settings", route: SETTINGS_ROUTE, icon: Settings },
] as const satisfies readonly { key: SectionKey; route: RouteItem; icon: LucideIcon }[];

const CAMPAIGN_TABS: readonly { key: CampaignPage; label: string; icon: LucideIcon }[] = [
  { key: "", label: "Overview", icon: LayoutDashboard },
  { key: "harmonize", label: "Harmonize", icon: SlidersHorizontal },
  { key: "predict", label: "Predict", icon: Sparkles },
  { key: "validate", label: "Validate", icon: FlaskConical },
  { key: "report", label: "Report", icon: FileText },
  { key: "scale-up", label: "Scale-up", icon: Milestone },
];

/**
 * The app frame modeled after Resonant's native desktop shell: a 224px
 * collapsible left sidebar (wordmark, Search ⌘K trigger, primary navigation,
 * campaign steps, recent campaigns, workspace footer) beside a seamless 52px
 * titlebar with a centered floating status pill and the main column.
 */
export function AppShell({ children, assistant }: { children: ReactNode; assistant?: ReactNode }) {
  const pathname = usePathname() ?? "/";
  const inCampaign = parseCampaignPath(pathname);
  const frame = (
    <Frame pathname={pathname} inCampaign={inCampaign} assistant={inCampaign ? assistant : null}>
      {children}
    </Frame>
  );
  return (
    <CampaignsProvider>
      <TooltipProvider delay={300}>
        {inCampaign ? (
          <EngineDataProvider key={inCampaign.id} campaignId={inCampaign.id}>
            {frame}
          </EngineDataProvider>
        ) : (
          frame
        )}
      </TooltipProvider>
    </CampaignsProvider>
  );
}

// Only <main> scrolls inside the viewport frame so document height stays locked
// to 100dvh and scrollIntoView targets never push the titlebar off screen.
function Frame({
  pathname,
  inCampaign,
  assistant,
  children,
}: {
  pathname: string;
  inCampaign: { id: string; page: CampaignPage } | null;
  assistant: ReactNode;
  children: ReactNode;
}) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useStoredFlag(sidebarFlag);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const hasAssistant = Boolean(assistant);
  const closeAssistant = hasAssistant ? () => setAssistantOpen(false) : null;

  useEffect(() => {
    if (!hasAssistant) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setAssistantOpen((open) => !open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [hasAssistant]);

  return (
    <ShellContext.Provider value={{ sidebarCollapsed, closeAssistant }}>
      <div className="relative flex h-dvh overflow-clip bg-bg print:block print:h-auto print:overflow-visible">
        <a
          href={`#${MAIN_ID}`}
          className="sr-only z-50 rounded-lg bg-surface px-3 py-2 text-label text-fg focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
        >
          Skip to content
        </a>

        {!sidebarCollapsed ? (
          <aside aria-label="Sidebar" className="hidden w-56 shrink-0 flex-col border-r border-border bg-surface md:flex print:hidden">
            <SidebarContent
              pathname={pathname}
              inCampaign={inCampaign}
              hasAssistant={hasAssistant}
              assistantOpen={assistantOpen}
              onToggleAssistant={() => setAssistantOpen((open) => !open)}
              onCollapseSidebar={() => setSidebarCollapsed(true)}
            />
          </aside>
        ) : null}

        <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-bg print:block print:overflow-visible">
          <TitleBar
            inCampaign={inCampaign}
            sidebarCollapsed={sidebarCollapsed}
            onExpandSidebar={() => setSidebarCollapsed(false)}
            onOpenSheet={() => setSheetOpen(true)}
            hasAssistant={hasAssistant}
            assistantOpen={assistantOpen}
            onToggleAssistant={() => setAssistantOpen((open) => !open)}
          />
          <main id={MAIN_ID} tabIndex={-1} className="relative min-h-0 min-w-0 flex-1 overflow-y-auto outline-none print:overflow-visible">
            <div className="mx-auto w-full max-w-[1160px] px-4 py-6 md:px-8 md:py-8 print:max-w-none print:p-0">
              <CampaignGate>{children}</CampaignGate>
            </div>
          </main>
        </div>

        {assistant && assistantOpen ? (
          <Dialog.Root open onOpenChange={(open) => !open && setAssistantOpen(false)}>
            <Dialog.Portal>
              <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/25 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 dark:bg-black/60" />
              <Dialog.Popup
                id="assistant-panel"
                data-slot="assistant"
                aria-label="Assistant"
                className="fixed top-16 left-1/2 z-50 flex max-h-[80dvh] w-[92vw] max-w-xl -translate-x-1/2 flex-col overflow-y-auto rounded-xl border border-border bg-surface"
              >
                {assistant}
              </Dialog.Popup>
            </Dialog.Portal>
          </Dialog.Root>
        ) : null}

        <MobileSheet open={sheetOpen} onOpenChange={setSheetOpen} pathname={pathname} inCampaign={inCampaign} />
      </div>
    </ShellContext.Provider>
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

/** Radial 9-dot scientific mark echoing Resonant's geometric brand emblem. */
function BrandMark() {
  return (
    <svg viewBox="0 0 18 18" className="size-4 shrink-0 text-fg" fill="currentColor" aria-hidden>
      <circle cx="9" cy="9" r="1.35" />
      <circle cx="9" cy="3.2" r="1.15" />
      <circle cx="14.8" cy="9" r="1.15" />
      <circle cx="9" cy="14.8" r="1.15" />
      <circle cx="3.2" cy="9" r="1.15" />
      <circle cx="13.1" cy="4.9" r="1" opacity="0.65" />
      <circle cx="13.1" cy="13.1" r="1" opacity="0.65" />
      <circle cx="4.9" cy="13.1" r="1" opacity="0.65" />
      <circle cx="4.9" cy="4.9" r="1" opacity="0.65" />
    </svg>
  );
}

function SidebarContent({
  pathname,
  inCampaign,
  hasAssistant,
  assistantOpen,
  onToggleAssistant,
  onCollapseSidebar,
}: {
  pathname: string;
  inCampaign: { id: string; page: CampaignPage } | null;
  hasAssistant: boolean;
  assistantOpen: boolean;
  onToggleAssistant: () => void;
  onCollapseSidebar: () => void;
}) {
  const section = sectionFor(pathname);
  const campaigns = useCampaigns();
  const data = useOptionalCampaignData();
  const uploading = data ? isJobActive(data.upload.job) : false;
  const reanalyzing = Boolean(data?.reanalysis.running);
  const proposalCount = data?.latest.data?.has_data && Array.isArray(data.latest.data.proposals) ? data.latest.data.proposals.length : null;
  const list = (campaigns.data ?? []).slice().sort((a, b) => b.updated_at - a.updated_at).slice(0, 6);
  const totalCount = campaigns.data ? campaigns.data.length : null;

  return (
    <>
      <div className="flex h-13 shrink-0 items-center justify-between px-3">
        <Link href="/" aria-label="Kalos, all campaigns" className="flex items-center gap-2 rounded-lg px-1.5 py-1 hover:bg-selected">
          <BrandMark />
          <span className="text-label font-semibold tracking-tight text-fg">Kalos</span>
        </Link>
        <button
          type="button"
          onClick={onCollapseSidebar}
          aria-label="Collapse sidebar"
          className="grid size-7 place-items-center rounded-lg text-fg-muted hover:bg-selected hover:text-fg"
        >
          <PanelLeftClose className="size-4" strokeWidth={1.5} aria-hidden />
        </button>
      </div>

      {hasAssistant ? (
        <div className="px-3 pb-3">
          <button
            type="button"
            onClick={onToggleAssistant}
            aria-label="Search and assistant"
            aria-expanded={assistantOpen}
            aria-controls="assistant-panel"
            className={cn(
              "flex h-8 w-full items-center gap-2 rounded-lg border border-border bg-bg px-2 text-label text-fg-muted transition-colors hover:border-border-strong hover:text-fg",
              assistantOpen && "border-border-strong text-fg",
            )}
          >
            <Search className="size-3.5 shrink-0" strokeWidth={1.5} aria-hidden />
            <span className="flex-1 text-left">Search</span>
            <kbd className="rounded border border-border px-1 py-0.5 font-mono text-caption text-fg-muted">⌘K</kbd>
          </button>
        </div>
      ) : null}

      <nav aria-label="Primary" className="flex-1 overflow-y-auto px-3 pb-3">
        <div className="flex flex-col gap-0.5">
          {SECTIONS.map(({ key, route, icon: Icon }) => {
            const active = !inCampaign && key === section;
            return (
              <Link
                key={key}
                href={route.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-8 items-center gap-2 rounded-lg px-2 text-label",
                  active ? "bg-selected font-medium text-fg" : "text-fg-muted hover:bg-selected hover:text-fg",
                )}
              >
                <Icon className="size-4 shrink-0" strokeWidth={1.5} aria-hidden />
                <span className="min-w-0 flex-1 truncate">{route.label}</span>
                {key === "campaigns" && totalCount != null ? (
                  <span className="font-mono text-caption text-fg-muted tabular-nums">{totalCount}</span>
                ) : null}
              </Link>
            );
          })}
        </div>

        {inCampaign ? (
          <div className="mt-4">
            <p className="px-2 pb-1 font-mono text-caption text-fg-muted">This campaign</p>
            <div className="flex flex-col gap-0.5">
              {CAMPAIGN_TABS.map(({ key, label, icon: Icon }) => {
                const active = inCampaign.page === key;
                const busy = (key === "harmonize" && uploading) || (key === "validate" && reanalyzing);
                return (
                  <Link
                    key={key || "overview"}
                    href={campaignHref(inCampaign.id, key)}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex h-8 items-center gap-2 rounded-lg px-2 text-label",
                      active ? "bg-selected font-medium text-fg" : "text-fg-muted hover:bg-selected hover:text-fg",
                    )}
                  >
                    {busy ? (
                      <Loader2 className="size-4 shrink-0 animate-spin text-accent motion-reduce:animate-none" strokeWidth={1.5} aria-hidden />
                    ) : (
                      <Icon className="size-4 shrink-0" strokeWidth={1.5} aria-hidden />
                    )}
                    <span className="min-w-0 flex-1 truncate">{label}</span>
                    {key === "predict" && proposalCount != null ? (
                      <span className="font-mono text-caption text-fg-muted tabular-nums">{proposalCount}</span>
                    ) : null}
                  </Link>
                );
              })}
            </div>
          </div>
        ) : null}

        <div className="mt-4">
          <div className="flex items-center justify-between px-2 pb-1">
            <p className="font-mono text-caption text-fg-muted">Campaigns</p>
            <Link
              href="/?new=1"
              aria-label="New campaign"
              className="grid size-5 place-items-center rounded text-fg-muted hover:bg-selected hover:text-fg"
            >
              <Plus className="size-3.5" strokeWidth={1.5} aria-hidden />
            </Link>
          </div>
          <div className="flex flex-col gap-0.5">
            {list.map((c) => {
              const active = c.id === inCampaign?.id;
              const initial = c.name.trim().charAt(0) || "C";
              return (
                <Link
                  key={c.id}
                  href={campaignHref(c.id)}
                  className={cn(
                    "flex h-8 items-center gap-2 rounded-lg px-2 text-label",
                    active ? "bg-selected font-medium text-fg" : "text-fg-muted hover:bg-selected hover:text-fg",
                  )}
                >
                  <span className="grid size-4 shrink-0 place-items-center rounded bg-subtle text-caption font-medium text-fg" aria-hidden>
                    {initial}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{c.name}</span>
                </Link>
              );
            })}
          </div>
        </div>
      </nav>

      <div className="flex shrink-0 items-center gap-2 border-t border-border px-3 py-2">
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-ink text-caption font-medium text-ink-fg" aria-hidden>
          K
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-label font-medium text-fg">Kalos</p>
          <p className="truncate text-caption text-fg-muted">Local workspace</p>
        </div>
        <WorkspaceMenu side="right" className="size-7" />
      </div>
    </>
  );
}

function TitleBar({
  inCampaign,
  sidebarCollapsed,
  onExpandSidebar,
  onOpenSheet,
  hasAssistant,
  assistantOpen,
  onToggleAssistant,
}: {
  inCampaign: { id: string; page: CampaignPage } | null;
  sidebarCollapsed: boolean;
  onExpandSidebar: () => void;
  onOpenSheet: () => void;
  hasAssistant: boolean;
  assistantOpen: boolean;
  onToggleAssistant: () => void;
}) {
  const campaigns = useCampaigns();
  const totalCampaigns = campaigns.data ? campaigns.data.length : null;

  return (
    <header className="relative z-10 grid h-13 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 print:hidden">
      <div className="flex min-w-0 items-center gap-1.5">
        <button
          type="button"
          onClick={onOpenSheet}
          aria-label="Open navigation"
          className="grid size-7 shrink-0 place-items-center rounded-lg text-fg-muted hover:bg-selected hover:text-fg md:hidden"
        >
          <Menu className="size-4" strokeWidth={1.5} aria-hidden />
        </button>
        {sidebarCollapsed ? (
          <button
            type="button"
            onClick={onExpandSidebar}
            aria-label="Expand sidebar"
            className="hidden size-7 shrink-0 place-items-center rounded-lg text-fg-muted hover:bg-selected hover:text-fg md:grid"
          >
            <PanelLeftOpen className="size-4" strokeWidth={1.5} aria-hidden />
          </button>
        ) : null}
        {inCampaign ? <CampaignSwitcher currentId={inCampaign.id} /> : null}
      </div>

      <TitleBarStatusPill inCampaign={inCampaign} totalCampaigns={totalCampaigns} />

      <div className="flex items-center justify-end gap-1">
        {hasAssistant ? (
          <button
            type="button"
            onClick={onToggleAssistant}
            aria-label="Toggle assistant"
            aria-expanded={assistantOpen}
            aria-controls="assistant-panel"
            className={cn(
              "grid size-7 place-items-center rounded-lg text-fg-muted hover:bg-selected hover:text-fg",
              assistantOpen && "bg-selected text-fg",
            )}
          >
            <PanelRight className="size-4" strokeWidth={1.5} aria-hidden />
          </button>
        ) : null}
      </div>
    </header>
  );
}

function TitleBarStatusPill({
  inCampaign,
  totalCampaigns,
}: {
  inCampaign: { id: string; page: CampaignPage } | null;
  totalCampaigns: number | null;
}) {
  const data = useOptionalCampaignData();
  if (!inCampaign || !data) {
    return (
      <div className="inline-flex h-8 items-center gap-2 rounded-full border border-border bg-surface px-3 text-caption">
        <span className="font-medium text-fg">Kalos</span>
        {totalCampaigns != null ? (
          <>
            <span className="text-border-strong" aria-hidden>·</span>
            <span className="font-mono text-fg-muted tabular-nums">{totalCampaigns} campaigns</span>
          </>
        ) : null}
      </div>
    );
  }

  const latest = data.latest.data;
  const summary = data.campaign.data;
  const stage = latest && summary ? campaignStage(latest, summary, data.campaignId) : null;
  const busy = isJobActive(data.upload.job) || data.reanalysis.running;

  return (
    <div className="inline-flex h-8 max-w-full items-center gap-2 rounded-full border border-border bg-surface px-3 text-caption">
      <span className={cn("size-2 shrink-0 rounded-full", busy ? "animate-pulse bg-bad motion-reduce:animate-none" : "bg-fg-muted")} aria-hidden />
      <span className="font-mono whitespace-nowrap text-fg tabular-nums">
        {stage?.round != null ? `Round ${stage.round}` : "Campaign"}
      </span>
      {stage ? (
        <>
          <span className="hidden text-border-strong sm:inline" aria-hidden>·</span>
          <Link href={stage.next.href} className="hidden truncate font-medium text-fg-muted hover:text-fg sm:inline">
            {stage.next.action}
          </Link>
        </>
      ) : null}
    </div>
  );
}

function CampaignSwitcher({ currentId }: { currentId: string }) {
  const router = useRouter();
  const campaigns = useCampaigns();
  const data = useOptionalCampaignData();
  const currentName = data?.detail.data?.campaign.name ?? "Loading campaign";
  const list = (campaigns.data ?? []).slice().sort((a, b) => b.updated_at - a.updated_at);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Switch campaign (current: ${currentName})`}
        className="inline-flex h-8 max-w-[200px] items-center gap-1.5 rounded-lg px-2 text-left text-label text-fg-muted hover:bg-selected hover:text-fg data-popup-open:bg-selected data-popup-open:text-fg"
      >
        <span className="truncate font-medium text-fg">{currentName}</span>
        <ChevronsUpDown className="size-3.5 shrink-0 text-fg-muted" strokeWidth={1.5} aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="bottom" align="start" sideOffset={6} className="w-60">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Campaigns</DropdownMenuLabel>
          {campaigns.status === "error" ? <DropdownMenuItem disabled>Could not load campaigns</DropdownMenuItem> : null}
          {campaigns.status === "loading" ? <DropdownMenuItem disabled>Loading...</DropdownMenuItem> : null}
          {list.map((c) => (
            <DropdownMenuItem key={c.id} onClick={() => router.push(campaignHref(c.id))} className={cn(c.id === currentId && "font-medium text-fg")}>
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

function MobileSheet({
  open,
  onOpenChange,
  pathname,
  inCampaign,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pathname: string;
  inCampaign: { id: string; page: CampaignPage } | null;
}) {
  const section = sectionFor(pathname);
  const campaigns = useCampaigns();
  const list = (campaigns.data ?? []).slice().sort((a, b) => b.updated_at - a.updated_at).slice(0, 6);

  const closeOnNavigate = (target: EventTarget) => {
    if (target instanceof Element && target.closest("a")) onOpenChange(false);
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/25 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 md:hidden dark:bg-black/60" />
        <Dialog.Popup
          aria-label="Navigation"
          onClickCapture={(e) => closeOnNavigate(e.target)}
          className="fixed inset-y-0 left-0 z-50 flex w-[85vw] max-w-xs flex-col border-r border-border bg-surface transition-transform duration-200 data-ending-style:-translate-x-full data-starting-style:-translate-x-full md:hidden"
        >
          <div className="flex h-13 shrink-0 items-center justify-between border-b border-border pr-2 pl-4">
            <Dialog.Title className="text-heading text-fg">Kalos</Dialog.Title>
            <Dialog.Close aria-label="Close navigation" className="grid size-8 place-items-center rounded-lg text-fg-muted hover:bg-selected hover:text-fg">
              <X className="size-4" strokeWidth={1.5} aria-hidden />
            </Dialog.Close>
          </div>
          <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-3">
            <nav aria-label="Sections" className="flex flex-col gap-0.5">
              {SECTIONS.map(({ key, route, icon: Icon }) => {
                const active = !inCampaign && key === section;
                return (
                  <Link
                    key={key}
                    href={route.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex h-9 items-center gap-2 rounded-lg px-2 text-label",
                      active ? "bg-selected font-medium text-fg" : "text-fg-muted hover:bg-selected hover:text-fg",
                    )}
                  >
                    <Icon className="size-4 shrink-0" strokeWidth={1.5} aria-hidden />
                    <span>{route.label}</span>
                  </Link>
                );
              })}
            </nav>

            {inCampaign ? (
              <nav aria-label="Campaign" className="flex flex-col gap-0.5">
                <p className="px-2 pb-1 font-mono text-caption text-fg-muted">This campaign</p>
                {CAMPAIGN_TABS.map(({ key, label, icon: Icon }) => {
                  const active = inCampaign.page === key;
                  return (
                    <Link
                      key={key || "overview"}
                      href={campaignHref(inCampaign.id, key)}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex h-9 items-center gap-2 rounded-lg px-2 text-label",
                        active ? "bg-selected font-medium text-fg" : "text-fg-muted hover:bg-selected hover:text-fg",
                      )}
                    >
                      <Icon className="size-4 shrink-0" strokeWidth={1.5} aria-hidden />
                      <span>{label}</span>
                    </Link>
                  );
                })}
              </nav>
            ) : null}

            {list.length > 0 ? (
              <div className="flex flex-col gap-0.5">
                <p className="px-2 pb-1 font-mono text-caption text-fg-muted">Campaigns</p>
                {list.map((c) => (
                  <Link key={c.id} href={campaignHref(c.id)} className="flex h-9 items-center rounded-lg px-2 text-label text-fg-muted hover:bg-selected hover:text-fg">
                    <span className="truncate">{c.name}</span>
                  </Link>
                ))}
              </div>
            ) : null}
          </div>
          <div className="flex items-center justify-between border-t border-border px-4 py-2">
            <span className="text-caption text-fg-muted">Local workspace</span>
            <WorkspaceMenu side="right" />
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
