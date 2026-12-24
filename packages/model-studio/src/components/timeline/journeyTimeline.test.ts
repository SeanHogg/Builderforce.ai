import { describe, expect, it } from 'vitest';
import { OWN_MODEL_STAGES } from '@builderforce/model-artifact';
import type { ModelArtifactView, TelemetrySpanRow } from '../../client';
import { buildJourneyTimeline, compareJourneys, lineageKey, previousArtifactOf } from './journeyTimeline';

const T0 = Date.parse('2026-12-01T10:00:00.000Z');

function span(kind: string, offsetMs: number, durationMs: number, attributes: TelemetrySpanRow['attributes'] = {}, error: string | null = null): TelemetrySpanRow {
  return { traceId: 't1', kind, ts: new Date(T0 + offsetMs).toISOString(), durationMs, error, attributes };
}

function artifact(id: string, createdAt: string, over: Partial<ModelArtifactView> = {}): ModelArtifactView {
  return {
    id, format: 'lora-adapter', architecture: 'qwen2', baseArtifactId: null, baseHfRepo: 'Qwen/Qwen2.5-0.5B', adapterOf: null,
    license: 'apache-2.0', sourceJobId: null, sourceDatasetId: null, traceId: `trace-${id}`, manifest: { files: [] } as never, createdAt, ...over,
  };
}

describe('buildJourneyTimeline', () => {
  it('orders rows by the stage registry and places runs on the journey clock', () => {
    const timeline = buildJourneyTimeline([
      span('own_model.train', 1000, 4000),
      span('own_model.dataset', 0, 500),
      span('not_own_model.thing', 0, 99999),
    ]);
    expect(timeline.rows.map((r) => r.stage)).toEqual(OWN_MODEL_STAGES.map((s) => s.id));
    expect(timeline.rows[0]!.runs[0]!.offsetMs).toBe(0);
    expect(timeline.rows[1]!.runs[0]!.offsetMs).toBe(1000);
    expect(timeline.totalMs).toBe(5000);
    expect(timeline.rows.find((r) => r.stage === 'serve')!.runs).toEqual([]);
  });

  it('marks a failed stage and keeps its error', () => {
    const timeline = buildJourneyTimeline([span('own_model.eval', 0, 10, {}, 'engine crashed')]);
    expect(timeline.failedStages).toEqual(['eval']);
    const run = timeline.rows.find((r) => r.stage === 'eval')!.runs[0]!;
    expect(run.failed).toBe(true);
    expect(run.error).toBe('engine crashed');
  });

  it('lists missing metrics: the declared ones and the absent required keys, never invented values', () => {
    const timeline = buildJourneyTimeline([span('own_model.register', 0, 5, { format: 'gguf', missingMetrics: 'promotionPassed', extra: 1 })]);
    const run = timeline.rows.find((r) => r.stage === 'register')!.runs[0]!;
    expect(run.missing.sort()).toEqual(['live', 'promotionPassed']);
    expect(run.metrics).toEqual([
      { key: 'format', value: 'gguf' },
      { key: 'live', value: null },
      { key: 'promotionPassed', value: null },
      { key: 'extra', value: 1 },
    ]);
  });

  it('keeps every run of a repeated stage, latest first', () => {
    const timeline = buildJourneyTimeline([span('own_model.serve', 0, 1), span('own_model.serve', 500, 1)]);
    expect(timeline.rows.find((r) => r.stage === 'serve')!.runs.map((r) => r.offsetMs)).toEqual([500, 0]);
  });

  it('is empty for no spans', () => {
    const timeline = buildJourneyTimeline([]);
    expect(timeline.totalMs).toBe(0);
    expect(timeline.rows.every((r) => r.runs.length === 0)).toBe(true);
  });
});

describe('compareJourneys', () => {
  it('gives the signed change and percentage per shared numeric metric, plus the duration', () => {
    const current = buildJourneyTimeline([span('own_model.train', 0, 3000, { tokensPerSec: 150, method: 'lora' })]);
    const previous = buildJourneyTimeline([span('own_model.train', 0, 2000, { tokensPerSec: 100, method: 'lora' })]);
    const deltas = compareJourneys(current, previous);
    expect(deltas).toContainEqual({ stage: 'train', key: 'durationMs', current: 3000, previous: 2000, delta: 1000, deltaPct: 50 });
    expect(deltas).toContainEqual({ stage: 'train', key: 'tokensPerSec', current: 150, previous: 100, delta: 50, deltaPct: 50 });
    expect(deltas.some((d) => d.key === 'method')).toBe(false);
  });

  it('has no percentage when the previous value is zero', () => {
    const current = buildJourneyTimeline([span('own_model.eval', 0, 10, { rows: 4 })]);
    const previous = buildJourneyTimeline([span('own_model.eval', 0, 10, { rows: 0 })]);
    expect(compareJourneys(current, previous).find((d) => d.key === 'rows')).toEqual({ stage: 'eval', key: 'rows', current: 4, previous: 0, delta: 4, deltaPct: null });
  });
});

describe('previousArtifactOf', () => {
  it('picks the latest earlier artifact of the same format and base', () => {
    const a1 = artifact('a1', '2026-11-01T00:00:00Z');
    const a2 = artifact('a2', '2026-11-05T00:00:00Z');
    const other = artifact('o1', '2026-11-06T00:00:00Z', { format: 'gguf' });
    const a3 = artifact('a3', '2026-11-10T00:00:00Z');
    expect(previousArtifactOf([a1, a2, other, a3], a3)?.id).toBe('a2');
    expect(previousArtifactOf([a1, a2, other, a3], a1)).toBeNull();
    expect(lineageKey(a1)).toBe('lora-adapter|Qwen/Qwen2.5-0.5B');
  });
});
