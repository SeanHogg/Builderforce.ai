/**
 * THE definition of the `chart` and `chart3d` fenced-block specs an assistant reply may carry.
 *
 * One module, three readers: the model's system prompt ({@link CHART_FENCE_GUIDE}, in
 * `brain-embedded`), the renderers (`@seanhogg/builderforce-brain-ui/diagrams`, which re-exports
 * this) and anything that wants to validate a spec before drawing it. Pure — no React, no DOM, no
 * dependencies — so the prompt side never pulls a UI package in, and the UI side never re-types the
 * shape the model was told to write.
 *
 * A spec comes from a language model, so parsing is a gate, not a cast: unknown shapes, non-finite
 * numbers and oversized payloads are rejected with a one-line reason the card shows above the raw
 * source (never a blank card, never a throw).
 */

/** Most numbers one spec may carry. A reply is read by a person; more than this is a data dump. */
export const MAX_CHART_POINTS = 5000;
const MAX_SERIES = 24;
const MAX_CATEGORIES = 1000;
const MAX_LABEL_CHARS = 200;

export const CHART_TYPES = ['bar', 'line', 'area', 'pie', 'scatter'] as const;
export type ChartType = (typeof CHART_TYPES)[number];

export const CHART3D_TYPES = ['bar3d', 'scatter3d', 'surface'] as const;
export type Chart3dType = (typeof CHART3D_TYPES)[number];

/** One series: plain values (placed by index / category) or `[x, y]` pairs (line, area, scatter). */
export interface ChartSeries {
  name: string;
  data: number[] | Array<[number, number]>;
}

export interface ChartSpec {
  type: ChartType;
  title?: string;
  /** Axis labels. */
  x?: string;
  y?: string;
  /** One label per value position (the x axis of a bar/line/area chart, the slices of a pie). */
  categories?: string[];
  series: ChartSeries[];
}

export interface Chart3dSpec {
  type: Chart3dType;
  title?: string;
  x?: string;
  y?: string;
  z?: string;
  /** `bar3d` / `surface`: a rectangular grid of heights (rows of numbers). `scatter3d`: `[x, y, z]` points. */
  data: number[][];
}

