# Kalos web design system

Monochrome light first with Resonant cool-slate dark mode: a pure white canvas, subtle `#fafafa` surfaces, hairline rules, monochrome ink primary actions, Insights KPI cards, big clear numbers, plain-language verdicts first, and method details one click down.
Every value below is quoted from `app/globals.css`, which is the single source of truth.
If this file and the CSS disagree, the CSS wins.

## Token architecture

- Tokens live only in `app/globals.css`.
  Components never hard-code a color, and never read a token that is not defined there.
- `:root` holds the light values and `.dark` overrides them.
  Dark mode is a `dark` class on `<html>`, set before first paint by the inline script in `app/layout.tsx` and changed through `hooks/use-theme.ts`.
  It does not follow the OS media query directly, so every `dark:` utility follows the in-app choice (Light, Dark or System, set in Settings or the workspace menu).
- `@theme inline` maps each token to a Tailwind utility (`bg-surface`, `bg-selected`, `bg-ink`, `text-ink-fg`, `text-fg-muted`, `border-border`, `bg-accent`, `text-good`, `bg-chart-3`).
  The same block sets `--font-serif`, `--font-sans`, and `--font-mono`.
- A second `@theme` block defines the type roles and zeroes the rest of the shadow scale.
- `__tests__/contrast.test.ts` parses `app/globals.css` and checks WCAG contrast for every text and UI pair in both themes.
  Keep values as `oklch()` literals or `var()` references, and keep braces out of comments inside the token blocks.
- Fonts are **Newsreader** (display headings via `font-serif`), **IBM Plex Sans** (UI, body, and tabular numbers), and **IBM Plex Mono** (code-like identifiers only), self-hosted from `app/fonts/` with `next/font/local`.
  All three are SIL OFL 1.1; see `app/fonts/NEWSREADER-LICENSE.txt` and `app/fonts/IBMPLEX-LICENSE.txt`.
  `__tests__/self-hosted-fonts.test.ts` fails the build on any `next/font/google` use.

## Neutrals

Monochrome pure greys in light mode (`#ffffff` / `#fafafa` / `#0a0a0a`) and Resonant cool slate in dark mode (`hue 256`).

| Token | Light | Dark | Role |
| --- | --- | --- | --- |
| `--bg` | `oklch(1 0 0)` | `oklch(0.215 0.013 256)` | Main canvas and titlebar |
| `--surface` | `oklch(0.985 0 0)` | `oklch(0.238 0.014 256)` | Sidebar, KPI cards, panels, popovers |
| `--subtle` | `oklch(0.965 0 0)` | `oklch(0.272 0.016 256)` | Quiet fills: hover, table header |
| `--selected` | `oklch(0.935 0 0)` | `oklch(0.305 0.017 256)` | Selected sidebar row and active tab |
| `--border` | `oklch(0.925 0 0)` | `oklch(0.32 0.015 256)` | Hairline rules and card borders |
| `--border-strong` | `oklch(0.855 0 0)` | `oklch(0.41 0.016 256)` | Emphasized dividers, hovered controls |
| `--border-input` | `oklch(0.57 0 0)` | `oklch(0.64 0.014 256)` | Control boundaries (3:1 on every surface) |
| `--fg` | `oklch(0.145 0 0)` | `oklch(0.968 0.004 256)` | Primary text |
| `--fg-muted` | `oklch(0.45 0 0)` | `oklch(0.79 0.012 256)` | Secondary text (passes 4.5:1 on every surface, `--selected` included) |

## Ink

Pitch monochrome ink (`#0a0a0a` in light mode, crisp cool-white in dark mode) used for primary buttons (`bg-ink text-ink-fg`), focus rings, and measured marks.
It is never status.

| Token | Light | Dark |
| --- | --- | --- |
| `--ink` | `oklch(0.145 0 0)` | `oklch(0.968 0.004 256)` |
| `--ink-fg` | `oklch(1 0 0)` | `oklch(0.215 0.013 256)` |

