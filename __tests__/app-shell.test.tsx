// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { AnchorHTMLAttributes, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/*
 * Structure of the Resonant-modeled app frame (components/shell/app-shell.tsx):
 * landmarks, skip link, 224px collapsible sidebar with Search ⌘K trigger,
 * Primary navigation (Campaigns / Scale-up / Settings, campaign steps, recent
 * campaigns), 52px borderless titlebar with centered floating status pill and
 * inline campaign switcher, and an honest "not found" state for unknown ids.
 */

let pathname = "/";
vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
// The workspace menu calls a server action; the frame only needs its trigger.
vi.mock("@/components/shell/workspace-menu", () => ({ WorkspaceMenu: () => <button type="button">Workspace menu</button> }));

import { AppShell } from "@/components/shell/app-shell";

const ID = "cmp_0123456789abcdef0123456789abcdef";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const summary = {
  has_campaign: true,
  target: "titer_g_L",
  features: ["pH"],
  n_base: 160,
  best: 1.42,
  round: 0,
  history: [{ round: 0, best: 1.42, n_base: 160 }],
  pending: [],
  n_awaiting: 0,
  n_measured: 0,
  stage: {
    round: 1,
    current: "plan",
    started: 0,
    steps: [
      { key: "setup", state: "done", detail: "Run sheet analyzed" },
      { key: "plan", state: "current", detail: "5 recipes proposed" },
      { key: "run", state: "upcoming", detail: "" },
      { key: "record", state: "upcoming", detail: "" },
      { key: "learn", state: "upcoming", detail: "" },
    ],
  },
  next_action: { stage: "plan", action: "Review and start round 1", reason: "The model proposed 5 recipes." },
};
const meta = { id: ID, name: "CHO fed-batch", created_by: "u", created_at: 1, updated_at: 2, archived_at: null, archived: false, seeded: true, is_default: false };

