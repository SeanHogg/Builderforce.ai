import { describe, expect, it } from 'vitest';
import type { LlmUsageStats } from '@/lib/adminApi';
import { aggregateByVendor, dailyBarHeights, rateLimitHits, sortByVendorThen } from './usageAggregates';

const model = (vendor: string, name: string, requests: number) => ({
  vendor, model: name, requests, retries: 1, streamed_requests: 2, prompt_tokens: 3, completion_tokens: 4, total_tokens: 10,
});

const usage = {
  byModel: [model('nvidia', 'a', 5), model('cerebras', 'b', 50), model('cerebras', 'c', 20)],
  failovers: [{ vendor: 'nvidia', model: 'a', errorCode: 429, count: 7 }],
  daily: [],
  totals: {},
} as unknown as LlmUsageStats;

describe('usageAggregates', () => {
  it('aggregateByVendor rolls up models and failovers, busiest vendor first', () => {
    const rows = aggregateByVendor(usage);
    expect(rows.map((r) => r.vendor)).toEqual(['cerebras', 'nvidia']);
    expect(rows[0]).toMatchObject({ modelCount: 2, requests: 70, retries: 2, streamed: 4, totalTokens: 20, failoverCount: 0 });
    expect(rows[1].failoverCount).toBe(7);
  });

  it('aggregateByVendor returns [] without a payload', () => {
    expect(aggregateByVendor(null)).toEqual([]);
  });

  it('sortByVendorThen groups by vendor A-Z then metric desc', () => {
    const sorted = sortByVendorThen(usage.byModel, (m) => m.requests);
    expect(sorted.map((m) => m.model)).toEqual(['b', 'c', 'a']);
  });

  it('rateLimitHits sums only 429 counts', () => {
    expect(rateLimitHits([{ errorCode: 429, count: 3 }, { errorCode: 500, count: 9 }, { errorCode: 429, count: 4 }])).toBe(7);
  });

  it('dailyBarHeights scales to the busiest day with a 4% floor', () => {
    const all = [{ requests: 200 }, { requests: 100 }, { requests: 0 }];
    expect(dailyBarHeights(all, all)).toEqual([100, 50, 4]);
  });
});