`--ink-fg` on `--ink` clears 4.5:1 and `--ink` clears 3:1 on `--bg` and `--surface` (`__tests__/contrast.test.ts`).

## Elevation

None. Nothing casts a shadow: not cards, not menus, popovers, dialogs or the mobile sheet.
The look is flat and quiet: separation comes from the step between the archival canvas and white surfaces, hairline borders, whitespace, and subtle tactile texture (`.canvas-grain` at 2.5% opacity and `.plot-dot-grid` inside chart viewports).
Overlays are white surfaces with a hairline border (dialogs also dim the page behind them).

## Accent

Clinical calibration blue, used for the primary action, links, focus, and the model's proposal.
It is never used for status.

| Token | Light | Dark |
| --- | --- | --- |
| `--accent` | `oklch(0.47 0.134 250)` | `oklch(0.73 0.13 245)` |
| `--accent-hover` | `oklch(0.41 0.115 250)` | `oklch(0.79 0.11 245)` |
| `--accent-soft` | `oklch(0.955 0.02 250)` | `oklch(0.27 0.05 245)` |
| `--accent-fg` | `oklch(1 0 0)` | `oklch(0.145 0.015 250)` |
| `--ring` | `var(--accent)` | `var(--accent)` |

In dark mode the accent is a light fill on a dark page, so the label on it (`--accent-fg`) is dark ink.
There is one focus ring everywhere: `:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; }`.

## Status

State only, never a chart series, and always paired with a word or an icon, never color alone.
Warn and bad surfaces are for things the user must act on.

| Token | Light | Dark |
| --- | --- | --- |
| `--good` / `--good-soft` | `oklch(0.48 0.12 155)` / `oklch(0.955 0.032 155)` | `oklch(0.76 0.13 155)` / `oklch(0.26 0.045 155)` |
| `--warn` / `--warn-soft` | `oklch(0.48 0.13 42)` / `oklch(0.955 0.024 45)` | `oklch(0.76 0.125 45)` / `oklch(0.27 0.045 45)` |
| `--bad` / `--bad-soft` | `oklch(0.49 0.17 25)` / `oklch(0.955 0.022 25)` | `oklch(0.73 0.15 25)` / `oklch(0.27 0.055 25)` |

## Chart tokens

| Token | Light | Dark | Role |
| --- | --- | --- | --- |
| `--chart-1` | `oklch(0.53 0.13 245)` | `oklch(0.68 0.13 245)` | Category 1 (blue) |
| `--chart-2` | `oklch(0.64 0.14 65)` | `oklch(0.78 0.14 75)` | Category 2 (orange) |
| `--chart-3` | `oklch(0.6 0.12 165)` | `oklch(0.72 0.12 165)` | Category 3 (bluish green) |
| `--chart-4` | `oklch(0.6 0.17 42)` | `oklch(0.7 0.15 42)` | Category 4 (vermillion) |
| `--chart-5` | `oklch(0.6 0.11 235)` | `oklch(0.8 0.1 235)` | Category 5 (sky blue) |
| `--chart-6` | `oklch(0.58 0.14 345)` | `oklch(0.75 0.12 345)` | Category 6 (reddish purple) |
| `--chart-seq-1` | `oklch(0.92 0.024 250)` | `oklch(0.28 0.045 245)` | Lowest magnitude step |
| `--chart-seq-2` | `oklch(0.81 0.062 250)` | `oklch(0.41 0.085 245)` | |
| `--chart-seq-3` | `oklch(0.67 0.11 250)` | `oklch(0.55 0.115 245)` | |
| `--chart-seq-4` | `oklch(0.52 0.138 250)` | `oklch(0.7 0.125 245)` | |
| `--chart-seq-5` | `oklch(0.38 0.105 250)` | `oklch(0.85 0.075 245)` | Highest magnitude step |
| `--chart-band` | `oklch(0.47 0.148 250 / 0.13)` | `oklch(0.73 0.13 245 / 0.18)` | Uncertainty band fill |
| `--chart-reference` | `var(--fg-muted)` | same | Best-so-far and baseline lines, dashed |
| `--chart-predicted` | `var(--accent)` | same | Predicted values |
| `--chart-measured` | `var(--fg)` | same | Measured values |
| `--chart-grid` | `var(--border)` | same | Grid lines, kept muted |

