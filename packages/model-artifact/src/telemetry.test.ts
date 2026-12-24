import { describe, expect, it } from 'vitest';
import { MISSING_METRICS_ATTRIBUTE, OWN_MODEL_STAGES, mintTraceId, randomTraceId, startStage, withDownloadSpan, type MetricValue, type OwnModelSpan } from './telemetry';

const fakeClock = (...ticks: number[]) => {
  let i = 0;
  return () => ticks[Math.min(i++, ticks.length - 1)]!;
};

const fullMetrics = (keys: readonly string[]): Record<string, MetricValue> => Object.fromEntries(keys.map((key) => [key, 1]));

describe('OWN_MODEL_STAGES contract', () => {
  it('covers every pipeline stage once, each with a metric schema', () => {
    expect(OWN_MODEL_STAGES.map((s) => s.id)).toEqual(['dataset', 'train', 'artifact', 'eval', 'register', 'download', 'serve', 'route']);
    for (const stage of OWN_MODEL_STAGES) {
      expect(stage.kind).toBe(`own_model.${stage.id}`);
      expect(stage.requiredMetrics.length).toBeGreaterThan(0);
      expect(new Set(stage.requiredMetrics).size).toBe(stage.requiredMetrics.length);
    }
  });

  it.each(OWN_MODEL_STAGES.map((s) => [s.id, s] as const))('%s emits a span on success and on failure', (_id, stage) => {
    const ok = startStage(stage.id, 't'.repeat(32), fakeClock(0, 5)).finish(fullMetrics(stage.requiredMetrics));
    expect(ok.kind).toBe(stage.kind);
    expect(ok.error).toBeUndefined();
    expect(ok.attributes[MISSING_METRICS_ATTRIBUTE]).toBeUndefined();

    const failed = startStage(stage.id, 't'.repeat(32), fakeClock(0, 5)).finish({}, new Error('boom'));
    expect(failed.kind).toBe(stage.kind);
    expect(failed.error).toBe('boom');
  });
});

describe('startStage', () => {
  it('takes its duration and start time from the injected clock', () => {
    const span = startStage('route', 'abc', fakeClock(1_000, 1_250)).finish(fullMetrics(['role', 'candidates', 'chosen', 'reason', 'decisionMs']));
    expect(span.durationMs).toBe(250);
    expect(span.ts).toBe(new Date(1_000).toISOString());
    expect(span.traceId).toBe('abc');
  });

  it('lists missing required keys instead of throwing', () => {
    const span = startStage('register', 'abc', fakeClock(0, 1)).finish({ format: 'gguf' });
    expect(span.attributes).toEqual({ format: 'gguf', [MISSING_METRICS_ATTRIBUTE]: 'live,promotionPassed' });
  });

  it('keeps extra metric values and span extras', () => {
    const keys = OWN_MODEL_STAGES.find((s) => s.id === 'eval')!.requiredMetrics;
    const span = startStage('eval', 'abc', fakeClock(0, 1)).finish({ ...fullMetrics(keys), rougeL: 0.4 }, undefined, { model: 'tenant-x' });
    expect(span.attributes.rougeL).toBe(0.4);
    expect(span.model).toBe('tenant-x');
  });

  it('reports a non-Error failure as text', () => {
    expect(startStage('serve', 'abc', fakeClock(0, 1)).finish({}, 'load refused').error).toBe('load refused');
  });
});

describe('mintTraceId', () => {
  it('is 32 lowercase hex characters from the injected source', () => {
    expect(mintTraceId(() => 0)).toBe('0'.repeat(32));
    expect(mintTraceId(() => 0.999999)).toBe('f'.repeat(32));
    const values = [0.1, 0.5, 0.9];
    let i = 0;
    expect(mintTraceId(() => values[i++ % 3]!)).toMatch(/^[0-9a-f]{32}$/);
  });
});

describe('randomTraceId', () => {
  it('regression: the ONE crypto minter gives a fresh 32-hex W3C trace id each call', () => {
    const a = randomTraceId();
    expect(a).toMatch(/^[0-9a-f]{32}$/);
    expect(randomTraceId()).not.toBe(a);
  });
});

describe('withDownloadSpan', () => {
  const metrics = (digestAlg: string) => () => ({ host: 'test', files: 1, bytes: 3, digestAlg });

  it('posts a verified span with the metrics read at the end, and returns the result', async () => {
    const posted: OwnModelSpan[] = [];
    let alg = 'unknown';
    const result = await withDownloadSpan({ traceId: 't', post: (s) => posted.push(s), clock: fakeClock(0, 25) }, () => metrics(alg)(), async () => {
      alg = 'sha256';
      return 'ok';
    }, { model: 'm' });
    expect(result).toBe('ok');
    expect(posted).toHaveLength(1);
    expect(posted[0]).toMatchObject({ kind: 'own_model.download', traceId: 't', durationMs: 25, model: 'm' });
    expect(posted[0]!.attributes).toMatchObject({ digestAlg: 'sha256', outcome: 'verified' });
    expect(posted[0]!.attributes[MISSING_METRICS_ATTRIBUTE]).toBeUndefined();
  });

  it('posts a failed span carrying the error and rethrows it', async () => {
    const posted: OwnModelSpan[] = [];
    const work = async () => { throw new Error('artifact_digest_mismatch: a.gguf'); };
    await expect(withDownloadSpan({ traceId: 't', post: (s) => posted.push(s), clock: fakeClock(0, 1) }, metrics('sha256'), work)).rejects.toThrow('artifact_digest_mismatch');
    expect(posted[0]!.attributes.outcome).toBe('failed');
    expect(posted[0]!.error).toBe('artifact_digest_mismatch: a.gguf');
  });

  it('runs the download without a span when there is no sink', async () => {
    await expect(withDownloadSpan(undefined, metrics('sha256'), async () => 7)).resolves.toBe(7);
  });
});
