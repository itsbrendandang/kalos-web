# Kalos web design system

Warm, editorial, technical and restrained: a warm paper canvas, charcoal ink, hairline rules, numbers in a tabular mono, plain-language verdicts first and method details one click down.
The app is a workspace, not a dashboard: a nav rail, a campaign sidebar, one dominant plot or table, a detail inspector and a runs panel.
Every value below is quoted from `app/globals.css`, which is the single source of truth for color.
If this file and the CSS disagree, the CSS wins.

The palette, the region layout and the charcoal-fill navigation come from agent-test (MIT license, copyright team GLHF contributors).
Kalos copies token values and layout ideas only, not its code, mascots or app logic; `app/design/README.md` records the attribution and the two places Kalos departs from it.

## Token architecture

- Color tokens live only in `app/globals.css`.
  Components never hard-code a color, and never read a token that is not defined there.
- Everything that is not a color lives in `app/design/` (typography, layout, controls, navigation, tables, charts, inspector, motion, and `chart.ts` for SVG code); `app/globals.css` imports those files. See `app/design/README.md`.
- `:root` holds the light values and `.dark` overrides them.
  Dark mode is a `dark` class on `<html>`, set before first paint by the inline script in `app/layout.tsx` and changed through `hooks/use-theme.ts`.
- `@theme inline` maps each token to a Tailwind utility (`bg-surface`, `bg-nav`, `bg-hover`, `border-edge`, `border-line`, `bg-ink`, `text-ink-fg`, `bg-brand`, `text-fg-muted`, `text-good`, `bg-chart-3`) and sets `--font-sans`, `--font-mono` and `--font-display`.
- `__tests__/contrast.test.ts` parses `app/globals.css` and checks WCAG contrast for every text and UI pair in both themes.
  Keep values as `oklch()` literals or `var()` references, and keep braces out of comments inside the token blocks.
- Fonts are Geist (UI and text), Geist Mono (numbers, ids, timestamps, code) and Bricolage Grotesque (the wordmark and `text-display` headings only), self-hosted from `app/fonts/` with `next/font/local`.
  All three are SIL OFL 1.1, see `app/fonts/GEIST-LICENSE.txt` and `app/fonts/BRICOLAGE-LICENSE.txt`.
  `__tests__/self-hosted-fonts.test.ts` pins the files to their upstream blobs and fails on any `next/font/google` use.

## Neutrals

| Token | Light | Dark | Role |
| --- | --- | --- | --- |
| `--bg` | `oklch(0.9758 0.0054 95.1)` | `oklch(0.2393 0.0058 91.6)` | Canvas: the workspace and the inspector |
| `--nav` | `oklch(0.9512 0.008 98.88)` | `oklch(0.2637 0.0092 97.69)` | The nav rail and the campaign sidebar |
| `--surface` | `oklch(0.9913 0.0029 84.56)` | `oklch(0.2843 0.009 97.66)` | Inputs, popovers, dialogs, the command palette |
| `--hover` | `oklch(0.9273 0.0109 95.17)` | `oklch(0.3387 0.0153 101.96)` | Hover fill, the selected table row (`--selected`) |
| `--edge` | `oklch(0.8938 0.011 95.18)` | `oklch(0.438 0.0179 94.43)` | Region and panel edges (`--border`) |
| `--line` | `oklch(0.9276 0.0096 93.57)` | `oklch(0.3788 0.017 93.22)` | Hairline between rows inside a region |
| `--edge-strong` | `oklch(0.6291 0.0089 98.96)` | `oklch(0.6537 0.0255 90.83)` | Axis lines, the hovered resize handle |
| `--border-input` | `oklch(0.58 0.009 99)` | `oklch(0.6537 0.0255 90.83)` | Control boundaries, 3:1 on every surface |
| `--fg` | `oklch(0.2592 0.0055 106.78)` | `oklch(0.9517 0.0137 92.98)` | Primary text |
| `--fg-muted` | `oklch(0.5058 0.0094 99.02)` | `oklch(0.798 0.0185 92.72)` | Secondary text, 4.5:1 on every surface |

## Ink and brand

| Token | Light | Dark | Role |
| --- | --- | --- | --- |
| `--ink` | `var(--fg)` | `same as light` | Primary button fill, the active rail item |
| `--ink-fg` | `var(--surface)` | `var(--bg)` | Text on ink |
| `--brand` | `oklch(0.916 0.1213 110.6)` | `oklch(0.3948 0.0567 115.37)` | Muted yellow-green fill behind `--fg` text only: the current sidebar row, `.k-mark` |
| `--focus` | `var(--ink)` | `oklch(0.916 0.1213 110.6)` | Focus ring |