### The data-color rule

Two families, two jobs, never swapped.

- **Sequential (`--chart-seq-1..5`)** is for ordered magnitude: heatmaps, the plate grid, any value that runs from less to more.
  Lightness reverses in dark mode so the highest value is always the most visible step against the page.
  `__tests__/contrast.test.ts` checks that the ramp gets more visible as values rise.
- **Categorical (`--chart-1..6`)** is for unordered series, in Okabe-Ito order, darkened until each mark clears 3:1 on the plot surface.
  Color alone cannot carry meaning in greyscale, so categorical series also need a direct label or a dash pattern.

Single-series charts use one accent color.
Predicted is `--chart-predicted`, measured is `--chart-measured`, and the two are never drawn as the same mark.

## Type roles

Newsreader (`font-serif`) for `text-display` editorial headings; IBM Plex Sans for UI, body text, and numbers.
Numbers use `tabular-nums` (IBM Plex Sans has true tabular figures), not mono.
IBM Plex Mono, through `font-mono text-code`, is for code-like values only: ids and column keys.

| Role | Size / line height | Weight | Letter spacing |
| --- | --- | --- | --- |
| `text-display` | 34 / 40 | 500 | -0.025em |
| `text-title` | 22 / 28 | 600 | -0.02em |
| `text-heading` | 16 / 24 | 600 | none |
| `text-body` | 14 / 22 | 400 | none |
| `text-label` | 13 / 18 | 500 | none |
| `text-caption` | 12 / 16 | 400 | none |
| `text-metric` | 36 / 40 | 600 | -0.02em |
| `text-code` | 13 / 18 | regular | none |

Use these roles, not arbitrary `text-[Npx]` values.
Text hierarchy comes from the role and from `--fg-muted`, never from opacity.

## Numbers and charts

Binding spec: `VIZ_SPEC.md` (viz-research, kept outside the repo at `~/.kalos-dev/VIZ_SPEC.md`). In short:

- Every number goes through `lib/num.ts` (`formatValue`, `formatCorr`, `formatDelta`, `formatSetting`, `formatVolume`, ...)
  or the `<Num>` / `<NumState>` / `<Delta>` primitives in `components/viz/num.tsx`. Precision comes from the
  engine-reported uncertainty (PDG rounding rule); without one a target value gets 3 significant figures. Minus is
  U+2212. `toFixed`/`toLocaleString` are banned in `components/` and `app/` by `design-guards.test.ts`.
- Missing and declined values have one rendering each: `n/a`, `Not scored` + engine reason, `Refused` + reasons and
  what would fix it, `Awaiting result`, or nothing (field absent). Never 0, a dash or a blank.
- Coverage is printed only from an engine field (`conformal_coverage` is 90% today; `ci95` fields are 95%). Typing
  `90%`/`95%` in a component fails the design guards.
- Measured outranks predicted in every channel: filled ink vs hollow accent, solid vs dashed, 600 vs 400 weight,
  only a measured value may use `text-metric`, measured listed first. Reference lines are dotted; dashes mean
  prediction. Deltas name their baseline and are never colored by sign. Explore/Exploit is a word, not a color.
- Every number on a hero tile, table row or chart mark can open its source (`lib/source.ts`, `SourceButton`).
- Charts are visx SVG in `components/viz/charts/*` with pure adapters and `describe*()` functions in `lib/viz-data/*`,
  wrapped in `ChartFrame` (designed non-ready states, stale banner, Data table, source footer). Colors are CSS
  variables only. recharts was removed.

