import type { ChartSpec } from './chartSpec';

/** Pure geometry for the 2D chart: scales, ticks, slices. No DOM, no React. */

export function niceTicks(min: number, max: number, count = 5): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0];
  if (min === max) return [min];
  const span = max - min;
  const rough = span / Math.max(1, count);
  const mag = 10 ** Math.floor(Math.log10(rough));
  const norm = rough / mag;
  // The smallest round step (1, 2, 5, 10) that is at least the rough step, so a ~count-tick axis never gets coarser than asked.
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag;
  const first = Math.ceil(min / step) * step;
  const ticks: number[] = [];
  for (let v = first; v <= max + step * 1e-9; v += step) ticks.push(Number(v.toPrecision(12)));
  return ticks;
}

export function formatTick(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1e9) return `${+(value / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `${+(value / 1e6).toFixed(1)}M`;
  if (abs >= 1e4) return `${+(value / 1e3).toFixed(1)}k`;
  return `${+value.toFixed(2)}`;
}

export function linearScale(d0: number, d1: number, r0: number, r1: number): (v: number) => number {
  const span = d1 - d0;
  return (v) => (span === 0 ? (r0 + r1) / 2 : r0 + ((v - d0) / span) * (r1 - r0));
}

export interface Pt { x: number; y: number }

/** A series as points: pairs keep their x; plain values take their index as x. */
export function seriesPoints(data: ChartSpec['series'][number]['data']): Pt[] {
  return (data as Array<number | [number, number]>).map((d, i) => (Array.isArray(d) ? { x: d[0], y: d[1] } : { x: i, y: d }));
}

export interface Domain { min: number; max: number }

/** The y domain: bars and areas include zero; every domain is padded to nice ticks. */
export function yDomain(spec: ChartSpec): Domain {
  let min = Infinity;
  let max = -Infinity;
  for (const s of spec.series) for (const p of seriesPoints(s.data)) { min = Math.min(min, p.y); max = Math.max(max, p.y); }
  if (spec.type === 'bar' || spec.type === 'area') { min = Math.min(min, 0); max = Math.max(max, 0); }
  if (min === max) { min -= 1; max += 1; }
  const ticks = niceTicks(min, max);
  return { min: Math.min(min, ticks[0] ?? min), max: Math.max(max, ticks[ticks.length - 1] ?? max) };
}

export function xDomain(spec: ChartSpec): Domain {
  let min = Infinity;
  let max = -Infinity;
  for (const s of spec.series) for (const p of seriesPoints(s.data)) { min = Math.min(min, p.x); max = Math.max(max, p.x); }
  if (min === max) { min -= 1; max += 1; }
  return { min, max };
}

export interface Slice { path: string; fraction: number; index: number }

/** Pie slices as SVG arc paths (a full circle for a single non-zero slice). */
export function pieSlices(values: number[], cx: number, cy: number, r: number): Slice[] {
  const total = values.reduce((a, b) => a + b, 0);
  if (total <= 0) return [];
  const slices: Slice[] = [];
  let angle = -Math.PI / 2;
  values.forEach((value, index) => {
    if (value <= 0) return;
    const fraction = value / total;
    if (fraction >= 0.9999) {
      slices.push({ index, fraction: 1, path: `M ${cx - r} ${cy} A ${r} ${r} 0 1 1 ${cx + r} ${cy} A ${r} ${r} 0 1 1 ${cx - r} ${cy} Z` });
      return;
    }
    const end = angle + fraction * Math.PI * 2;
    const large = fraction > 0.5 ? 1 : 0;
    const p = (a: number) => `${cx + r * Math.cos(a)} ${cy + r * Math.sin(a)}`;
    slices.push({ index, fraction, path: `M ${cx} ${cy} L ${p(angle)} A ${r} ${r} 0 ${large} 1 ${p(end)} Z` });
    angle = end;
  });
  return slices;
}