The primary action is ink. There is one highlight, `--brand`, and it is only ever a fill behind charcoal text; it is never text, a border or a chart series.
There is no indigo or violet anywhere. `--accent` is kept as an alias of `--ink` so older components resolve.

## Elevation and radius

No shadows on regions, panels or cards: the Tailwind shadow scale is zeroed in `app/design/layout.css`.
Separation is the step between `--nav` and `--bg`, hairline edges and whitespace.
Radii are 8px for controls (`--radius-control`), 12px for panels (`--radius-panel`) and 4px for small marks (`--radius-small`).

## Status

State only, never a chart series, always paired with a word or an icon.

| Token | Light | Dark | Role |
| --- | --- | --- | --- |
| `--good` | `oklch(0.429 0.0993 155.57)` | `oklch(0.8452 0.0925 157.74)` | Text and icon |
| `--good-soft` | `oklch(0.929 0.0477 160.46)` | `oklch(0.3314 0.0466 156.94)` | Fill behind it |
| `--warn` | `oklch(0.4408 0.1022 61.22)` | `oklch(0.8669 0.0905 77.03)` | Text and icon |
| `--warn-soft` | `oklch(0.9294 0.0584 75.36)` | `oklch(0.343 0.0453 73.3)` | Fill behind it |
| `--bad` | `oklch(0.4443 0.1692 27.7)` | `oklch(0.8208 0.1006 19.45)` | Text and icon |
| `--bad-soft` | `oklch(0.925 0.038 18)` | `oklch(0.3267 0.0448 19.77)` | Fill behind it |
| `--info` | `oklch(0.4276 0.1197 256.82)` | `oklch(0.8396 0.0798 259.62)` | Text and icon |
| `--info-soft` | `oklch(0.9297 0.0282 256.49)` | `oklch(0.3443 0.0484 255.86)` | Fill behind it |
| `--neutral` | `oklch(0.4341 0.0117 72.51)` | `oklch(0.8431 0.0202 87.53)` | Text and icon |
| `--neutral-soft` | `oklch(0.9248 0.0125 91.52)` | `oklch(0.345 0.0141 89.87)` | Fill behind it |

> The sections from here down predate the warm system and have not all been re-verified against it; where they name a value, `app/globals.css` and `app/design/` win.

## Chart tokens

| Token | Light | Dark | Role |
| --- | --- | --- | --- |
| `--chart-1` | `oklch(0.53 0.13 245)` | `oklch(0.68 0.13 245)` | Category 1 (blue) |
| `--chart-2` | `oklch(0.64 0.14 65)` | `oklch(0.78 0.14 75)` | Category 2 (orange) |
| `--chart-3` | `oklch(0.6 0.12 165)` | `oklch(0.72 0.12 165)` | Category 3 (bluish green) |
| `--chart-4` | `oklch(0.6 0.17 42)` | `oklch(0.7 0.15 42)` | Category 4 (vermillion) |
| `--chart-5` | `oklch(0.6 0.11 235)` | `oklch(0.8 0.1 235)` | Category 5 (sky blue) |
| `--chart-6` | `oklch(0.58 0.14 345)` | `oklch(0.75 0.12 345)` | Category 6 (reddish purple) |
| `--chart-seq-1` | `oklch(0.93 0.03 285)` | `oklch(0.3 0.05 285)` | Lowest magnitude step |
| `--chart-seq-2` | `oklch(0.82 0.07 285)` | `oklch(0.42 0.09 285)` | |
| `--chart-seq-3` | `oklch(0.68 0.12 285)` | `oklch(0.56 0.12 285)` | |
| `--chart-seq-4` | `oklch(0.53 0.15 285)` | `oklch(0.7 0.12 285)` | |
| `--chart-seq-5` | `oklch(0.38 0.14 285)` | `oklch(0.86 0.07 285)` | Highest magnitude step |
| `--chart-band` | `oklch(0.48 0.16 285 / 0.14)` | `oklch(0.72 0.13 285 / 0.2)` | Uncertainty band fill |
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

Geist for text and numbers.
Numbers use `tabular-nums` (Geist has true tabular figures), not mono.
Geist Mono, through `font-mono text-code`, is for code-like values only: ids and column keys.

