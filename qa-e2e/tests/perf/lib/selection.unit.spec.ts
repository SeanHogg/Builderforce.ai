import { expect, test } from '@playwright/test';
import { noModelReason, selectModels, type ModelRow } from './modelSelection';
import { parseList, parsePositiveInt, perfConfig } from './config';
import { knowledgeMetrics } from './knowledgeMetrics';

const row = (over: Partial<ModelRow>): ModelRow => ({
  ref: 'local/bfi/a', model: 'a', label: 'A', runtime: 'bfi', params: 1e9, bytes: 500, recommended: false, state: 'absent', ...over,
});

test('selectModels drops unsupported rows and prefers ~1B, then recommended, then smaller', () => {
  const rows = [
    row({ ref: 'big', params: 8e9, recommended: true }),
    row({ ref: 'one-b', params: 1.2e9 }),
    row({ ref: 'one-b-rec', params: 1.1e9, recommended: true }),
    row({ ref: 'nope', params: 1e9, state: 'unsupported', reason: 'no_webgpu' }),
  ];
  expect(selectModels(rows, { max: 2 }).map((r) => r.ref)).toEqual(['one-b-rec', 'one-b']);
});

test('pinned refs win and unknown pins are ignored', () => {
  const rows = [row({ ref: 'x' }), row({ ref: 'y' })];
  expect(selectModels(rows, { max: 5, pinned: ['y', 'missing'] }).map((r) => r.ref)).toEqual(['y']);
  expect(selectModels(rows, { max: 5, pinned: ['missing'] })).toHaveLength(2);
});

test('noModelReason names the fit reasons, or says nothing is listed', () => {
  expect(noModelReason([])).toContain('lists no models');
  expect(noModelReason([row({ state: 'unsupported', reason: 'engine_unavailable' })])).toContain('engine_unavailable');
});

test('parsePositiveInt defaults, parses and refuses bad input', () => {
  expect(parsePositiveInt(undefined, 3)).toBe(3);
  expect(parsePositiveInt('5', 3)).toBe(5);
  expect(() => parsePositiveInt('0', 3)).toThrow('positive integer');
  expect(() => parsePositiveInt('x', 3)).toThrow('positive integer');
});

test('parseList trims and drops blanks', () => {
  expect(parseList(' a, b ,,c')).toEqual(['a', 'b', 'c']);
  expect(parseList(undefined)).toEqual([]);
});

test('perfConfig defaults and honours BF_PERF_* overrides', () => {
  expect(perfConfig({})).toMatchObject({ runs: 3, coldRuns: 1, modelsPerEngine: 1, knowledgeSizes: [1000, 10000], pinnedModels: [] });
  expect(perfConfig({ BF_PERF_RUNS: '7', BF_PERF_SIZES: '500,2000', BF_PERF_MODELS: 'local/bfi/q' })).toMatchObject({
    runs: 7, knowledgeSizes: [500, 2000], pinnedModels: ['local/bfi/q'],
  });
});

test('knowledgeMetrics takes the median across runs of each run\'s p50 and p95', () => {
  const run = (embed: number[], retrieve: number[]) => ({ index: 'exact' as const, chunks: 10, embedMs: embed, retrieveMs: retrieve, indexKind: 'exact', embedder: 'e' });
  const metrics = knowledgeMetrics([run([1, 2, 3], [10, 20, 30]), run([3, 4, 5], [30, 40, 50]), run([5, 6, 7], [50, 60, 70])]);
  expect(metrics.embedLatencyP50Ms).toMatchObject({ median: 4 });
  expect(metrics.retrieveP50Ms).toMatchObject({ median: 40 });
  expect(metrics.retrieveP95Ms).toMatchObject({ status: 'measured' });
});

test('knowledgeMetrics with no samples is skipped, not zero', () => {
  expect(knowledgeMetrics([]).retrieveP50Ms).toMatchObject({ status: 'skipped' });
});