export type SpecParse<T> = { ok: true; spec: T } | { ok: false; error: string };

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** Parse the fence body as a JSON object, or say why not. */
function parseObject(text: string): SpecParse<Record<string, unknown>> {
  const body = text.trim();
  if (!body) return fail('The block is empty.');
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch (error) {
    return fail(`Not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!isRecord(parsed)) return fail('The block must be a JSON object.');
  return { ok: true, spec: parsed };
}

/** An optional short label: absent → undefined, a non-string → an error. */
function readLabel(raw: Record<string, unknown>, key: string): { value?: string; error?: string } {
  const value = raw[key];
  if (value === undefined || value === null) return {};
  if (typeof value !== 'string') return { error: `"${key}" must be a string.` };
  const trimmed = value.trim();
  return trimmed ? { value: trimmed.slice(0, MAX_LABEL_CHARS) } : {};
}

function readLabels<K extends string>(raw: Record<string, unknown>, keys: readonly K[]): SpecParse<Partial<Record<K, string>>> {
  const out: Partial<Record<K, string>> = {};
  for (const key of keys) {
    const { value, error } = readLabel(raw, key);
    if (error) return fail(error);
    if (value !== undefined) out[key] = value;
  }
  return { ok: true, spec: out };
}

const isPair = (value: unknown): value is [number, number] =>
  Array.isArray(value) && value.length === 2 && isFiniteNumber(value[0]) && isFiniteNumber(value[1]);

/** Which series shapes each chart type accepts: `pairs` also allows `[x, y]` data. */
const ACCEPTS_PAIRS: Record<ChartType, boolean> = { bar: false, pie: false, line: true, area: true, scatter: true };

function parseSeries(raw: unknown, index: number, type: ChartType): SpecParse<ChartSeries> {
  if (!isRecord(raw)) return fail(`series[${index}] must be an object with "name" and "data".`);
  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, MAX_LABEL_CHARS) : `Series ${index + 1}`;
  const data = raw.data;
  if (!Array.isArray(data) || data.length === 0) return fail(`series[${index}].data must be a non-empty array.`);
  if (data.every(isFiniteNumber)) return { ok: true, spec: { name, data: data as number[] } };
  if (ACCEPTS_PAIRS[type] && data.every(isPair)) return { ok: true, spec: { name, data: data as Array<[number, number]> } };
  const allowed = ACCEPTS_PAIRS[type] ? 'finite numbers or [x, y] pairs of finite numbers' : 'finite numbers';
  return fail(`series[${index}].data must be ${allowed}.`);
}

/** Validate a `chart` fence body. */
export function parseChartSpec(text: string): SpecParse<ChartSpec> {
  const object = parseObject(text);
  if (!object.ok) return object;
  const raw = object.spec;
  const type = raw.type;
  if (typeof type !== 'string' || !(CHART_TYPES as readonly string[]).includes(type)) {
    return fail(`"type" must be one of: ${CHART_TYPES.join(', ')}.`);
  }
  const chartType = type as ChartType;
  const labels = readLabels(raw, ['title', 'x', 'y'] as const);
  if (!labels.ok) return labels;
  if (!Array.isArray(raw.series) || raw.series.length === 0) return fail('"series" must be a non-empty array.');
  if (raw.series.length > MAX_SERIES) return fail(`At most ${MAX_SERIES} series are drawn.`);
  const series: ChartSeries[] = [];
  let points = 0;
  for (let i = 0; i < raw.series.length; i++) {
    const parsed = parseSeries(raw.series[i], i, chartType);
    if (!parsed.ok) return parsed;
    points += parsed.spec.data.length;
    if (points > MAX_CHART_POINTS) return fail(`Too many data points (more than ${MAX_CHART_POINTS}).`);
    series.push(parsed.spec);
  }
  let categories: string[] | undefined;
  if (raw.categories !== undefined && raw.categories !== null) {
    const list = raw.categories;
    if (!Array.isArray(list) || !list.every((c) => typeof c === 'string' || isFiniteNumber(c))) return fail('"categories" must be an array of strings.');
    if (list.length > MAX_CATEGORIES) return fail(`At most ${MAX_CATEGORIES} categories are drawn.`);
    categories = list.map((c) => String(c).slice(0, MAX_LABEL_CHARS));
  }
  if (chartType === 'pie') {
    const first = series[0]!;
    if (!first.data.every((v) => typeof v === 'number' && v >= 0)) return fail('A pie chart needs non-negative numbers.');
    if (!first.data.some((v) => (v as number) > 0)) return fail('A pie chart needs at least one value above zero.');
  }
  return { ok: true, spec: { type: chartType, ...labels.spec, ...(categories ? { categories } : {}), series } };
}

function parseGrid(data: unknown, type: 'bar3d' | 'surface'): SpecParse<number[][]> {
  if (!Array.isArray(data) || data.length === 0) return fail('"data" must be a non-empty array of rows.');
  const rows: number[][] = [];
  let width = -1;
  let points = 0;
  for (let r = 0; r < data.length; r++) {
    const row = data[r];
    if (!Array.isArray(row) || row.length === 0 || !row.every(isFiniteNumber)) return fail(`data[${r}] must be a non-empty array of finite numbers.`);
    if (width === -1) width = row.length;
    else if (row.length !== width) return fail('Every row of the grid must have the same length.');
    points += row.length;
    if (points > MAX_CHART_POINTS) return fail(`Too many data points (more than ${MAX_CHART_POINTS}).`);
    rows.push(row as number[]);
  }
  if (type === 'surface' && (rows.length < 2 || width < 2)) return fail('A surface needs a grid of at least 2 x 2.');
  return { ok: true, spec: rows };
}

function parsePoints(data: unknown): SpecParse<number[][]> {
  if (!Array.isArray(data) || data.length === 0) return fail('"data" must be a non-empty array of [x, y, z] points.');
  if (data.length > MAX_CHART_POINTS) return fail(`Too many data points (more than ${MAX_CHART_POINTS}).`);
  const points: number[][] = [];
  for (let i = 0; i < data.length; i++) {
    const point = data[i];
    if (!Array.isArray(point) || point.length !== 3 || !point.every(isFiniteNumber)) return fail(`data[${i}] must be [x, y, z] with finite numbers.`);
    points.push(point as number[]);
  }
  return { ok: true, spec: points };
}

/** Validate a `chart3d` fence body. */
export function parseChart3dSpec(text: string): SpecParse<Chart3dSpec> {
  const object = parseObject(text);
  if (!object.ok) return object;
  const raw = object.spec;
  const type = raw.type;
  if (typeof type !== 'string' || !(CHART3D_TYPES as readonly string[]).includes(type)) {
    return fail(`"type" must be one of: ${CHART3D_TYPES.join(', ')}.`);
  }
  const chartType = type as Chart3dType;
  const labels = readLabels(raw, ['title', 'x', 'y', 'z'] as const);
  if (!labels.ok) return labels;
  const data = chartType === 'scatter3d' ? parsePoints(raw.data) : parseGrid(raw.data, chartType);
  if (!data.ok) return data;
  return { ok: true, spec: { type: chartType, ...labels.spec, data: data.spec } };
}

const FENCE = '```';

/**
 * What the model is told about the three rich fences. Appended to the agent's capabilities text
 * (`packages/brain-embedded/src/ideSystemPrompt.ts`); kept short because every run pays for it.
 */
export const CHART_FENCE_GUIDE =
  'Rich answers: besides prose, a reply may carry a fenced block that the chat draws inline. ' +
  `${FENCE}mermaid holds Mermaid source (flowchart, sequence, ER, gantt, ...). ` +
  `${FENCE}chart holds JSON for a 2D chart: {"type":"bar|line|area|pie|scatter","title":"Sales","x":"Quarter","y":"USD","categories":["Q1","Q2"],"series":[{"name":"2026","data":[3,5]}]}; line, area and scatter data may also be [x,y] pairs. ` +
  `${FENCE}chart3d holds JSON for a 3D chart the reader can drag to rotate: {"type":"bar3d|scatter3d|surface","title":"Load","x":"Hour","y":"Day","z":"Requests","data":[[1,2],[3,4]]}; bar3d and surface take a grid of rows, scatter3d takes [[x,y,z],...] points. ` +
  'Rules: strict JSON only (no comments, no trailing commas), finite numbers, at most 5000 numbers, one block per idea, and one sentence saying what it shows. Chart only data you actually have; never invent figures.';
