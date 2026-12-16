"use client";

import { scaleLinear } from "@visx/scale";
import { ChartFrame, LegendItem } from "@/components/viz/frame";
import { HGrid, XAxis, YAxis, tickFormatter } from "@/components/viz/axes";
import { DerivedDiamond, MeasuredDot } from "@/components/viz/marks";
import { CHART, CHART_DASH, CHART_STROKE } from "@/app/design/chart";
import { CHANNEL_LABEL } from "@/lib/twin";
import {
  BAND_BELOW_ZERO_NOTE,
  CHANNEL_UNIT,
  bandLabel,
  describeTwinTrajectory,
  pastWord,
  twinExtent,
  twinTrajectoryTable,
  type TwinTrajectoryData,
} from "@/lib/viz-data/twin-trajectory";

/*
 * TwinTrajectoryChart: one proposed run's predicted time course for one
 * channel, over the past runs the model was fitted to. Past runs are thin
 * solid lines with dots: filled ink when the runs were stated as measured,
 * the reference grey when they were simulated (simulated data never wears the
 * measured mark). The prediction is a dashed line inside its band. Nothing is
 * interpolated beyond straight segments between the engine's own time points.
 */

const HEIGHT = 320;
const M = { top: 16, right: 16, bottom: 44, left: 56 };

export function TwinTrajectoryChart({ data, demo = false, footer }: { data: TwinTrajectoryData; demo?: boolean; footer?: string }) {
  const description = describeTwinTrajectory(data);
  const name = CHANNEL_LABEL[data.channel];
  return (
    <ChartFrame
      title={`Predicted ${name.toLowerCase()} for ${data.label}`}
      subtitle={`${name} (${CHANNEL_UNIT}) against time. Dashed line: the model's predicted median. Shaded: the ${bandLabel(data.level)}.`}
      legend={
        <>
          <LegendItem mark={data.pastMeasured ? "measured" : "derived"}>Past runs ({pastWord(data.pastMeasured)})</LegendItem>
          <LegendItem mark="predicted">Predicted median</LegendItem>
          <LegendItem mark="band">{bandLabel(data.level)}</LegendItem>
        </>
      }
      data={twinTrajectoryTable(data)}
      footer={[footer, data.bandBelowZero ? BAND_BELOW_ZERO_NOTE : null].filter(Boolean).join(" ")}
      demo={demo}
      height={HEIGHT}
      description={description}
      bare
    >
      {(w) => <Plot data={data} width={w} description={description} />}
    </ChartFrame>
  );
}

function Plot({ data, width, description }: { data: TwinTrajectoryData; width: number; description: string }) {
  const ext = twinExtent(data) ?? { t: [0, 1] as [number, number], v: [0, 1] as [number, number] };
  const innerW = Math.max(0, width - M.left - M.right);
  const innerH = HEIGHT - M.top - M.bottom;
  const x = scaleLinear<number>({ domain: ext.t, range: [M.left, M.left + innerW] });
  const pad = (ext.v[1] - ext.v[0]) * 0.06 || 1;
  const y = scaleLinear<number>({ domain: [ext.v[0], ext.v[1] + pad], range: [M.top + innerH, M.top], nice: true });
  const xx = (v: number) => x(v) ?? 0;
  const yy = (v: number) => y(v) ?? 0;
  const yTicks = y.ticks(5);
  const xTicks = x.ticks(6);
  const line = (pts: { t: number; v: number }[]) => pts.map((p, i) => `${i === 0 ? "M" : "L"} ${xx(p.t)} ${yy(p.v)}`).join(" ");
  const area = (pts: { t: number; lo: number; hi: number }[]) =>
    `${pts.map((p, i) => `${i === 0 ? "M" : "L"} ${xx(p.t)} ${yy(p.hi)}`).join(" ")} ${[...pts].reverse().map((p) => `L ${xx(p.t)} ${yy(p.lo)}`).join(" ")} Z`;
  const pastColor = data.pastMeasured ? CHART.measured : CHART.reference;

  return (
    <svg width={width} height={HEIGHT} role="img" aria-label={description} className="overflow-visible">
      <HGrid scale={yy} ticks={yTicks} x1={M.left} x2={M.left + innerW} />
      <YAxis scale={y} left={M.left} ticks={yTicks} format={tickFormatter(yTicks)} />
      <XAxis scale={x} top={M.top + innerH} ticks={xTicks} format={tickFormatter(xTicks, "setting")} label="Time (h)" />
      <g aria-hidden>
        {data.band.map((seg, i) => (seg.length > 1 ? <path key={i} d={area(seg)} fill={CHART.band} /> : null))}
        {data.past.map((r) => (
          <g key={r.label}>
            <path d={line(r.points)} fill="none" stroke={pastColor} strokeWidth={CHART_STROKE.reference} />
            {r.points.map((p) =>
              data.pastMeasured ? <MeasuredDot key={p.t} x={xx(p.t)} y={yy(p.v)} r={2.5} /> : <DerivedDiamond key={p.t} x={xx(p.t)} y={yy(p.v)} s={3} />,
            )}
          </g>
        ))}
        {data.median.map((seg, i) => (
          <path key={i} d={line(seg)} fill="none" stroke={CHART.predicted} strokeWidth={CHART_STROKE.emphasis} strokeDasharray={CHART_DASH.predicted} strokeLinecap="round" />
        ))}
      </g>
    </svg>
  );
}
