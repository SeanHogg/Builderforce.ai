import { beforeEach, describe, expect, it, vi } from 'vitest';

const llm = vi.hoisted(() => ({ completeJson: vi.fn() }));
vi.mock('../llm/completeJson', async (orig) => ({
  ...(await orig<typeof import('../llm/completeJson')>()),
  completeJson: llm.completeJson,
}));
const reported = vi.hoisted(() => ({ reportCaughtError: vi.fn() }));
vi.mock('../observability/caughtErrorReporter', () => reported);

import type { StoredItem } from './briefPorts';
import { composeIssue, parseComposition } from './composeIssue';

const dispatch = { kind: 'ide', env: {} } as never;

const item = (n: number): StoredItem => ({
  id: `id-${n}`,
  sourceKey: 'metr',
  fingerprint: `fp${n}`,
  url: `https://example.test/${n}`,
  title: `Title ${n}`,
  publishedAt: null,
  discoveredAt: '2026-12-04T06:00:00.000Z',
  category: 'agentic-ai',
  summary: 'S',
  whyItMatters: 'W',
  evidence: 'claim',
  maturity: 'prototype',
  novelty: 3,
  relevance: 3,
  repoUrl: null,
  license: null,
  benchmark: null,
  score: 10,
});

const items = [item(1), item(2), item(3), item(4)];

beforeEach(() => vi.clearAllMocks());

describe('parseComposition', () => {
  it('maps cited keys back to item ids and ranks the recommendations', () => {
    const parsed = parseComposition({
      headline: ' Agents ship ', summary: 'Three things.',
      recommendations: [
        { title: 'A', rationale: 'Because', itemKeys: ['i1', 'i3', 'i1'] },
        { title: 'B', rationale: 'Because', itemKeys: ['i2'] },
      ],
    }, items);
    expect(parsed).toEqual({
      headline: 'Agents ship',
      summary: 'Three things.',
      recommendations: [
        { rank: 1, title: 'A', rationale: 'Because', itemIds: ['id-1', 'id-3'] },
        { rank: 2, title: 'B', rationale: 'Because', itemIds: ['id-2'] },
      ],
    });
  });

  it('drops a recommendation that cites no real item and keeps at most three', () => {
    const rec = (title: string, itemKeys: string[]) => ({ title, rationale: 'r', itemKeys });
    const parsed = parseComposition({
      headline: 'H', summary: 'S',
      recommendations: [rec('ghost', ['i99']), rec('a', ['i1']), rec('b', ['i1']), rec('c', ['i1']), rec('d', ['i1'])],
    }, items);
    expect(parsed?.recommendations.map((r) => r.title)).toEqual(['a', 'b', 'c']);
  });

  it('is null without a headline, a summary or any supported recommendation', () => {
    expect(parseComposition({ headline: '', summary: 'S', recommendations: [] }, items)).toBeNull();
    expect(parseComposition({ headline: 'H', summary: null, recommendations: [] }, items)).toBeNull();
    expect(parseComposition({ headline: 'H', summary: 'S', recommendations: [{ title: 't', rationale: 'r', itemKeys: ['zz'] }] }, items)).toBeNull();
    expect(parseComposition('nope', items)).toBeNull();
  });
});

describe('composeIssue', () => {
  it('makes no issue and no model call with fewer than three items', async () => {
    expect(await composeIssue(dispatch, [item(1), item(2)])).toEqual({ ok: false, reason: 'too-few-items' });
    expect(llm.completeJson).not.toHaveBeenCalled();
  });

  it('returns the composed issue from one model call', async () => {
    const composed = { headline: 'H', summary: 'S', recommendations: [{ rank: 1, title: 't', rationale: 'r', itemIds: ['id-1'] }] };
    llm.completeJson.mockResolvedValueOnce({ ok: true, value: composed });
    expect(await composeIssue(dispatch, items)).toEqual({ ok: true, issue: composed });
    expect(llm.completeJson).toHaveBeenCalledTimes(1);
    expect(llm.completeJson.mock.calls[0]![0]).toEqual(dispatch);
  });

  it('reports a failed composition and returns llm-failed', async () => {
    llm.completeJson.mockResolvedValueOnce({ ok: false, reason: 'invalid', detail: 'bad shape' });
    expect(await composeIssue(dispatch, items)).toEqual({ ok: false, reason: 'llm-failed' });
    expect(reported.reportCaughtError).toHaveBeenCalledTimes(1);
  });
});
