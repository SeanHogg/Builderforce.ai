import { useEffect, useMemo, useRef, useState } from 'react';
import { DiagramCard, FenceFallback } from './DiagramCard';
import { formatTick, linearScale, niceTicks, pieSlices, seriesPoints, xDomain, yDomain } from './chartLayout';
import { parseChartSpec, type ChartSpec } from './chartSpec';
import { resolveDiagramLabels, type DiagramLabels } from './labels';

/** Series colours: the host's chart tokens, then VS Code's, then a literal that reads on dark and light. */
const SERIES_COLORS = [
  'var(--bf-chart-1, var(--vscode-charts-blue, #3b82f6))',
  'var(--bf-chart-2, var(--vscode-charts-orange, #f59e0b))',
  'var(--bf-chart-3, var(--vscode-charts-green, #22a06b))',
  'var(--bf-chart-4, var(--vscode-charts-purple, #8b5cf6))',
  'var(--bf-chart-5, var(--vscode-charts-red, #e5534b))',
  'var(--bf-chart-6, var(--vscode-charts-yellow, #ca9a04))',
];
export const seriesColor = (i: number): string => SERIES_COLORS[i % SERIES_COLORS.length]!;

const DEFAULT_WIDTH = 480;
const M = { top: 10, right: 12, bottom: 34, left: 46 };

/** The container's width, tracked with a ResizeObserver (a fixed default where there is none). */
function useWidth(): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setWidth(el.clientWidth);
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width || DEFAULT_WIDTH];
}

const TEXT: React.CSSProperties = { fill: 'var(--bf-text-muted, #8a8a8a)', fontSize: 10 };

function Axes({ spec, w, h, yTicks, ys, xLabels }: { spec: ChartSpec; w: number; h: number; yTicks: number[]; ys: (v: number) => number; xLabels: Array<{ x: number; text: string }> }) {
  const every = Math.max(1, Math.ceil(xLabels.length / Math.max(1, Math.floor((w - M.left - M.right) / 56))));
  return (
    <g>
      {yTicks.map((t) => (
        <g key={t}>
          <line x1={M.left} x2={w - M.right} y1={ys(t)} y2={ys(t)} style={{ stroke: 'var(--bf-border, rgba(128,128,128,0.3))' }} strokeWidth={1} />
          <text x={M.left - 6} y={ys(t)} textAnchor="end" dominantBaseline="middle" style={TEXT}>{formatTick(t)}</text>
        </g>
      ))}
      {xLabels.filter((_, i) => i % every === 0).map((l) => (
        <text key={`${l.x}-${l.text}`} x={l.x} y={h - M.bottom + 14} textAnchor="middle" style={TEXT}>{l.text.length > 12 ? `${l.text.slice(0, 11)}…` : l.text}</text>
      ))}
      {spec.x && <text x={(M.left + w - M.right) / 2} y={h - 4} textAnchor="middle" style={TEXT}>{spec.x}</text>}
      {spec.y && <text transform={`translate(11 ${(M.top + h - M.bottom) / 2}) rotate(-90)`} textAnchor="middle" style={TEXT}>{spec.y}</text>}
    </g>
  );
}

