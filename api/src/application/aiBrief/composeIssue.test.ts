import { describe, expect, it } from 'vitest';
import type { StoredItem } from './briefPorts';
import { storedItem } from './briefRepoFake.testUtil';
import {
  MAX_RECOMMENDATIONS,
  composeHeadline,
  composeIssue,
  composeRecommendations,
  composeSummary,
} from './composeIssue';
import { RECOMMENDATION_TEMPLATES } from './radarKeywords';

const item = (n: number, overrides: Partial<StoredItem> = {}): StoredItem =>
  storedItem(n, { id: `id-${n}`, title: `Title ${n}`, ...overrides });

const items = [
  item(1, { category: 'local-inference', relevance: 5, score: 20 }),
  item(2, { category: 'agentic-ai', relevance: 4, score: 18 }),
  item(3, { category: 'agentic-ai', relevance: 2, score: 8 }),
  item(4, { category: 'benchmarks', relevance: 4, score: 15 }),
  item(5, { category: 'ai-security', relevance: 4, score: 14 }),
];

describe('composeHeadline / composeSummary', () => {
  it('builds the headline from the lead title and the number of categories', () => {
    expect(composeHeadline(items)).toBe('Title 1: 5 developments across 4 areas');
    expect(composeHeadline([item(1), item(2), item(3)])).toBe('Title 1: 3 developments across 1 area');
  });

  it('lists the top categories with counts, most frequent first, and names the lead item', () => {
    const summary = composeSummary(items);
    expect(summary).toContain('5 developments');
    expect(summary).toContain('agentic ai (2), local inference (1), benchmarks (1)');
    expect(summary).toContain('Lead item: Title 1 from METR');
  });

  it('regression: general items are counted as developments but never as an area', () => {
    const day = [
      item(1, { category: 'agentic-ai' }),
      item(2, { category: 'general' }),
      item(3, { category: 'general' }),
      item(4, { category: 'general' }),
      item(5, { category: 'ai-memory' }),
    ];
    expect(composeHeadline(day)).toBe('Title 1: 5 developments across 2 areas');
    const summary = composeSummary(day);
    expect(summary).toContain('Most active areas: agentic ai (1), ai memory (1).');
    expect(summary).not.toContain('general');
  });

  it('regression: with no area at all the headline and summary omit the area phrase rather than say "0 areas"', () => {
    const day = [item(1, { category: 'general' }), item(2, { category: 'general' }), item(3, { category: 'general' })];
    expect(composeHeadline(day)).toBe('Title 1: 3 developments');
    expect(composeSummary(day)).not.toContain('Most active areas');
  });
});

describe('composeRecommendations', () => {
  it('maps each of the top relevance>=4 items to its category template, citing that one item', () => {
    const recs = composeRecommendations(items);
    expect(recs).toHaveLength(MAX_RECOMMENDATIONS);
    expect(recs[0]).toMatchObject({ rank: 1, itemIds: ['id-1'] });
    expect(recs[0]!.title).toBe(`${RECOMMENDATION_TEMPLATES['local-inference'].prefix}: Title 1`);
    expect(recs[0]!.rationale).toContain(RECOMMENDATION_TEMPLATES['local-inference'].rationale);
    expect(recs.map((r) => r.itemIds[0])).toEqual(['id-1', 'id-2', 'id-4']);
  });

  it('skips items below relevance 4, but a day with none that relevant still gets its best lead', () => {
    const weak = [item(1, { relevance: 2 }), item(2, { relevance: 3 }), item(3, { relevance: 1 })];
    expect(composeRecommendations(weak).map((r) => r.itemIds)).toEqual([['id-2']]);
  });

  it('regression: a general item gets no recommendation, even with the top relevance', () => {
    const day = [
      item(1, { category: 'general', relevance: 5, score: 30 }),
      item(2, { category: 'agentic-ai', relevance: 4, score: 10 }),
      item(3, { category: 'benchmarks', relevance: 2, score: 5 }),
    ];
    expect(composeRecommendations(day).map((r) => r.itemIds)).toEqual([['id-2']]);
  });

  it('regression: a day of only general items gets no recommendations at all', () => {
    const day = [1, 2, 3].map((n) => item(n, { category: 'general', relevance: 5 - n, score: 10 - n }));
    expect(composeRecommendations(day)).toEqual([]);
  });

  it('regression: a mixed day with nothing strong picks the best recommendable lead, skipping general', () => {
    const day = [
      item(1, { category: 'general', relevance: 3, score: 20 }),
      item(2, { category: 'ai-training', relevance: 2, score: 9 }),
      item(3, { category: 'general', relevance: 3, score: 18 }),
      item(4, { category: 'ai-memory', relevance: 1, score: 4 }),
    ];
    const recs = composeRecommendations(day);
    expect(recs.map((r) => r.itemIds)).toEqual([['id-2']]);
    expect(recs[0]!.title).toBe(`${RECOMMENDATION_TEMPLATES['ai-training'].prefix}: Title 2`);
  });
});

describe('composeIssue', () => {
  it('makes no issue with fewer than three items', () => {
    expect(composeIssue([item(1), item(2)])).toEqual({ ok: false, reason: 'too-few-items' });
  });

  it('regression: general items do not count toward the minimum, so they cannot carry an issue', () => {
    const day = [
      item(1, { category: 'agentic-ai' }),
      item(2, { category: 'ai-memory' }),
      item(3, { category: 'general' }),
      item(4, { category: 'general' }),
      item(5, { category: 'general' }),
    ];
    expect(composeIssue(day)).toEqual({ ok: false, reason: 'too-few-items' });
    expect(composeIssue([...day, item(6, { category: 'benchmarks' })]).ok).toBe(true);
  });

  it('regression: composes a full issue with no model dependency at all (synchronous, no dispatch parameter)', () => {
    const result = composeIssue(items);
    expect(composeIssue.length).toBe(1);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.issue.headline.length).toBeGreaterThan(0);
      expect(result.issue.summary.length).toBeGreaterThan(0);
      expect(result.issue.recommendations.length).toBeGreaterThan(0);
    }
  });
});
