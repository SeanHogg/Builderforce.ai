import { describe, expect, it } from 'vitest';
import { CHART_FENCE_GUIDE, MAX_CHART_POINTS, parseChart3dSpec, parseChartSpec } from './chartSpec.js';

const bar = { type: 'bar', title: 'Sales', x: 'Quarter', y: 'USD', categories: ['Q1', 'Q2'], series: [{ name: '2026', data: [3, 5] }] };

describe('parseChartSpec', () => {
  it('accepts a bar spec and keeps its labels and categories', () => {
    const r = parseChartSpec(JSON.stringify(bar));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.spec.type).toBe('bar');
      expect(r.spec.title).toBe('Sales');
      expect(r.spec.categories).toEqual(['Q1', 'Q2']);
      expect(r.spec.series[0]!.data).toEqual([3, 5]);
    }
  });

  it('accepts [x, y] pairs for scatter and line but not for bar', () => {
    const pairs = [[1, 2], [3, 4]];
    expect(parseChartSpec(JSON.stringify({ type: 'scatter', series: [{ name: 'a', data: pairs }] })).ok).toBe(true);
    expect(parseChartSpec(JSON.stringify({ type: 'line', series: [{ name: 'a', data: pairs }] })).ok).toBe(true);
    expect(parseChartSpec(JSON.stringify({ type: 'bar', series: [{ name: 'a', data: pairs }] })).ok).toBe(false);
  });

  it('names an unnamed series', () => {
    const r = parseChartSpec(JSON.stringify({ type: 'line', series: [{ data: [1, 2] }] }));
    expect(r.ok && r.spec.series[0]!.name).toBe('Series 1');
  });

  it.each([
    ['empty text', ''],
    ['invalid JSON', '{type:'],
    ['an array', '[1,2]'],
    ['an unknown type', JSON.stringify({ type: 'donut', series: [{ name: 'a', data: [1] }] })],
    ['no series', JSON.stringify({ type: 'bar', series: [] })],
    ['a string datum', JSON.stringify({ type: 'bar', series: [{ name: 'a', data: [1, 'x'] }] })],
    ['a non-string title', JSON.stringify({ type: 'bar', title: 3, series: [{ name: 'a', data: [1] }] })],
    ['a negative pie value', JSON.stringify({ type: 'pie', series: [{ name: 'a', data: [1, -1] }] })],
    ['an all-zero pie', JSON.stringify({ type: 'pie', series: [{ name: 'a', data: [0, 0] }] })],
  ])('rejects %s with a reason', (_label, text) => {
    const r = parseChartSpec(text);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.length).toBeGreaterThan(0);
  });

  it('rejects non-finite numbers (JSON cannot carry them, so a 1e999 literal is the way in)', () => {
    const r = parseChartSpec('{"type":"bar","series":[{"name":"a","data":[1,1e999]}]}');
    expect(r.ok).toBe(false);
  });

  it('rejects more than the point cap, across series', () => {
    const half = Array.from({ length: MAX_CHART_POINTS / 2 + 1 }, (_, i) => i);
    const r = parseChartSpec(JSON.stringify({ type: 'line', series: [{ name: 'a', data: half }, { name: 'b', data: half }] }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/Too many data points/);
  });

  it('accepts exactly the cap', () => {
    const data = Array.from({ length: MAX_CHART_POINTS }, (_, i) => i);
    expect(parseChartSpec(JSON.stringify({ type: 'line', series: [{ name: 'a', data }] })).ok).toBe(true);
  });
});

describe('parseChart3dSpec', () => {
  it('accepts a bar3d grid and a surface grid', () => {
    const grid = [[1, 2], [3, 4]];
    expect(parseChart3dSpec(JSON.stringify({ type: 'bar3d', x: 'a', data: grid })).ok).toBe(true);
    expect(parseChart3dSpec(JSON.stringify({ type: 'surface', data: grid })).ok).toBe(true);
  });

  it('accepts scatter3d points', () => {
    const r = parseChart3dSpec(JSON.stringify({ type: 'scatter3d', z: 'height', data: [[1, 2, 3], [4, 5, 6]] }));
    expect(r.ok && r.spec.z).toBe('height');
  });

  it.each([
    ['a ragged grid', { type: 'bar3d', data: [[1, 2], [3]] }],
    ['a 1-row surface', { type: 'surface', data: [[1, 2, 3]] }],
    ['a 2-tuple point', { type: 'scatter3d', data: [[1, 2]] }],
    ['an unknown type', { type: 'pie3d', data: [[1, 2], [3, 4]] }],
    ['a string cell', { type: 'bar3d', data: [[1, 'a']] }],
    ['no data', { type: 'bar3d', data: [] }],
  ])('rejects %s', (_label, spec) => {
    expect(parseChart3dSpec(JSON.stringify(spec)).ok).toBe(false);
  });

  it('rejects non-finite numbers and oversized payloads', () => {
    expect(parseChart3dSpec('{"type":"scatter3d","data":[[1,2,1e999]]}').ok).toBe(false);
    const points = Array.from({ length: MAX_CHART_POINTS + 1 }, () => [1, 2, 3]);
    expect(parseChart3dSpec(JSON.stringify({ type: 'scatter3d', data: points })).ok).toBe(false);
    const big = Array.from({ length: 80 }, () => Array.from({ length: 80 }, () => 1));
    expect(parseChart3dSpec(JSON.stringify({ type: 'surface', data: big })).ok).toBe(false);
  });
});

describe('CHART_FENCE_GUIDE', () => {
  it('names all three fences and stays under the prompt budget', () => {
    expect(CHART_FENCE_GUIDE).toContain('```mermaid');
    expect(CHART_FENCE_GUIDE).toContain('```chart ');
    expect(CHART_FENCE_GUIDE).toContain('```chart3d');
    expect(CHART_FENCE_GUIDE.length).toBeLessThan(1200);
  });
});
