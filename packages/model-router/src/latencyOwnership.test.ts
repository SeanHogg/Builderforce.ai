import { LATENCY_SAMPLE_WINDOW as RP_WINDOW, MAX_FAILOVER_LATENCY_RATIO as RP_RATIO, p50 as rpP50 } from '@builderforce/run-policy';
import { beforeEach, describe, expect, it } from 'vitest';
import { LATENCY_SAMPLE_WINDOW, MAX_FAILOVER_LATENCY_RATIO, clearLatency, latencyDemotion, latencySnapshot, p50, recordLatency } from './index.js';

beforeEach(() => clearLatency());

describe('regression: the latency rule has ONE owner (run-policy)', () => {
  it('re-exports run-policy’s constants and median rather than redefining them', () => {
    expect(LATENCY_SAMPLE_WINDOW).toBe(RP_WINDOW);
    expect(MAX_FAILOVER_LATENCY_RATIO).toBe(RP_RATIO);
    expect(p50).toBe(rpP50);
  });

  it('the store bounds samples by run-policy’s window and ignores bad input', () => {
    for (let i = 0; i < RP_WINDOW + 3; i++) recordLatency('m', i);
    recordLatency('m', -1);
    recordLatency('', 5);
    expect(latencySnapshot()['m']).toHaveLength(RP_WINDOW);
    expect(latencySnapshot()['']).toBeUndefined();
  });

  it('latencyDemotion demotes exactly at run-policy’s ratio', () => {
    const samples = { primary: [100], within: [100 * RP_RATIO], over: [100 * RP_RATIO + 1] };
    const input = { primary: 'primary', latency: samples };
    expect(latencyDemotion('within', input)).toBe(0);
    expect(latencyDemotion('over', input)).toBe(1);
    expect(latencyDemotion('over', { ...input, primaryUnavailable: true })).toBe(0);
    expect(latencyDemotion('unmeasured', input)).toBe(0);
  });
});
