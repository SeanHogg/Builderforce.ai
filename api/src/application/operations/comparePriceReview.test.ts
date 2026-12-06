import { describe, expect, it } from 'vitest';
import { COMPETITOR_PRICING } from '@builderforce/compare-pricing';
import {
  competitorPriceReviewSummary,
  describePriceReviews,
  duePriceReviews,
  type PricingReviewRow,
} from './comparePriceReview';
import { findOperation } from './operationRegistry';

const NOW = new Date('2026-12-10T15:30:00Z');
const row = (key: string, reviewBy: string): PricingReviewRow => ({
  key, source: `https://example.com/${key}`, observed: '2026-11-20', reviewBy,
});

describe('duePriceReviews', () => {
  it('lists rows whose reviewBy is within 7 days, soonest first', () => {
    const due = duePriceReviews([row('far', '2026-12-30'), row('edge', '2026-12-17'), row('soon', '2026-12-11')], NOW);
    expect(due.map((r) => r.key)).toEqual(['soon', 'edge']);
    expect(due.map((r) => r.daysLeft)).toEqual([1, 7]);
  });

  it('leaves out a row more than 7 days away', () => {
    expect(duePriceReviews([row('later', '2026-12-18')], NOW)).toEqual([]);
  });

  it('regression: an already-expired row is listed as overdue, not dropped', () => {
    const due = duePriceReviews([row('old', '2026-12-01')], NOW);
    expect(due).toHaveLength(1);
    expect(due[0]!.daysLeft).toBeLessThan(0);
    expect(describePriceReviews(due)).toContain('OVERDUE');
  });

  it('regression: a row whose date does not parse is reported, never skipped', () => {
    expect(duePriceReviews([row('bad', 'soon')], NOW).map((r) => r.key)).toEqual(['bad']);
  });

  it('counts whole UTC days, so the time of day does not move the window', () => {
    const lateNight = new Date('2026-12-10T23:59:59Z');
    expect(duePriceReviews([row('edge', '2026-12-17')], lateNight)).toHaveLength(1);
    expect(duePriceReviews([row('out', '2026-12-18')], lateNight)).toHaveLength(0);
  });
});

describe('describePriceReviews', () => {
  it('names each due row with its source link and the PR instruction', () => {
    const text = describePriceReviews(duePriceReviews([row('lovable', '2026-12-12')], NOW))!;
    expect(text).toContain('lovable');
    expect(text).toContain('https://example.com/lovable');
    expect(text).toContain('competitorPricing.json');
  });

  it('is null when nothing is due, so a quiet pass stays quiet', () => {
    expect(describePriceReviews([])).toBeNull();
  });
});

describe('the shipped rows and the registered operation', () => {
  it('reports every shipped row once the window reaches their review date', () => {
    const summary = competitorPriceReviewSummary(new Date('2027-01-01T00:00:00Z'));
    for (const { key } of COMPETITOR_PRICING) expect(summary).toContain(key);
  });

  it('registers compare-price-review as a manual insights operation that runs without a database', async () => {
    const op = findOperation('compare-price-review');
    expect(op?.group).toBe('insights');
    expect(op?.mode).toBe('manual');
    const result = await op!.run({} as never);
    expect(result.summary === null || result.summary.includes('competitor price row')).toBe(true);
  });
});