let detailStatus = 200;
beforeEach(() => {
  const store = new Map<string, string>();
  const storage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
  };
  vi.stubGlobal("localStorage", storage);
  detailStatus = 200;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/campaigns") || url.includes("/api/campaigns?")) return json({ campaigns: [meta], next_cursor: null });
      if (url.endsWith(`/api/campaigns/${ID}`)) return detailStatus === 200 ? json({ campaign: meta, summary }) : json({ error: "not found", code: "not_found" }, 404);
      if (url.endsWith(`/api/campaigns/${ID}/analysis`)) return json({ has_data: true, proposals: [1, 2, 3, 4, 5] });
      if (url.includes(`/api/campaigns/${ID}/jobs`)) return json({ jobs: [] });
      return json({ error: "unexpected" }, 500);
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("app shell", () => {
  it("has a skip link to main, a banner titlebar, and a labelled sidebar", () => {
    pathname = "/";
    render(<AppShell>page</AppShell>);
    expect(screen.getByRole("link", { name: "Skip to content" }).getAttribute("href")).toBe("#main");
    expect(screen.getByRole("main").id).toBe("main");
    expect(screen.getByRole("banner")).toBeTruthy();
    expect(screen.getByRole("complementary", { name: "Sidebar" })).toBeTruthy();
    expect(screen.getByRole("navigation", { name: "Primary" })).toBeTruthy();
  });

  it("main contains its sr-only text, so an anchor jump scrolls main and never the page (titlebar stays)", () => {
    pathname = "/";
    render(<AppShell>page</AppShell>);
    const main = screen.getByRole("main");
    expect(main.className).toMatch(/\brelative\b/);
    expect(main.className).toMatch(/\boverflow-y-auto\b/);
    expect(main.closest(".h-dvh")?.className).toMatch(/\boverflow-clip\b/);
  });

  it("outside a campaign: Primary nav lists Campaigns, Scale-up, Settings and recent campaigns, with no assistant trigger", async () => {
    pathname = "/";
    render(<AppShell assistant={<p>assistant</p>}>page</AppShell>);
    const sidebar = screen.getByRole("complementary", { name: "Sidebar" });
    const nav = within(sidebar).getByRole("navigation", { name: "Primary" });

    const campaigns = within(nav).getByRole("link", { name: /Campaigns/ });
    expect(campaigns.getAttribute("href")).toBe("/");
    expect(campaigns.getAttribute("aria-current")).toBe("page");
    expect(campaigns.className).toContain("bg-selected");

    expect(within(nav).getByRole("link", { name: "Scale-up" }).getAttribute("href")).toBe("/scale-up");
    expect(within(nav).getByRole("link", { name: "Settings" }).getAttribute("href")).toBe("/settings");
    expect(within(sidebar).getByRole("button", { name: "Workspace menu" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Search and assistant" })).toBeNull();
    expect(document.querySelector('[data-slot="assistant"]')).toBeNull();

    await waitFor(() => expect(within(nav).getByRole("link", { name: /CHO fed-batch/ }).getAttribute("href")).toBe(`/campaigns/${ID}`));
  });

  it("Scale-up link is current on /scale-up, Settings on /settings", () => {
    pathname = "/scale-up";
    const { unmount } = render(<AppShell>page</AppShell>);
    const nav = screen.getByRole("navigation", { name: "Primary" });
    expect(within(nav).getByRole("link", { name: "Scale-up" }).getAttribute("aria-current")).toBe("page");
    expect(within(nav).getByRole("link", { name: /Campaigns/ }).getAttribute("aria-current")).toBeNull();
    unmount();

    pathname = "/settings/security";
    render(<AppShell>page</AppShell>);
    const settingsNav = screen.getByRole("navigation", { name: "Primary" });
    expect(within(settingsNav).getByRole("link", { name: "Settings" }).getAttribute("aria-current")).toBe("page");
  });

  it("inside a campaign: Primary nav shows campaign steps, titlebar shows switcher, and Search and assistant dialog toggles", async () => {
    pathname = `/campaigns/${ID}/predict`;
    const { unmount } = render(<AppShell assistant={<p>assistant</p>}>page</AppShell>);
    const nav = screen.getByRole("navigation", { name: "Primary" });

    expect(within(nav).getByRole("link", { name: "Overview" }).getAttribute("href")).toBe(`/campaigns/${ID}`);
    expect(within(nav).getByRole("link", { name: "Harmonize" }).getAttribute("href")).toBe(`/campaigns/${ID}/harmonize`);

    const predict = within(nav).getByRole("link", { name: /Predict/ });
    expect(predict.getAttribute("href")).toBe(`/campaigns/${ID}/predict`);
    expect(predict.getAttribute("aria-current")).toBe("page");
    expect(predict.className).toContain("bg-selected");

    expect(within(nav).getByRole("link", { name: "Validate" }).getAttribute("href")).toBe(`/campaigns/${ID}/validate`);
    expect(within(nav).getByRole("link", { name: "Report" }).getAttribute("href")).toBe(`/campaigns/${ID}/report`);
    const scaleLinks = within(nav).getAllByRole("link", { name: "Scale-up" });
    expect(scaleLinks.map((a) => a.getAttribute("href"))).toEqual(["/scale-up", `/campaigns/${ID}/scale-up`]);

    await waitFor(() => expect(screen.getByRole("button", { name: /Switch campaign \(current: CHO fed-batch\)/ })).toBeTruthy());

    expect(document.querySelector('[data-slot="assistant"]')).toBeNull();
    const toggle = screen.getByRole("button", { name: "Search and assistant" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(toggle);
    const slot = document.querySelector('[data-slot="assistant"]');
    expect(slot?.textContent).toBe("assistant");
    expect(toggle.getAttribute("aria-expanded")).toBe("true");

    fireEvent.click(toggle);
    expect(document.querySelector('[data-slot="assistant"]')).toBeNull();
    expect(toggle.getAttribute("aria-expanded")).toBe("false");

    unmount();
    render(<AppShell>page</AppShell>);
    expect(screen.queryByRole("button", { name: "Search and assistant" })).toBeNull();
    expect(document.querySelector('[data-slot="assistant"]')).toBeNull();
  });

  it("desktop sidebar can collapse and expand again", async () => {
    pathname = `/campaigns/${ID}/predict`;
    render(<AppShell>page</AppShell>);
    await waitFor(() => expect(screen.getByRole("button", { name: /Switch campaign \(current: CHO fed-batch\)/ })).toBeTruthy());
    expect(screen.getByRole("complementary", { name: "Sidebar" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Collapse sidebar" }));
    expect(screen.queryByRole("complementary", { name: "Sidebar" })).toBeNull();
    expect(screen.getByRole("button", { name: "Expand sidebar" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Expand sidebar" }));
    expect(screen.getByRole("complementary", { name: "Sidebar" })).toBeTruthy();
  });

  it("an unknown campaign id reads as not found, not as an engine outage, and hides the page", async () => {
    pathname = `/campaigns/${ID}`;
    detailStatus = 404;
    render(<AppShell>secret page</AppShell>);
    await waitFor(() => expect(screen.getByText("Campaign not found")).toBeTruthy());
    expect(screen.queryByText("secret page")).toBeNull();
    expect(screen.queryByText(/Could not reach the analysis service/)).toBeNull();
  });
});
