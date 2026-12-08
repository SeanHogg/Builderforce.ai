import { describe, expect, it } from 'vitest';
import type { LlmUsageStats } from '@/lib/adminApi';
import { buildUsageAiSummary, failoverUniformity, stripVendorPrefix } from './usageAiSummary';

const entry = (vendor: string, model: string) => ({ vendor, model, available: true, preferred: false });
const health = {
  llm: { free: [entry('cerebras', 'llama3.1-8b')], pro: [entry('openrouter', 'x/y')] },
} as never;

const mrow = (model: string, vendor: string, requests: number) => ({
  model, vendor, requests, retries: 2, streamed_requests: 1, prompt_tokens: 10, completion_tokens: 5, total_tokens: 15,
});

describe('usageAiSummary', () => {
  it('stripVendorPrefix strips only when the stripped id is in the catalog', () => {
    const ids = new Set(['llama3.1-8b']);
    expect(stripVendorPrefix('cerebras/llama3.1-8b', ids)).toBe('llama3.1-8b');
    expect(stripVendorPrefix('cerebras/unknown', ids)).toBe('cerebras/unknown');
    expect(stripVendorPrefix('x/y', ids)).toBe('x/y');
  });

  it('failoverUniformity flags near-uniform counts only with >= 5 rows', () => {
    expect(failoverUniformity([{ count: 4 }, { count: 4 }, { count: 4 }, { count: 4 }, { count: 4 }]).uniformFailoverArtifact).toBe(true);
    expect(failoverUniformity([{ count: 4 }, { count: 4 }]).uniformFailoverArtifact).toBe(false);
    expect(failoverUniformity([{ count: 1 }, { count: 50 }, { count: 2 }, { count: 90 }, { count: 4 }]).uniformFailoverArtifact).toBe(false);
    expect(failoverUniformity([])).toEqual({ cv: 0, uniformFailoverArtifact: false });
  });

  it('merges prefixed duplicates and computes failureRate from failovers', () => {
    const usage = {
      days: 7,
      totals: {},
      daily: [],
      byModel: [mrow('llama3.1-8b', 'cerebras', 6), mrow('cerebras/llama3.1-8b', 'cerebras', 4)],
      failovers: [{ vendor: 'cerebras', model: 'cerebras/llama3.1-8b', errorCode: 429, count: 10 }],
    } as unknown as LlmUsageStats;
    const s = buildUsageAiSummary(usage, health);
    expect(s.byModel).toHaveLength(1);
    expect(s.byModel[0]).toMatchObject({
      model: 'llama3.1-8b', successfulAnswers: 10, failedAttempts: 10, totalAttempts: 20,
      failureRate: 0.5, avgCascadeDepth: 0.4, inCatalog: true, lowSample: false,
    });
    expect(s.dataQuality.smallSample).toBe(true);
    expect(s.catalog.free[0].vendorFile).toBe('api/src/application/llm/vendors/cerebras.ts');
  });
});
