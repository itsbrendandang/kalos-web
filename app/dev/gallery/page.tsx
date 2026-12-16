import { notFound } from "next/navigation";
import { CopyValue } from "@/components/kit/copy-value";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingSkeleton } from "@/components/ui/honest-state";
import { Input } from "@/components/ui/input";
import { CHART, CHART_DASH, CHART_MARGIN, CHART_STROKE } from "@/app/design/chart";

/**
 * Private component gallery: tokens, type, controls, a table, chart marks and
 * the honest states, on the real design CSS. Development builds only, and
 * behind sign-in like every other page. The numbers here are placeholders for
 * styling and are labeled as such; nothing on this page is a result.
 */
export const dynamic = "force-dynamic";

const SURFACES = ["bg", "nav", "surface", "hover", "edge", "line", "edge-strong", "ink", "brand"];
const STATUS = ["good", "warn", "bad", "info", "neutral"];
const TYPE = ["text-display", "text-title", "text-heading", "text-label", "text-body", "text-caption", "text-code"];
const ROWS = [
  ["a01", "Measured", "1.68", "[1.55, 1.95]"],
  ["a02", "Predicted", "1.72", "[1.51, 1.92]"],
  ["a03", "Awaiting result", "-", "-"],
];

export default function GalleryPage() {
  if (process.env.NODE_ENV === "production") notFound();
  const { left, top } = CHART_MARGIN;
  return (
    <div className="flex flex-col">
      <header className="flex flex-wrap items-center gap-3 pb-4">
        <h1 className="text-title text-fg">Design gallery</h1>
        <p className="text-caption text-fg-muted">Placeholder values for styling only.</p>
      </header>

      <Part title="Surfaces and edges">
        <ul className="grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-9">
          {SURFACES.map((t) => (
            <li key={t}>
              <div className="h-12 rounded-lg border border-edge" style={{ background: `var(--${t})` }} />
              <code className="mt-1 block text-code text-fg-muted">--{t}</code>
            </li>
          ))}
        </ul>
      </Part>

      <Part title="Status (always with a word)">
        <ul className="flex flex-wrap gap-2">
          {STATUS.map((t) => (
            <li key={t} className="rounded-lg px-2.5 py-1 text-label" style={{ background: `var(--${t}-soft)`, color: `var(--${t})` }}>
              {t}
            </li>
          ))}
          <li className="rounded-lg bg-brand px-2.5 py-1 text-label text-fg">brand behind ink text</li>
        </ul>
      </Part>

      <Part title="Type">
        <span className="k-wordmark text-fg">Kalos</span>
        <ul className="mt-3 flex flex-col gap-1.5">
          {TYPE.map((c) => (
            <li key={c} className="flex items-baseline gap-4">
              <code className="w-28 shrink-0 text-code text-fg-muted">{c}</code>
              <span className={`${c} text-fg`}>Held-out rank agreement 0.66</span>
            </li>
          ))}
          <li className="flex items-baseline gap-4">
            <code className="w-28 shrink-0 text-code text-fg-muted">k-num</code>
            <span className="k-num text-fg">1234.50 0.66 [0.54, 0.77]</span>
          </li>
        </ul>
      </Part>

      <Part title="Controls">
        <div className="flex flex-wrap items-center gap-2">
          <Button>Primary</Button>
          <Button variant="outline">Secondary</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="destructive">Destructive</Button>
          <Button disabled>Disabled</Button>
          <a href="#controls" className="k-link">
            Text link
          </a>
          <Badge variant="outline">Badge</Badge>
          <kbd className="k-kbd">⌘K</kbd>
          <CopyValue value="1.68" label="Copy the placeholder value">
            1.68
          </CopyValue>
        </div>
        <Input aria-label="Example input" placeholder="Input" className="mt-3 max-w-xs" />
      </Part>

      <Part title="Table">
        <div className="max-h-40 overflow-auto">
          <table className="k-table">
            <thead>
              <tr>
                <th>Run</th>
                <th>Status</th>
                <th className="num">Value</th>
                <th className="num">Interval</th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r, i) => (
                <tr key={r[0]} aria-selected={i === 0}>
                  <td className="k-num">{r[0]}</td>
                  <td>{r[1]}</td>
                  <td className="num">{r[2]}</td>
                  <td className="num">{r[3]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Part>

      <Part title="Chart marks">
        <svg viewBox="0 0 420 150" role="img" aria-label="Chart style sample: solid measured points, hollow dashed predicted points with an interval band and a dotted reference line" className="k-chart w-full max-w-xl">
          {[30, 60, 90].map((y) => (
            <line key={y} className="k-grid" x1={left} x2={404} y1={top + y} y2={top + y} stroke={CHART.grid} strokeWidth={CHART_STROKE.grid} />
          ))}
          <line className="k-axis" x1={left} x2={404} y1={118} y2={118} stroke={CHART.axis} strokeWidth={CHART_STROKE.axis} />
          <line className="k-axis" x1={left} x2={left} y1={top} y2={118} stroke={CHART.axis} strokeWidth={CHART_STROKE.axis} />
          <path d="M228 48 L388 30 L388 62 L228 76 Z" fill={CHART.band} />
          <line x1={left} x2={404} y1={56} y2={56} stroke={CHART.reference} strokeWidth={CHART_STROKE.reference} strokeDasharray={CHART_DASH.reference} />
          <polyline points="68,100 108,88 148,84 188,70 228,62" fill="none" stroke={CHART.measured} strokeWidth={CHART_STROKE.line} />
          {[[68, 100], [108, 88], [148, 84], [188, 70], [228, 62]].map(([x, y]) => (
            <circle key={x} cx={x} cy={y} r={3.5} fill={CHART.measured} />
          ))}
          <polyline points="228,62 308,54 388,46" fill="none" stroke={CHART.predicted} strokeWidth={CHART_STROKE.line} strokeDasharray={CHART_DASH.predicted} />
          {[[308, 54], [388, 46]].map(([x, y]) => (
            <circle key={x} cx={x} cy={y} r={3.5} fill="var(--bg)" stroke={CHART.predicted} strokeWidth={CHART_STROKE.line} />
          ))}
          <text x={left} y={140}>measured: solid ink</text>
          <text x={228} y={140}>predicted: hollow, dashed, with band</text>
        </svg>
        <ul className="mt-3 flex flex-wrap gap-3">
          {CHART.categorical.map((c, i) => (
            <li key={c} className="flex items-center gap-1.5 text-caption text-fg-muted">
              <span className="size-3 rounded-sm" style={{ background: c }} />
              chart-{i + 1}
            </li>
          ))}
        </ul>
        <div className="mt-2 flex">
          {CHART.sequential.map((c) => (
            <span key={c} className="h-3 w-12" style={{ background: c }} />
          ))}
        </div>
      </Part>

      <Part title="States">
        <div className="grid gap-6 lg:grid-cols-3">
          <EmptyState title="No runs recorded" description="Record a measured result on Validate to see it here." />
          <ErrorState description="The analysis service did not answer. This is a connection problem, not an empty result." />
          <LoadingSkeleton />
        </div>
      </Part>
    </div>
  );
}

function Part({ title, children }: { title: string; children: React.ReactNode }) {
  const id = title.toLowerCase().split(" ")[0];
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="k-section">
      <h2 id={`${id}-h`} className="mb-3 text-label text-fg-muted">
        {title}
      </h2>
      {children}
    </section>
  );
}