## App frame

- The frame (`components/shell/app-shell.tsx`, modeled after `tohmsc/resonant-community`):
  - **Collapsible 224px (`w-56`) Sidebar** (`Sidebar` complementary, `bg-surface` with a hairline right border):
    - Top header (`h-13`, 52px): Kalos radial dot-matrix emblem + `"Kalos"` wordmark and collapse button (`Collapse sidebar`).
    - Inline `Search ⌘K` button (`Search and assistant`) when inside a campaign.
    - Scrollable `Primary` navigation: global sections (`Campaigns`, `Scale-up`, `Settings` with mono campaign count), `This campaign` workflow steps (`Overview`, `Harmonize`, `Predict`, `Validate`, `Report`, `Scale-up` with live spinners and mono proposal count), and recent `Campaigns` list with `+` link.
    - Footer: workspace identity + `<WorkspaceMenu side="right" />` (theme, security, members, sign out).
  - **Borderless 52px (`h-13`) Titlebar** (`banner` landmark sitting directly on `--bg`):
    - Left: mobile menu toggle (`md:hidden`), `Expand sidebar` button (when collapsed), and inline `CampaignSwitcher` dropdown inside a campaign.
    - Center: Resonant floating rounded-full status pill showing live indicator dot, `Round N`, and compact next-action link.
    - Right: quiet assistant toggle icon (`Toggle assistant`) inside `/campaigns/[id]`.
  - **The page**, centered at `max-w-[1160px]` inside `<main>` with scroll containment. On mobile (`< md`), navigation moves into `MobileSheet`.
  - **Search / Assistant dialog (`⌘K`)**: `AppShell`'s `assistant` prop renders a flat centered dialog (`rounded-xl border border-border bg-surface max-w-xl`, zero shadows or blur) inside `/campaigns/[id]`. `components/shell/assistant-panel.tsx` fills it with an `<aside aria-label="Assistant">` containing a close action, the engine guide's next step (`GET /api/assist/next`), round review, and record search (`GET /api/campaigns/{id}/search`).
- Every engine number on a campaign surface carries a quiet `SourceLine` (`components/kit/source-line.tsx`):
  dataset, time, engine version, provenance hash; missing parts read n/a.
- Long engine work uses `JobProgress` (engine-reported stages, for upload jobs) or `ElapsedProgress` (a timer and an
  honest note, for synchronous calls with no stage reporting). Never a fake percentage.

## Layout

- 4px / 8px grid (`max-w-[1160px]` content stage in `components/shell/app-shell.tsx`), putting Insights KPI cards (`EvidenceRow`) and full-width scientific figures (`BestSoFarChart`, `ParityPlot`, `OutcomeDistribution`) first.
  Page padding is 32px horizontal/vertical on desktop (`md:px-8 md:py-8`) and 16px/24px on mobile (`px-4 py-6`).
- **Cards, Insights tiles & Chart viewports**: `CANVAS_CARD` in `components/ui/card.tsx`, `EvidenceRow` KPI tiles, and `ChartFrame`'s plot viewport use `rounded-xl border border-border bg-surface` (12px radius matching Resonant `.set-card`, zero shadow, zero `rounded-2xl`). Home's `CampaignList` uses Resonant-style hover-highlighted rows (`rounded-lg px-3 py-3 hover:bg-surface`).
- **Semantic spacing tokens** (`@theme`, used for surfaces whose padding is part
  of the design language, not an accident): `--spacing-inset` 24px (an open
  `Card`), `--spacing-panel` 24px (a bordered surface), `--spacing-stack` 16px
  (the gap between stacked blocks), `--spacing-tight` 16px (a callout or tile).
  Tailwind v4 exposes them as `p-inset` / `p-panel` / `gap-stack` / `p-tight`.
  `Card` takes a typed `padding` prop (`inset` | `panel` | `none`) so a surface
  sets its padding by name rather than restacking utilities. The raw 8px grid
  (`p-4`, `gap-2`) stays for one-off spacing.
