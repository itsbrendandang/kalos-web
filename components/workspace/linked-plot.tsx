"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useWorkspaceSelection } from "@/components/workspace/selection-context";
import { formatValue } from "@/lib/num";
import { cn } from "@/lib/utils";

export type PlotMark = "measured" | "lod" | "pending" | "proposal";

export type PlotPoint = {
  id: string;
  kind: "run" | "proposal";
  proposalIndex?: number;
  x: number;
  y: number;
  lo?: number | null;
  hi?: number | null;
  mark: PlotMark;
  label: string;
  detail?: string;
  basisLabel?: string;
  unit?: string | null;
  violates?: boolean;
};

export type PlotBand = {
  label: string;
  x: number[];
  lo: number[];
  hi: number[];
  kind: "gp" | "conformal" | "uncensored";
};

export type PlotLine = {
  label: string;
  x: number[];
  y: number[];
  color?: string;
  dashed?: boolean;
};

export type PlotThreshold = {
  axis: "x" | "y";
  value: number;
  label: string;
  tone?: "bad" | "warn" | "good";
};

export type PlotBox = {
  label: string;
  xLo: number;
  xHi: number;
  yLo: number;
  yHi: number;
  kind: "nor" | "par";
  coveredRunIds?: string[];
};

const PAD = { left: 48, right: 16, top: 18, bottom: 32 };
const W = 440;
const H = 240;

