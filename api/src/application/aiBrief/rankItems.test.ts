import { describe, expect, it } from 'vitest';
import type { RadarCategory } from '@builderforce/ai-brief-contract';
import type { StoredItem } from './briefPorts';
import { ISSUE_ITEM_LIMIT, MIN_ISSUE_ITEMS, PER_CATEGORY_LIMIT, countsTowardIssue, scoreItem, selectIssueItems } from './rankItems';

const NOW = new Date('2026-12-04T09:00:00Z');

function item(id: string, overrides: Partial<StoredItem> = {}): StoredItem {
  const base: StoredItem = {
    id,
    sourceKey: 's',
    fingerprint: id,
    url: `https://example.test/${id}`,
    title: id,
    publishedAt: null,
    discoveredAt: '2026-12-04T06:00:00.000Z',
    category: 'llm-innovation',
    summary: 's',
    whyItMatters: 'w',
    evidence: 'unknown',
    maturity: 'research',
    novelty: 1,
    relevance: 1,
    repoUrl: null,
    license: null,
    benchmark: null,
    score: 0,
    corroborations: 0,
  };
  const merged = { ...base, ...overrides };
  return { ...merged, score: overrides.score ?? scoreItem(merged) };
}

describe('scoreItem', () => {
  it('is relevance*2 + novelty + maturityWeight + evidenceWeight', () => {
    expect(scoreItem({ relevance: 4, novelty: 3, maturity: 'beta', evidence: 'verified' })).toBe(8 + 3 + 2 + 3);
    expect(scoreItem({ relevance: 0, novelty: 0, maturity: 'research', evidence: 'unknown' })).toBe(0);
    expect(scoreItem({ relevance: 5, novelty: 5, maturity: 'production', evidence: 'claim' })).toBe(10 + 5 + 3 + 1);
  });
});

describe('selectIssueItems', () => {
  it('orders by score and breaks ties by newest discovery then id', () => {
    const picked = selectIssueItems([
      item('b', { relevance: 3, discoveredAt: '2026-12-04T05:00:00.000Z', category: 'agentic-ai' }),
      item('a', { relevance: 3, discoveredAt: '2026-12-04T05:00:00.000Z', category: 'ai-memory' }),
      item('c', { relevance: 3, discoveredAt: '2026-12-04T07:00:00.000Z', category: 'benchmarks' }),
      item('top', { relevance: 5, category: 'agi-si' }),
    ], NOW);
    expect(picked.map((i) => i.id)).toEqual(['top', 'c', 'a', 'b']);
  });

  it('allows at most three per category', () => {
    const items = Array.from({ length: 6 }, (_, i) => item(`x${i}`, { relevance: 5 - i % 2 }));
    items.push(item('other', { relevance: 0, category: 'benchmarks' }));
    const picked = selectIssueItems(items, NOW);
    expect(picked.filter((i) => i.category === 'llm-innovation')).toHaveLength(PER_CATEGORY_LIMIT);
    expect(picked.map((i) => i.id)).toContain('other');
  });

  it('caps the issue at twelve items', () => {
    const categories: RadarCategory[] = ['llm-innovation', 'local-inference', 'agentic-ai', 'ai-memory', 'ai-training', 'runtime-innovation'];
    const items = categories.flatMap((category) => [0, 1, 2].map((n) => item(`${category}-${n}`, { category })));
    expect(selectIssueItems(items, NOW)).toHaveLength(ISSUE_ITEM_LIMIT);
  });

  it('ignores items discovered more than 36 hours ago', () => {
    const picked = selectIssueItems([
      item('fresh'),
      item('stale', { discoveredAt: '2026-12-02T20:00:00.000Z', relevance: 5 }),
    ], NOW);
    expect(picked.map((i) => i.id)).toEqual(['fresh']);
  });

  it('regression: a general item ranks after every recommendable item, so it never leads the issue', () => {
    const picked = selectIssueItems([
      item('general-top', { relevance: 5, category: 'general' }),
      item('weak', { relevance: 0, category: 'benchmarks' }),
      item('mid', { relevance: 2, category: 'agentic-ai' }),
      item('general-low', { relevance: 1, category: 'general' }),
    ], NOW);
    expect(picked.map((i) => i.id)).toEqual(['mid', 'weak', 'general-top', 'general-low']);
  });

  it('regression: general items only fill slots the radar areas leave, and keep the per-category limit', () => {
    const categories: RadarCategory[] = ['llm-innovation', 'local-inference', 'agentic-ai', 'ai-memory'];
    const radar = categories.flatMap((category) => [0, 1, 2].map((n) => item(`${category}-${n}`, { category })));
    const general = [0, 1, 2, 3].map((n) => item(`general-${n}`, { category: 'general', relevance: 5 }));
    const picked = selectIssueItems([...general, ...radar], NOW);
    expect(picked).toHaveLength(ISSUE_ITEM_LIMIT);
    expect(picked.some((i) => i.category === 'general')).toBe(false);

    const sparse = selectIssueItems([...general, item('only-radar', { category: 'ai-training' })], NOW);
    expect(sparse[0]!.id).toBe('only-radar');
    expect(sparse.filter((i) => i.category === 'general')).toHaveLength(PER_CATEGORY_LIMIT);
  });

  it('regression: only recommendable items count toward MIN_ISSUE_ITEMS', () => {
    const day = [
      item('a', { category: 'agentic-ai' }),
      item('b', { category: 'ai-memory' }),
      item('g1', { category: 'general' }),
      item('g2', { category: 'general' }),
    ];
    expect(countsTowardIssue(day)).toBe(2);
    expect(countsTowardIssue(day)).toBeLessThan(MIN_ISSUE_ITEMS);
  });

  it('does not mutate its input', () => {
    const items = [item('a', { relevance: 1 }), item('b', { relevance: 5 })];
    selectIssueItems(items, NOW);
    expect(items.map((i) => i.id)).toEqual(['a', 'b']);
  });
});
