# Kalos design directory

The design system for the Kalos web app. One place for everything visual.

| File | Holds |
| --- | --- |
| `../globals.css` | **Color tokens** (light `:root`, dark `.dark`), the Tailwind `@theme` mapping, and the imports of every file below |
| `typography.css` | Type roles (`text-display` … `text-code`), `.k-num`, `.k-wordmark`, `.k-eyebrow` |
| `layout.css` | Spacing, radius, region sizes, the zeroed shadow scale, `.k-region-head`, `.k-section`, `.k-resize` |
| `controls.css` | `.k-link`, `.k-kbd`, `.k-copy`, `.k-mark`, `.k-status` |
| `navigation.css` | Rail items, sidebar rows, command palette rows |
| `tables.css` | `.k-table`: sticky header, mono numerals, selected and chart-linked rows |
| `charts.css` | Axis, grid and label rules for SVG charts |
| `inspector.css` | Inspector tabs and label/value rows |
| `motion.css` | Durations and the reduced-motion rule |
| `chart.ts` | The same chart constants for SVG code (strokes, dashes, margins, palettes as `var()` references) |

## Why color tokens are not in this directory

`__tests__/contrast.test.ts` and the repo rule in `DESIGN.md` both treat `app/globals.css` as the single source of truth for color: the test parses that file and checks every text and UI pair in both themes.
So there is no `tokens.css` or `theme.css` here on purpose. Add or change a color in `app/globals.css`, nowhere else.

## Source and attribution

The palette, the region layout (rail, contextual sidebar, dominant workspace, inspector, bottom panel) and the charcoal-fill navigation follow agent-test's dashboard design.
agent-test is MIT licensed, copyright team GLHF contributors.
Token values were copied from its `dashboard/src/design/theme.css` and converted from hex to `oklch()` so the contrast test can parse them.
No agent-test code, mascots, app logic or assets are used.

Kalos departs from agent-test's values in three places, each because a contrast check failed with the original:

- `--border-input` is darker than agent-test's `--edge-strong`, which is 2.8:1 on the hover fill; control boundaries need 3:1.
- `--bad-soft` is lighter than agent-test's `#ffd5d5` so muted text on it clears 4.5:1.
- Chart series colors are Kalos's own (Okabe-Ito order); agent-test has no data palette.

Fonts: Geist and Geist Mono (vercel/geist-font), Bricolage Grotesque (@fontsource-variable/bricolage-grotesque), all SIL OFL 1.1, files and licenses in `app/fonts/`.

## Rules

- Primary buttons are ink. `--brand` is a fill behind charcoal text only.
- Numbers, ids and timestamps use `.k-num` or `font-mono` with tabular numerals.
- No shadows except popovers and dialogs, which use a hairline border. Radii 8 / 12 / 4.
- Predicted values are never drawn with the measured mark: measured is solid ink, predicted is hollow or dashed.
- Before adding a card, try a `.k-section` rule, a table row or an inline control.
- `/dev/gallery` (development builds only) renders all of the above.