export function LinkedPlot({
  title,
  subtitle,
  xLabel,
  yLabel,
  points,
  bands = [],
  lines = [],
  thresholds = [],
  boxes = [],
  diagonal = false,
  className,
}: {
  title: string;
  subtitle?: string;
  xLabel?: string;
  yLabel?: string;
  points: readonly PlotPoint[];
  bands?: readonly PlotBand[];
  lines?: readonly PlotLine[];
  thresholds?: readonly PlotThreshold[];
  boxes?: readonly PlotBox[];
  diagonal?: boolean;
  className?: string;
}) {
  const { selectedRunIds, selectedProposalIndices, toggleRun, toggleProposal, selectRuns } = useWorkspaceSelection();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hover, setHover] = useState<PlotPoint | null>(null);
  const [brush, setBrush] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);

  const safePoints = useMemo(() => points.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y)), [points]);

  const bounds = useMemo(() => {
    const xs: number[] = [];
    const ys: number[] = [];
    for (const p of safePoints) {
      xs.push(p.x);
      ys.push(p.y);
      if (p.lo != null && Number.isFinite(p.lo)) ys.push(p.lo);
      if (p.hi != null && Number.isFinite(p.hi)) ys.push(p.hi);
    }
    for (const b of bands) {
      for (let i = 0; i < b.x.length; i++) {
        if (Number.isFinite(b.x[i])) xs.push(b.x[i]);
        if (Number.isFinite(b.lo[i])) ys.push(b.lo[i]);
        if (Number.isFinite(b.hi[i])) ys.push(b.hi[i]);
      }
    }
    for (const l of lines) {
      for (let i = 0; i < l.x.length; i++) {
        if (Number.isFinite(l.x[i])) xs.push(l.x[i]);
        if (Number.isFinite(l.y[i])) ys.push(l.y[i]);
      }
    }
    for (const box of boxes) {
      xs.push(box.xLo, box.xHi);
      ys.push(box.yLo, box.yHi);
    }
    for (const t of thresholds) {
      if (t.axis === "x") xs.push(t.value);
      else ys.push(t.value);
    }
    if (diagonal && xs.length && ys.length) {
      const both = [...xs, ...ys];
      xs.push(...both);
      ys.push(...both);
    }
    const minX = xs.length ? Math.min(...xs) : 0;
    const maxX = xs.length ? Math.max(...xs) : 1;
    const minY = ys.length ? Math.min(...ys) : 0;
    const maxY = ys.length ? Math.max(...ys) : 1;
    const dx = maxX - minX || 1;
    const dy = maxY - minY || 1;
    return {
      xLo: minX - dx * 0.06,
      xHi: maxX + dx * 0.06,
      yLo: minY - dy * 0.08,
      yHi: maxY + dy * 0.08,
    };
  }, [safePoints, bands, lines, boxes, thresholds, diagonal]);

  const iw = W - PAD.left - PAD.right;
  const ih = H - PAD.top - PAD.bottom;
  const sx = useCallback((x: number) => PAD.left + ((x - bounds.xLo) / (bounds.xHi - bounds.xLo || 1)) * iw, [bounds.xHi, bounds.xLo, iw]);
  const sy = useCallback((y: number) => PAD.top + (1 - (y - bounds.yLo) / (bounds.yHi - bounds.yLo || 1)) * ih, [bounds.yHi, bounds.yLo, ih]);

  const commitBrush = useCallback(
    (b: { x0: number; y0: number; x1: number; y1: number }, additive: boolean) => {
      const dx = Math.abs(b.x1 - b.x0);
      const dy = Math.abs(b.y1 - b.y0);
      if (dx >= 6 || dy >= 6) {
        const loX = Math.min(b.x0, b.x1);
        const hiX = Math.max(b.x0, b.x1);
        const loY = Math.min(b.y0, b.y1);
        const hiY = Math.max(b.y0, b.y1);
        const hitRuns = safePoints
          .filter((pt) => pt.kind === "run")
          .filter((pt) => {
            const px = sx(pt.x);
            const py = sy(pt.y);
            return px >= loX && px <= hiX && py >= loY && py <= hiY;
          })
          .map((pt) => pt.id);
        if (hitRuns.length > 0) selectRuns(hitRuns, additive);
      }
      setBrush(null);
    },
    [safePoints, selectRuns, sx, sy],
  );

  const isBrushing = brush !== null;
  useEffect(() => {
    if (!isBrushing) return;
    const handleWindowUp = (ev: MouseEvent) => {
      setBrush((cur) => {
        if (cur) queueMicrotask(() => commitBrush(cur, ev.shiftKey));
        return null;
      });
    };
    window.addEventListener("mouseup", handleWindowUp);
    return () => window.removeEventListener("mouseup", handleWindowUp);
  }, [isBrushing, commitBrush]);

  const toSvgCoords = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: ((clientX - rect.left) / rect.width) * W,
      y: ((clientY - rect.top) / rect.height) * H,
    };
  };

  const isSelected = (pt: PlotPoint) =>
    pt.kind === "proposal" && pt.proposalIndex != null
      ? selectedProposalIndices.has(pt.proposalIndex)
      : selectedRunIds.has(pt.id);

  const ticksX = [bounds.xLo, (bounds.xLo + bounds.xHi) / 2, bounds.xHi];
  const ticksY = [bounds.yLo, (bounds.yLo + bounds.yHi) / 2, bounds.yHi];

  return (
    <div className={cn("flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-surface p-3", className)}>
      <div className="flex items-baseline justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-label font-medium text-fg">{title}</p>
          {subtitle ? <p className="truncate text-caption text-fg-muted">{subtitle}</p> : null}
        </div>
        {hover ? (
          <span className="shrink-0 font-mono text-caption text-fg tabular-nums">
            {hover.label}: {formatValue(hover.y, { unit: hover.unit }).text}
            {hover.basisLabel ? ` (${hover.basisLabel})` : ""}
          </span>
        ) : null}
      </div>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={title}
        className="w-full select-none overflow-visible"
        onMouseDown={(e) => {
          const pt = toSvgCoords(e.clientX, e.clientY);
          if (pt) setBrush({ x0: pt.x, y0: pt.y, x1: pt.x, y1: pt.y });
        }}
        onMouseMove={(e) => {
          if (!brush) return;
          const pt = toSvgCoords(e.clientX, e.clientY);
          if (pt) setBrush((prev) => (prev ? { ...prev, x1: pt.x, y1: pt.y } : null));
        }}
        onMouseUp={(e) => {
          if (!brush) return;
          commitBrush(brush, e.shiftKey);
        }}
      >
        {/* Gridlines and ticks */}
        {ticksY.map((ty, idx) => (
          <g key={`y-${idx}`}>
            <line x1={PAD.left} y1={sy(ty)} x2={W - PAD.right} y2={sy(ty)} stroke="var(--chart-grid)" strokeWidth={1} />
            <text x={PAD.left - 6} y={sy(ty) + 3} textAnchor="end" fontSize={10} fill="var(--fg-muted)" className="font-mono">
              {formatValue(ty, { quantity: "score" }).value}
            </text>
          </g>
        ))}
        {ticksX.map((tx, idx) => (
          <g key={`x-${idx}`}>
            <line x1={sx(tx)} y1={PAD.top} x2={sx(tx)} y2={H - PAD.bottom} stroke="var(--chart-grid)" strokeWidth={1} />
            <text x={sx(tx)} y={H - PAD.bottom + 14} textAnchor="middle" fontSize={10} fill="var(--fg-muted)" className="font-mono">
              {formatValue(tx, { quantity: "score" }).value}
            </text>
          </g>
        ))}

        {/* Diagonal parity line */}
        {diagonal ? (
          <line
            x1={sx(bounds.xLo)}
            y1={sy(bounds.xLo)}
            x2={sx(bounds.xHi)}
            y2={sy(bounds.xHi)}
            stroke="var(--fg-muted)"
            strokeDasharray="4 3"
            strokeWidth={1}
          />
        ) : null}

        {/* NOR / PAR operating boxes */}
        {boxes.map((box) => {
          const x = sx(box.xLo);
          const w = Math.max(2, sx(box.xHi) - x);
          const y = sy(box.yHi);
          const h = Math.max(2, sy(box.yLo) - y);
          const stroke = box.kind === "nor" ? "var(--good)" : "var(--fg-muted)";
          return (
            <g
              key={box.label}
              tabIndex={0}
              role="button"
              aria-label={`Select ${box.label} box covered runs`}
              className="cursor-pointer focus:outline-none"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                if (box.coveredRunIds?.length) selectRuns(box.coveredRunIds, e.shiftKey);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  if (box.coveredRunIds?.length) selectRuns(box.coveredRunIds, e.shiftKey);
                }
              }}
            >
              <rect
                x={x}
                y={y}
                width={w}
                height={h}
                fill={box.kind === "nor" ? "var(--good-soft)" : "transparent"}
                fillOpacity={box.kind === "nor" ? 0.35 : 0}
                stroke={stroke}
                strokeDasharray={box.kind === "par" ? "5 4" : undefined}
                strokeWidth={box.kind === "nor" ? 1.5 : 1.25}
              />
              <text x={x + 4} y={y + 11} fontSize={9.5} fill={stroke} className="font-mono">
                {box.label}
              </text>
            </g>
          );
        })}

        {/* Uncertainty bands */}
        {bands.map((band) => {
          if (band.x.length < 2) return null;
          if (band.kind === "gp") {
            const upper = band.x.map((x, i) => `${sx(x)},${sy(band.hi[i])}`).join(" ");
            const lower = [...band.x].reverse().map((x, ri) => `${sx(x)},${sy(band.lo[band.x.length - 1 - ri])}`).join(" ");
            return <polygon key={band.label} points={`${upper} ${lower}`} fill="var(--chart-band)" />;
          }
          const topPath = band.x.map((x, i) => `${i === 0 ? "M" : "L"}${sx(x)},${sy(band.hi[i])}`).join(" ");
          const botPath = band.x.map((x, i) => `${i === 0 ? "M" : "L"}${sx(x)},${sy(band.lo[i])}`).join(" ");
          const stroke = band.kind === "uncensored" ? "var(--warn)" : "var(--accent)";
          const dash = band.kind === "uncensored" ? "2 3" : "5 3";
          return (
            <g key={band.label}>
              <path d={topPath} fill="none" stroke={stroke} strokeDasharray={dash} strokeWidth={1.2} />
              <path d={botPath} fill="none" stroke={stroke} strokeDasharray={dash} strokeWidth={1.2} />
            </g>
          );
        })}

        {/* Threshold lines */}
        {thresholds.map((t, idx) => {
          const color = t.tone === "bad" ? "var(--bad)" : t.tone === "good" ? "var(--good)" : "var(--warn)";
          return t.axis === "y" ? (
            <g key={`thr-${idx}`}>
              <line x1={PAD.left} y1={sy(t.value)} x2={W - PAD.right} y2={sy(t.value)} stroke={color} strokeDasharray="4 3" strokeWidth={1} />
              <text x={W - PAD.right - 2} y={sy(t.value) - 3} textAnchor="end" fontSize={9.5} fill={color} className="font-mono">
                {t.label}
              </text>
            </g>
          ) : (
            <line key={`thr-${idx}`} x1={sx(t.value)} y1={PAD.top} x2={sx(t.value)} y2={H - PAD.bottom} stroke={color} strokeDasharray="4 3" strokeWidth={1} />
          );
        })}

        {/* Mean / trend lines */}
        {lines.map((line) => {
          if (line.x.length < 2) return null;
          const d = line.x.map((x, i) => `${i === 0 ? "M" : "L"}${sx(x)},${sy(line.y[i])}`).join(" ");
          return (
            <path
              key={line.label}
              d={d}
              fill="none"
              stroke={line.color ?? "var(--accent)"}
              strokeDasharray={line.dashed ? "4 3" : undefined}
              strokeWidth={1.75}
            />
          );
        })}

        {/* Points + CI whiskers */}
        {safePoints.map((pt) => {
          const cx = sx(pt.x);
          const cy = sy(pt.y);
          const selected = isSelected(pt);
          const stroke = pt.violates ? "var(--bad)" : pt.mark === "proposal" ? "var(--accent)" : pt.mark === "lod" ? "var(--warn)" : "var(--fg)";
          const selectPoint = (additive: boolean) => {
            if (pt.kind === "proposal" && pt.proposalIndex != null) toggleProposal(pt.proposalIndex, additive);
            else toggleRun(pt.id, additive);
          };
          return (
            <g
              key={`${pt.kind}-${pt.id}`}
              tabIndex={0}
              role="button"
              aria-label={`Select ${pt.label}`}
              className="cursor-pointer focus:outline-none"
              onMouseDown={(e) => e.stopPropagation()}
              onMouseEnter={() => setHover(pt)}
              onMouseLeave={() => setHover((cur) => (cur?.id === pt.id ? null : cur))}
              onClick={(e) => {
                e.stopPropagation();
                selectPoint(e.shiftKey);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  selectPoint(e.shiftKey);
                }
              }}
            >
              {pt.lo != null && pt.hi != null ? (
                <line x1={cx} y1={sy(pt.lo)} x2={cx} y2={sy(pt.hi)} stroke="var(--fg-muted)" strokeWidth={1.1} />
              ) : null}
              {selected ? <circle cx={cx} cy={cy} r={8} fill="none" stroke="var(--accent)" strokeWidth={1.5} /> : null}
              {pt.mark === "lod" ? (
                <polygon
                  points={`${cx - 4},${cy - 3} ${cx + 4},${cy - 3} ${cx},${cy + 4}`}
                  fill="var(--surface)"
                  stroke="var(--warn)"
                  strokeWidth={1.4}
                />
              ) : pt.mark === "pending" ? (
                <circle cx={cx} cy={cy} r={4} fill="var(--surface)" stroke="var(--fg-muted)" strokeDasharray="2 2" strokeWidth={1.4} />
              ) : pt.mark === "proposal" ? (
                <circle cx={cx} cy={cy} r={4.5} fill="var(--accent-soft)" stroke="var(--accent)" strokeWidth={1.6} />
              ) : (
                <circle cx={cx} cy={cy} r={3.2} fill={stroke} />
              )}
            </g>
          );
        })}

        {/* Active brush box */}
        {brush ? (
          <rect
            x={Math.min(brush.x0, brush.x1)}
            y={Math.min(brush.y0, brush.y1)}
            width={Math.abs(brush.x1 - brush.x0)}
            height={Math.abs(brush.y1 - brush.y0)}
            fill="var(--accent-soft)"
            fillOpacity={0.35}
            stroke="var(--accent)"
            strokeDasharray="3 2"
          />
        ) : null}

        {/* Axis labels */}
        {xLabel ? (
          <text x={PAD.left + iw / 2} y={H - 4} textAnchor="middle" fontSize={10} fill="var(--fg-muted)">
            {xLabel}
          </text>
        ) : null}
        {yLabel ? (
          <text x={10} y={PAD.top + 8} textAnchor="start" fontSize={10} fill="var(--fg-muted)">
            {yLabel}
          </text>
        ) : null}
      </svg>
    </div>
  );
}