| Role | Size / line height | Weight | Letter spacing |
| --- | --- | --- | --- |
| `text-display` | 32 / 38 | 600 | -0.015em |
| `text-title` | 22 / 28 | 600 | -0.01em |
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

`components/shell/app-shell.tsx`. Region sizes are variables in `app/design/layout.css`.

| Region | Size | Behavior |
| --- | --- | --- |
| Nav rail | 56px (`--rail-w`) | Sections, search and settings. The current item is an ink fill. Under 768px it becomes the top bar. |
| Campaign sidebar | 232px default, 200 to 260px | Campaign switcher and the round's steps. The current row is a `--brand` fill. Collapsible and resizable; a drawer under 1024px. |
| Workspace | the rest | One dominant plot or table per page, scrolled independently. |
| Inspector | 340px default, 300 to 380px | Selection and Guide tabs. Collapsible and resizable; beside the workspace from 1200px, a drawer below. |
| Runs panel | 220px default | The campaign's started runs, collapsible and resizable, with a sticky header and CSV export. |
| Region header | 48px (`--header-h`) | Every region starts with the same row. |

Open or collapsed state and the widths persist in `localStorage` under `kalos.shell.*` (`components/shell/use-layout-pref.ts`).
The command palette (`Cmd/Ctrl+K`, `components/shell/command-palette.tsx`) goes to any page, campaign or theme.
`/dev/gallery` shows the tokens, type, controls, table, chart marks and states on the real CSS; it returns 404 in production builds.

## Layout

- 8px grid.
- Content max width is 1120px (`max-w-[1120px]` in `components/shell/app-shell.tsx`), with full width allowed for tables and charts.
  Page padding is 32px on desktop and 16px on mobile.
- **Semantic spacing tokens** (`@theme`, used for surfaces whose padding is part
  of the design language, not an accident): `--spacing-inset` 24px (an open
  `Card`), `--spacing-panel` 20px (a bordered surface), `--spacing-stack` 16px
  (the gap between stacked blocks), `--spacing-tight` 14px (a callout or tile).
  Tailwind v4 exposes them as `p-inset` / `p-panel` / `gap-stack` / `p-tight`.
  `Card` takes a typed `padding` prop (`inset` | `panel` | `none`) so a surface
  sets its padding by name rather than restacking utilities. The raw 8px grid
  (`p-4`, `gap-2`) stays for one-off spacing.
- **One card recipe**: `CANVAS_CARD` in `components/ui/card.tsx`
  (`rounded-2xl` + `border-border` + `bg-surface`, no shadow), with `p-panel`
  for padding. `Card` (bordered), `ChartFrame` in `components/viz/frame.tsx`
  (unless `bare`), `kit/section.tsx`'s `Panel` (`<Card bordered padding="panel">`),
  `NextCard`, the Overview evidence row and activity rows, and the Predict
  proposal cards (`RecommendationCards`; the compared card swaps its border to
  `border-accent`) all use it. Do not hand-roll another card; a card never
  sits inside a card (pass `bare` to a chart inside one).
  Boxes inside a page or a card (callouts, tables, job progress, gate panels)
  stay `rounded-xl` with a hairline.
- **Tone marks are `size-4`** everywhere (`Callout`, `Verdict`), so status icons
  align across a page.
- Numbers are `tabular-nums`; no `font-mono` for figures (mono is for ids only).
- Type sizes come from the role tokens (`text-heading`, `text-caption`, ...), not
  arbitrary `text-[Npx]`.
  `design-guards.test.ts` holds a burn-down ceiling on `text-[Npx]`, `uppercase`
  and the `shadow-{sm..xl}` scale: each count may only decrease, so
  a new violation fails the build.  Lower the ceiling as uses are removed.
  `rounded-2xl` has a fixed ceiling equal to the sanctioned cards on the canvas (see Radius).
- Radius: `rounded-lg` (8px) for controls, `rounded-xl` (12px) for panels and boxes inside a page,
  `rounded-2xl` (16px) only for a **card on the canvas**: a top-level `bg-surface` card with `border-border`.
  Tailwind's defaults are not overridden.
  Pills (`rounded-full`) only for the top bar's section navigation and for status badges.
- Elevation: none (see Elevation). The shadow scale is set to `none` in `@theme`, rather than banned with `!important`, which would also kill `ring-*` focus rings.
  `design-guards.test.ts` holds `rounded-2xl` to a fixed count and fails on any shadow utility or `box-shadow`.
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