function Cartesian({ spec, w, h }: { spec: ChartSpec; w: number; h: number }) {
  const yd = yDomain(spec);
  const yTicks = niceTicks(yd.min, yd.max);
  const ys = linearScale(yd.min, yd.max, h - M.bottom, M.top);
  const innerW = w - M.left - M.right;
  const count = Math.max(...spec.series.map((s) => s.data.length));
  const catLabel = (i: number) => spec.categories?.[i] ?? String(i + 1);

  if (spec.type === 'bar') {
    const band = innerW / count;
    const barW = Math.max(2, (band * 0.7) / spec.series.length);
    const xLabels = Array.from({ length: count }, (_, i) => ({ x: M.left + band * (i + 0.5), text: catLabel(i) }));
    const zero = ys(Math.max(yd.min, Math.min(0, yd.max)));
    return (
      <>
        <Axes spec={spec} w={w} h={h} yTicks={yTicks} ys={ys} xLabels={xLabels} />
        {spec.series.map((s, si) => seriesPoints(s.data).map((p, i) => {
          const x = M.left + band * i + band * 0.15 + barW * si;
          const y = ys(p.y);
          return <rect key={`${si}-${i}`} data-mark="bar" x={x} y={Math.min(y, zero)} width={barW} height={Math.abs(zero - y)} style={{ fill: seriesColor(si) }}><title>{`${s.name} · ${catLabel(i)}: ${p.y}`}</title></rect>;
        }))}
      </>
    );
  }

  // line / area / scatter: x is a linear scale (pair data) or the index (plain data).
  const pairs = spec.series.some((s) => Array.isArray((s.data as unknown[])[0]));
  const xd = pairs || spec.type === 'scatter' ? xDomain(spec) : { min: 0, max: Math.max(1, count - 1) };
  const xs = linearScale(xd.min, xd.max, M.left + 6, w - M.right - 6);
  const xTicks = pairs || spec.type === 'scatter' ? niceTicks(xd.min, xd.max) : Array.from({ length: count }, (_, i) => i);
  const xLabels = xTicks.map((t) => ({ x: xs(t), text: pairs || spec.type === 'scatter' ? formatTick(t) : catLabel(t) }));
  return (
    <>
      <Axes spec={spec} w={w} h={h} yTicks={yTicks} ys={ys} xLabels={xLabels} />
      {spec.series.map((s, si) => {
        const pts = seriesPoints(s.data).map((p) => ({ x: xs(p.x), y: ys(p.y) }));
        const line = pts.map((p, i) => `${i ? 'L' : 'M'} ${p.x} ${p.y}`).join(' ');
        const base = ys(Math.max(yd.min, Math.min(0, yd.max)));
        return (
          <g key={si}>
            {spec.type === 'area' && <path d={`${line} L ${pts[pts.length - 1]!.x} ${base} L ${pts[0]!.x} ${base} Z`} style={{ fill: seriesColor(si), opacity: 0.22 }} />}
            {spec.type !== 'scatter' && <path d={line} fill="none" strokeWidth={2} style={{ stroke: seriesColor(si) }} />}
            {pts.map((p, i) => <circle key={i} data-mark={spec.type} cx={p.x} cy={p.y} r={spec.type === 'scatter' ? 3.5 : 2.5} style={{ fill: seriesColor(si) }} />)}
          </g>
        );
      })}
    </>
  );
}

function Pie({ spec, w, h }: { spec: ChartSpec; w: number; h: number }) {
  const values = spec.series[0]!.data as number[];
  const r = Math.min(w, h) / 2 - 8;
  return (
    <>
      {pieSlices(values, w / 2, h / 2, r).map((s) => (
        <path key={s.index} data-mark="slice" d={s.path} strokeWidth={1} style={{ fill: seriesColor(s.index), stroke: 'var(--bf-surface, #1e1e1e)' }}>
          <title>{`${spec.categories?.[s.index] ?? s.index + 1}: ${values[s.index]} (${Math.round(s.fraction * 100)}%)`}</title>
        </path>
      ))}
    </>
  );
}

function Legend({ spec }: { spec: ChartSpec }) {
  const items = spec.type === 'pie'
    ? (spec.series[0]!.data as number[]).map((_, i) => spec.categories?.[i] ?? String(i + 1))
    : spec.series.length > 1 ? spec.series.map((s) => s.name) : [];
  if (!items.length) return null;
  return (
    <ul className="bf-chart__legend">
      {items.map((name, i) => (
        <li key={`${i}-${name}`}><span className="bf-chart__swatch" style={{ background: seriesColor(i) }} />{name}</li>
      ))}
    </ul>
  );
}

/** A `chart` fence: a 2D chart drawn as plain SVG, sized to its container. */
export function ChartBlock({ code, labels }: { code: string; labels?: Partial<DiagramLabels> }) {
  const lab = useMemo(() => resolveDiagramLabels(labels), [labels]);
  const parsed = useMemo(() => parseChartSpec(code), [code]);
  const [ref, width] = useWidth();
  if (!parsed.ok) return <FenceFallback code={code} error={parsed.error} labels={lab} />;
  const spec = parsed.spec;
  const height = spec.type === 'pie' ? Math.min(240, Math.max(160, width * 0.6)) : Math.min(320, Math.max(180, width * 0.6));
  const aria = spec.title ?? lab.kindChart;
  return (
    <DiagramCard kind={lab.kindChart} title={spec.title} code={code} labels={lab}>
      <div ref={ref} className="bf-chart">
        <svg role="img" aria-label={aria} width="100%" viewBox={`0 0 ${width} ${height}`} style={{ display: 'block', maxWidth: '100%' }}>
          {spec.type === 'pie' ? <Pie spec={spec} w={width} h={height} /> : <Cartesian spec={spec} w={width} h={height} />}
        </svg>
        <Legend spec={spec} />
      </div>
    </DiagramCard>
  );
}