- **Icons**: Lucide icons use a single uniform `strokeWidth={1.5}` and are omitted from text buttons (reserved for icon-only toggles, disclosures, and status tone marks).
- **Tone marks are `size-4`** everywhere (`Callout`, `Verdict`), so status icons
  align across a page.
- Numbers are `tabular-nums`; no `font-mono` for figures (mono is for ids only).
- Type sizes come from the role tokens (`text-heading`, `text-caption`, ...), not
  arbitrary `text-[Npx]`.
  `design-guards.test.ts` holds a burn-down ceiling on `text-[Npx]`, `uppercase`, `rounded-2xl` (ceiling 0),
  and the `shadow-{sm..xl}` scale: each count may only decrease, so
  a new violation fails the build.  Lower the ceiling as uses are removed.
- Radius: `rounded-lg` (8px) for controls, inputs, and feed rows; `rounded-xl` (12px) for cards, KPI tiles, and dialogs (no `rounded-2xl`).
- Elevation: none (see Elevation). The shadow scale is set to `none` in `@theme`, rather than banned with `!important`, which would also kill `ring-*` focus rings.
  `design-guards.test.ts` holds `rounded-2xl` to 0 and fails on any shadow utility or `box-shadow`.
- Prefer hairline rules inside a card over nested boxes; never put a card inside a card.
- Tables use right-aligned numerics with `tabular-nums`, 40px rows and a sticky header.
- No horizontal page scroll at 390px.
  Tables scroll inside their own container.
- No colored side-stripe borders: never `border-l-*` or `border-r-*` accents on callouts, verdicts, alerts or cards.
  Tone is a small status icon on a tinted or neutral surface with an even hairline border, or none.
  `__tests__/design-guards.test.ts` fails the build on `border-l-[2-9]`, `border-l-[Npx]` and the `border-r` equivalents in `app/` and `components/`.

## Honesty rules that are visual

- One `Callout` per screen (`components/kit/callout.tsx`).
  Merge stacked caveats into one verdict sentence and put the rest behind a `Disclosure`.
- Warn and bad surfaces are only for things the user must act on.
  Information is a plain sentence, not a tinted slab.
- No opacity-dimmed text.
  Use `--fg-muted`, which is contrast-checked.
- No uppercase identifiers or units.
  Column names and units such as `pH` or `osmolality_mOsm` appear exactly as in the sheet.
- Never show raw engine strings in prose.
  Say it in plain words and keep the raw values in a disclosure.
- Demo or illustrative content carries a visible "Example data" badge (`ExampleBadge` in `components/ui/badge.tsx`).
- Never rely on color alone for state: pair it with a word or an icon.

## Dark mode

- Every token has a dark value in `.dark`.
- Surfaces step up in lightness from `--bg` to `--surface` to `--subtle` to `--selected`, with hairline borders doing the separation; there are no shadows.
- Status colors are lightened, and soft fills darkened, so each text and fill pair still passes contrast.
- Sequential ramps reverse lightness, as described above.

## Compatibility aliases (removed)

The older token names (`--card`, `--muted`, `--blue*`, `--green*`, `--amber*`, `--red`, `--series-*`, `font-head`)
were deleted from `app/globals.css` in the engine-aligned redesign (`docs/REDESIGN.md`) once nothing read them.
`design-guards.test.ts` keeps a ceiling of 0 on new reads. Canonical names: `bg-surface`, `text-fg-muted`,
`--accent*`, `text-heading`. The shadcn slot names (`--color-primary`, `--color-popover`, ...) stay, mapped onto
Kalos tokens, so registry components resolve.

Replaced the earlier blue and Satoshi system in October 2026.
