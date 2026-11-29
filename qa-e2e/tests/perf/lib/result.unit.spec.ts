import { expect, test } from '@playwright/test';
import { measured, skipped, skippedSubject, subject } from './result';
import { metricOf, repeat } from './repeat';
import { targetFor } from './targets';
import { formatTable, failedTargets, type PerfReport } from './report';
import type { Environment } from './result';

const environment: Environment = {
  userAgent: 'ua', browserVersion: '1', platform: 'p', deviceMemory: 8, hardwareConcurrency: 8,
  gpu: { available: false, reason: 'none' }, runs: 3, coldRuns: 1,
};

test('measured records every run, the median and the range', () => {
  const metric = measured('ms', [30, 10, 20]);
  expect(metric).toMatchObject({ status: 'measured', unit: 'ms', median: 20, min: 10, max: 30 });
});

test('measured with no finite run is skipped, never a number', () => {
  expect(measured('ms', [])).toEqual(skipped('no run produced a value'));
  expect(measured('ms', [Number.NaN])).toMatchObject({ status: 'skipped' });
});

test('measured judges the median against the target', () => {
  const ttft = targetFor('timeToFirstTokenMs')!;
  expect(measured('ms', [1000, 2000, 9000], ttft)).toMatchObject({ target: { verdict: 'pass' } });
  expect(measured('ms', [6000, 7000, 1000], ttft)).toMatchObject({ target: { verdict: 'fail' } });
});

test('skippedSubject skips every named metric with the one reason', () => {
  const entry = skippedSubject('bfi-webgpu', ['a', 'b'], 'no WebGPU');
  expect(entry.metrics).toEqual({ a: skipped('no WebGPU'), b: skipped('no WebGPU') });
});

test('repeat keeps what succeeded before a failure and reports the failure', async () => {
  const series = await repeat(4, async (i) => {
    if (i === 2) throw new Error('boom');
    return i * 10;
  });
  expect(series).toEqual({ results: [0, 10], error: 'boom' });
});

test('metricOf is measured with partial results and skipped with none', async () => {
  const partial = await repeat(3, async (i) => { if (i === 1) throw new Error('x'); return 5; });
  expect(metricOf(partial, 'ms', (v) => v)).toMatchObject({ status: 'measured', median: 5 });
  const none = await repeat(1, async () => { throw new Error('no GPU'); });
  expect(metricOf(none, 'ms', (v: number) => v)).toEqual(skipped('no GPU'));
});

test('metricOf skips a value the engine did not report, with the given reason', async () => {
  const series = await repeat(2, async () => ({ tps: null as number | null }));
  expect(metricOf(series, 'tok/s', (r) => r.tps, { whenMissing: 'too short' })).toEqual(skipped('too short'));
});

const report = (): PerfReport => {
  const entry = subject('bfi-cpu: Bonsai', { ref: 'r' });
  entry.metrics = {
    timeToFirstTokenMs: measured('ms', [9000], targetFor('timeToFirstTokenMs')!),
    peakJsHeapMB: skipped('not reported'),
  };
  return { runId: 'run', generatedAt: 'now', areas: [{ area: 'inference', startedAt: 'then', environment, subjects: [entry] }] };
};

test('formatTable prints one row per metric with verdicts and skip reasons', () => {
  const table = formatTable(report());
  expect(table).toContain('bfi-cpu: Bonsai');
  expect(table).toContain('9000 ms  [n=1]');
  expect(table).toContain('FAIL (< 5000)');
  expect(table).toContain('skipped: not reported');
  expect(table.split('\n')).toHaveLength(4);
});

test('failedTargets lists only measured metrics that missed', () => {
  expect(failedTargets(report())).toEqual(['inference/bfi-cpu: Bonsai/timeToFirstTokenMs']);
});
