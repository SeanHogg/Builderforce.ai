import { describe, expect, it } from 'vitest';
import type { Edge } from '@/domains/canvas/domain/boardGraph';
import { createTranslator } from 'next-intl';
import { resolveAnatomyText, type AnatomyTranslate, type CreationObjectKind } from '@builderforce/creation-canvas-contract';
import type { CanvasObject } from '@/domains/canvas/domain/canvasObject';
import { formatSpecVerdict, specVerdict, type SpecVerdictResult } from '@/lib/specVerdict';
import { verdictText } from './board';
import { readCanvasAnatomy } from '.';

const node = (id: string, kind: CreationObjectKind, data: Record<string, unknown> = {}): CanvasObject =>
  ({ id, type: 'creation', position: { x: 0, y: 0 }, data: { kind, title: `The ${kind}`, ...data } });
const edge = (source: string, target: string, connectionKind?: string): Edge =>
  ({ id: `${source}-${target}`, source, target, ...(connectionKind ? { data: { connectionKind } } : {}) });

const read = (nodes: CanvasObject[], edges: Edge[] = [], live?: Parameters<typeof readCanvasAnatomy>[2]) => readCanvasAnatomy({ nodes, edges }, nodes[0]!.id, live)!;
const states = (reading: ReturnType<typeof read>) => Object.fromEntries(reading.checks.map(({ rule, state }) => [rule, state]));

describe('reading a canvas object', () => {
  it('answers null for an object that is not on the board', () => {
    expect(readCanvasAnatomy({ nodes: [], edges: [] }, 'gone')).toBeNull();
  });

  it('names a spec field by its own label and leaves a restricted one out', () => {
    const reading = read([node('c', 'candidate', { selfIdentification: { note: 'PRIVATE' } })]);
    const labels = reading.parts.map(({ name }) => ('key' in name ? name.key : ''));
    expect(labels.length).toBeGreaterThan(1);
    expect(labels.every((key) => key.includes('.field.'))).toBe(true);
    expect(labels.some((key) => !key.startsWith('objectAnatomy.'))).toBe(true);
    expect(JSON.stringify(reading)).not.toContain('PRIVATE');
    expect(reading.parts.some(({ id }) => id === 'field:selfIdentification')).toBe(false);
  });

  it.each(['en', 'zh'])('regression: words a verdict in %s exactly as the card does, in the vocabulary that wrote it', (locale) => {
    const messages = {
      host: { verdict: { one: 'Spent {count, number} on {items}.', two: 'Ask {who}.', who: 'the host' } },
      other: { verdict: { two: 'See {who}.', who: 'the other' } },
    };
    const t = createTranslator({ locale, messages }) as unknown as AnatomyTranslate;
    const verdicts: SpecVerdictResult = [
      specVerdict('one', { count: 1200, items: ['ads', specVerdict('who')] }), specVerdict('two', { who: specVerdict('who') }, 'other'),
    ];
    const words = resolveAnatomyText(verdictText(verdicts, 'host'), t, locale);
    expect(words).toBe(formatSpecVerdict(verdicts, 'host', t, locale));
    if (locale === 'en') expect(words).toBe('Spent 1,200 on ads, the host. See the other.');
  });
});

describe('what the board can say', () => {
  it('runs the campaign checklist over the board and keeps the hops unmeasured', () => {
    const reading = read([node('e', 'emailCampaign', { subject: 'Hi', bodyHtml: '<p>Hi</p>' })]);
    expect(states(reading)).toMatchObject({ brand: 'fail', audience: 'fail', copy: 'pass', sender: 'unknown', can_send: 'unknown' });
    expect(reading.flow.edges.every(({ measure }) => measure.state === 'not_measured')).toBe(true);
  });

  it('lets the server’s answer replace what the board could not know', () => {
    const live = { live: { startedAt: '2026-03-01T10:00:00Z', sent: 5, failed: 1, opened: 2, clicked: 0, blockers: ['status'] } };
    const reading = read([node('e', 'emailCampaign')], [], live);
    expect(states(reading)).toMatchObject({ sender: 'pass', can_send: 'pass', delivered: 'fail' });
    expect(reading.flow.edges.slice(0, 2).map(({ measure }) => measure)).toEqual([{ state: 'measured', count: 5 }, { state: 'measured', count: 0 }]);
  });

  it('holds a dataset to its contract', () => {
    const dataContract = { columns: [{ name: 'email', type: 'text', required: true }, { name: 'age', type: 'number' }] };
    const reading = read([node('d', 'dataset', { columns: ['email'], rows: [{ email: 'a@b.c' }], dataContract })]);
    expect(reading.checks).toEqual([
      expect.objectContaining({ rule: 'contract_declared', state: 'pass' }),
      expect.objectContaining({ rule: 'contract:missing-column:0', state: 'fail', partId: 'column:age' }),
    ]);
    expect(states(read([node('d', 'dataset', { columns: ['email'] })]))).toEqual({ contract_declared: 'fail', contract_holds: 'unknown' });
  });

  it('regression: a clean sample does not prove the whole dataset', () => {
    const dataContract = { columns: [{ name: 'email', type: 'text' }], rowCountMin: 100 };
    const sample = { columns: ['email'], rows: [{ email: 'a@b.c' }], dataContract };
    expect(states(read([node('d', 'dataset', { ...sample, rowCount: 500 })]))).toEqual({ contract_declared: 'pass', contract_holds: 'unknown' });
    expect(states(read([node('d', 'dataset', sample)]))).toMatchObject({ 'contract:row-count:0': 'fail' });
  });

  it('counts a legacy chart’s series once, and resolves the metric it names', () => {
    const chart = node('c', 'chart', { chartLabels: ['Jan', 'Feb'], chartValues: [1, 2], metricId: 'revenue', sourceDatasetId: 'd' });
    const data = node('d', 'dataset', { columns: ['amount'], rows: [{ amount: 4 }, { amount: 6 }] });
    const metric = node('m', 'metric', { definition: { id: 'revenue', name: 'Revenue', sourceObjectId: 'd', aggregate: { op: 'sum', column: 'amount' } } });
    const reading = read([chart, data, metric]);
    expect(reading.parts.find(({ id }) => id === 'series')?.children).toHaveLength(1);
    expect(states(reading)).toEqual({ has_source: 'pass', series_filled: 'pass', metric_resolves: 'pass' });
    expect(states(read([chart, data]))).toMatchObject({ metric_resolves: 'fail' });
    expect(states(read([node('c', 'chart')]))).toEqual({ has_source: 'fail', series_filled: 'fail' });
  });

  it('reads a pipeline’s deals, and asks no price of one that is closed', () => {
    const cards = [{ id: '1', title: 'Acme', stage: 'new' }, { id: '2', title: 'Birch', stage: 'won' }, { id: '3', title: 'Cedar', stage: 'Legal', valueCents: 5 }];
    const reading = read([node('p', 'salesPipeline', { cards })]);
    expect(states(reading)).toEqual({ has_deals: 'pass', 'priced:new': 'fail' });
    expect(reading.parts.some(({ id }) => id === 'stage:Legal')).toBe(true);
  });

  it('judges a test plan by the same gate as its card', () => {
    const plan = node('p', 'testPlan', { exitCriteria: { minPassRate: 90, maxOpenDefects: 0 } });
    expect(states(read([plan, node('t', 'testCase'), node('b', 'defect', { status: 'open' })], [edge('p', 't')])))
      .toEqual({ has_cases: 'pass', gate_declared: 'pass', 'gate:hasRun:0': 'unknown', 'gate:openDefects:1': 'fail' });
  });
});
