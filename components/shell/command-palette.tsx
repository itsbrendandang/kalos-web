"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Dialog } from "@base-ui/react/dialog";
import { Search } from "lucide-react";
import { useCampaigns } from "@/hooks/use-engine";
import { setThemePreference } from "@/hooks/use-theme";
import { CAMPAIGN_PAGE_LABEL, HOME_ROUTE, SCALE_UP_ROUTE, SETTINGS_ROUTE, TWIN_ROUTE, campaignHref, type CampaignPage } from "@/lib/routes";

type Command = { id: string; label: string; hint: string; run: () => void };

const CAMPAIGN_PAGES: CampaignPage[] = ["", "harmonize", "predict", "validate", "report", "scale-up"];

/**
 * The command palette (Cmd/Ctrl-K): the existing destinations and the theme
 * switch, filtered by typing. Navigation only; it asks the engine nothing.
 */
export function CommandPalette({ open, onOpenChange, campaignId }: { open: boolean; onOpenChange: (open: boolean) => void; campaignId: string | null }) {
  const router = useRouter();
  const campaigns = useCampaigns();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onOpenChange]);

  const commands = useMemo<Command[]>(() => {
    const go = (href: string) => () => router.push(href);
    const here: Command[] = campaignId
      ? CAMPAIGN_PAGES.map((p) => ({ id: `here-${p}`, label: CAMPAIGN_PAGE_LABEL[p], hint: "This campaign", run: go(campaignHref(campaignId, p)) }))
      : [];
    const places: Command[] = [
      { id: "home", label: HOME_ROUTE.label, hint: "Go to", run: go(HOME_ROUTE.href) },
      { id: "new", label: "New campaign", hint: "Go to", run: go("/?new=1") },
      { id: "scale", label: SCALE_UP_ROUTE.label, hint: "Go to", run: go(SCALE_UP_ROUTE.href) },
      { id: "twin", label: TWIN_ROUTE.label, hint: "Go to", run: go(TWIN_ROUTE.href) },
      { id: "settings", label: SETTINGS_ROUTE.label, hint: "Go to", run: go(SETTINGS_ROUTE.href) },
      { id: "security", label: "Security", hint: "Settings", run: go("/settings/security") },
      { id: "members", label: "Members", hint: "Settings", run: go("/settings/organization") },
    ];
    const list: Command[] = (campaigns.data ?? []).map((c) => ({ id: `c-${c.id}`, label: c.name, hint: "Campaign", run: go(campaignHref(c.id)) }));
    const theme: Command[] = [
      { id: "t-light", label: "Light theme", hint: "Appearance", run: () => setThemePreference("light") },
      { id: "t-dark", label: "Dark theme", hint: "Appearance", run: () => setThemePreference("dark") },
      { id: "t-system", label: "Match the system theme", hint: "Appearance", run: () => setThemePreference("system") },
    ];
    return [...here, ...places, ...list, ...theme];
  }, [campaignId, campaigns.data, router]);

  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = commands.filter((c) => words.every((w) => `${c.label} ${c.hint}`.toLowerCase().includes(w)));
  const index = Math.min(active, Math.max(0, shown.length - 1));

  function choose(c: Command | undefined) {
    if (!c) return;
    onOpenChange(false);
    c.run();
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setQuery("");
          setActive(0);
        }
        onOpenChange(next);
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-black/30 dark:bg-black/60" />
        <Dialog.Popup
          aria-label="Command palette"
          className="fixed top-[12vh] left-1/2 z-50 flex max-h-[70vh] w-[min(560px,calc(100vw-24px))] -translate-x-1/2 flex-col overflow-hidden rounded-xl border border-edge bg-surface"
        >
          <Dialog.Title className="sr-only">Command palette</Dialog.Title>
          <div className="flex items-center gap-2.5 border-b border-edge px-3.5">
            <Search className="size-4 shrink-0 text-fg-muted" aria-hidden />
            <input
              autoFocus
              data-composer-input
              role="combobox"
              aria-expanded
              aria-controls="command-palette-list"
              aria-activedescendant={shown[index] ? `cmd-${shown[index].id}` : undefined}
              aria-label="Go to a page or campaign"
              placeholder="Go to a page or campaign"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                  e.preventDefault();
                  const next = (index + (e.key === "ArrowDown" ? 1 : -1) + shown.length) % Math.max(1, shown.length);
                  setActive(next);
                  listRef.current?.children[next]?.scrollIntoView({ block: "nearest" });
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  choose(shown[index]);
                }
              }}
              className="h-11 min-w-0 flex-1 bg-transparent text-body text-fg outline-none placeholder:text-fg-muted"
            />
            <span className="k-kbd">esc</span>
          </div>
          <ul ref={listRef} id="command-palette-list" role="listbox" aria-label="Destinations" className="min-h-0 flex-1 overflow-y-auto p-1.5">
            {shown.map((c, i) => (
              <li key={c.id} id={`cmd-${c.id}`} role="option" aria-selected={i === index}>
                <button type="button" tabIndex={-1} data-active={i === index} onMouseMove={() => setActive(i)} onClick={() => choose(c)} className="k-palette-item">
                  <span className="min-w-0 flex-1 truncate text-label">{c.label}</span>
                  <span className="shrink-0 text-caption text-fg-muted">{c.hint}</span>
                </button>
              </li>
            ))}
            {shown.length === 0 ? <li className="px-2.5 py-6 text-center text-body text-fg-muted">No page or campaign matches.</li> : null}
          </ul>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
