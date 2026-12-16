# Design audit: the warm workspace redesign

Branch `design/agent-test-language`. Screens were rendered in headless Chrome against a local mock engine that serves the repo's own test fixtures (`__tests__/fixtures/`), signed in through the auth integration helpers on a throwaway database. No real campaign data appears in any screenshot.

- Before: `baseline/` (home and Predict, 1440px, light and dark).
- After: `after/` (`home-*` and `workspace-*`, the Predict page of a campaign, at 1920x1080, 1728x1117, 1512x982, 1440x900, 1280x800, 1024x768, 768x1024 and 390x844, light and dark).

## What was generic before

- A top bar with centered section pills and a floating content column: the layout of any SaaS dashboard, with the science in a 760px column and half the screen empty.
- A cool grey and white palette with an indigo-violet primary button, the default look of a component library.
- Cards inside cards: the assistant column held a bordered "Round review" card inside a bordered panel; the trust verdict sat in a card under a row of six stage cards.
- Pills for things that are not states: the round number, the model trust line, "No jobs running".
- The home page opened with a subtitle, a "What would you like to explore?" banner with a large search field and two link cards, then a second heading for the name field, before the campaign list appeared.
- A breadcrumb row and a second tab row repeating the sidebar's steps.

## What changed

- **Palette.** agent-test's warm set (MIT, team GLHF contributors) in `app/globals.css`, light and dark: paper canvas, charcoal ink, hairline edges. Primary buttons are ink. `--brand` appears only as a fill behind charcoal text (the current sidebar row). No indigo or violet remains.
- **Type.** Geist for UI, Geist Mono with tabular numerals for numbers, ids and intervals, Bricolage Grotesque for the wordmark and display headings only. All self-hosted and pinned by test.
- **Layout.** A 56px nav rail with an ink-fill current item, a 232px campaign sidebar, the workspace, a 340px inspector with Selection and Guide tabs, and a runs panel along the bottom. Every region has the same 48px header and scrolls on its own. Sidebar, inspector and runs panel collapse and resize; state and widths persist in `localStorage`.
- **Inspector.** Flat sections divided by hairlines; the nested cards and the redundant "Assistant" title are gone (the heading remains for screen readers). The search field is pinned to the bottom.
- **Home.** A title, the name field and the campaign list. The banner and its finder were removed because the command palette (`Cmd/Ctrl+K`) reaches the same destinations. Campaign rows are a ruled list, not a card; the round is plain text, not a pill; the four facts sit on one line on wide screens.
- **Header.** Model trust is a status line with an icon and the number, not a pill. The stage strip is a ruled row, not six cards.
- **Details that work.** Command palette, copy-on-click values (`CopyValue`), sticky table headers in the runs panel, visible focus rings, CSV export of runs, persisted layout.
- **Responsive.** From 1200px all regions sit side by side; from 1024px the inspector is a drawer; under 1024px the sidebar is a drawer too; under 768px the rail becomes a top bar and the page is one column.
- **Design directory.** `app/design/` (typography, layout, controls, navigation, tables, charts, inspector, motion, `chart.ts`, README). Color tokens stay in `app/globals.css` because the contrast test and `DESIGN.md` make it the source of truth.
- **Gallery.** `/dev/gallery` (development builds only, behind sign-in): tokens, type, controls, table, chart marks, empty, error and loading states.

## Honesty features kept

Verdict words with their reasons, the trust floor and interval beside the statistic, "Awaiting result" instead of a blank, the stale-analysis notice, refusal text, measured and predicted drawn with different marks, and the "Example data" badge only under `NEXT_PUBLIC_DEMO_MODE=true`. None were removed or restyled into something quieter than text.

## What remains (not done)

- **Only the shell, the home page and the inspector were reworked in this pass.** The bodies of Predict, Harmonize, Validate, Report, Scale-up and Settings inherit the tokens and type but were not individually simplified. They still use cards for the trust verdict and the proposals, and some paragraphs of explanation could move behind a disclosure.
- Only home and Predict were looked at in a browser. Overview, Harmonize, Validate, Report, Scale-up, Settings and the sign-in pages were not rendered or reviewed in this pass.
- The first-run home (no campaigns) still has a headline and a three-step explainer. It was not rendered or reviewed.
- Mono is used for some prose in the trust line ("trust floor", "160 rows, 160 CV groups") and for "Awaiting result" in the runs table; those should be sans with only the numerals in mono.
- The stage strip truncates stage names at 1440px.
- The rail has two destinations; it earns its width only once more sections exist.
- No independent reviewer pass was done. Empty, loading and error states were not captured at every size (an error state appears in the gallery and one was observed live when the proxy rate limit tripped).
- Not built: context menus, multi-select in tables, column configuration, adjustable precision, undo.
- `DESIGN.md` sections from "Chart tokens" down were not re-verified against the new system and say so.

## Independent review (second reviewer, screenshots in `after/` and source)

Fixed after the review, not re-rendered in a browser:

- `.tabular-nums` no longer switches the whole element to Geist Mono (`app/design/typography.css`); `.k-num` is the mono switch. Before this, table headers, status lines and sentences that carried `tabular-nums` were set in mono.
- `--color-input` maps to `--border-input` (3.99:1 on the surface in light mode) instead of `--border-strong` (1.70:1).

Open, in the reviewer's order of importance:

1. Predict: the first chart mark starts about 590 px down at 1440x900 and is not visible at 1024x768. The header, stage strip, step title, in-flight notice and verdict heading sit above it.
2. Predict: the chart is inside a bordered card with a filled callout nested in it.
3. Home at 768 px: the campaign name column collapses to about 70 px and wraps one word per line.
4. The `after/` screenshots were taken from the dev server and show the Next.js dev overlay ("2 Issues" on home). Re-capture from a production build.
5. Stage strip truncates stage names at 1440 px and below; the runs table clips its right-hand columns with no scroll affordance.
6. Repetition: rho 0.66 three times in one viewport, "Campaigns" as header and page heading, three search entry points.
7. The inspector opens by default on a near-empty Guide tab.
8. The stepper shows a done mark on the current step.
9. The sidebar uses `bg-bg` where the reference uses the nav surface, and has no resize handle.
10. Pages other than home and Predict were not rendered or reviewed by anyone.
