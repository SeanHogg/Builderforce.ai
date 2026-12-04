import { beforeEach, describe, expect, it, vi } from 'vitest';

const llm = vi.hoisted(() => ({ completeJson: vi.fn() }));
vi.mock('../llm/completeJson', async (orig) => ({
  ...(await orig<typeof import('../llm/completeJson')>()),
  completeJson: llm.completeJson,
}));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));

import type { FetchersByKind, RawCandidate, SourceFetcher } from './briefPorts';
import type { BriefSource } from './briefSources';
import { describeDailyBrief, runDailyBrief } from './runDailyBrief';
import { FakeBriefRepo } from './briefRepoFake.testUtil';

const NOW = new Date('2026-12-04T09:00:00Z');
const DATE = '2026-12-04';

const sources: BriefSource[] = [
  { key: 'metr', label: 'METR', group: 'models-benchmarks', kind: 'rss', url: 'https://metr.test/feed', homepage: 'https://metr.test' },
];

const feed = (n: number): RawCandidate => ({
  url: `https://metr.test/post-${n}`, title: `Post ${n}`, publishedAt: '2026-12-04T05:00:00.000Z', summary: 'text',
});

const CATEGORIES = ['llm-innovation', 'local-inference', 'agentic-ai', 'ai-memory'] as const;

/** The assessor answers every batch item; the composer answers once. */
function stubModel() {
  llm.completeJson.mockImplementation(async (_dispatch: unknown, request: { useCase: string; user: string }) => {
    if (request.useCase === 'ai-brief-assess') {
      const batch = JSON.parse(request.user) as Array<{ index: number }>;
      return {
        ok: true,
        value: batch.map(({ index }) => ({
          index, category: CATEGORIES[index % CATEGORIES.length], summary: 'S', whyItMatters: 'W',
          evidence: 'claim', maturity: 'prototype', novelty: 3, relevance: 3, repoUrl: null, license: null, benchmark: null,
        })),
      };
    }
    return {
      ok: true,
      value: { headline: 'Today', summary: 'Summary.', recommendations: [{ rank: 1, title: 'Try', rationale: 'Because', itemIds: ['item-0001'] }] },
    };
  });
}

let repo: FakeBriefRepo;
let onPublished: ReturnType<typeof vi.fn<() => Promise<void>>>;
let fetched: RawCandidate[];

function deps() {
  const fetcher: SourceFetcher = async () => fetched;
  const fetchers: FetchersByKind = { rss: fetcher, arxiv: fetcher, 'hf-daily-papers': fetcher, 'github-search': fetcher, 'openrouter-models': fetcher };
  return { repo, fetchers, sources, dispatch: { kind: 'ide', env: {} } as never, onPublished, now: NOW };
}

beforeEach(() => {
  vi.clearAllMocks();
  repo = new FakeBriefRepo();
  repo.clock = () => '2026-12-04T08:00:00.000Z';
  onPublished = vi.fn(async () => {});
  fetched = [feed(1), feed(2), feed(3), feed(4)];
  stubModel();
});

describe('runDailyBrief', () => {
  it('collects, assesses, publishes one issue for the UTC date and then bumps the cache', async () => {
    const result = await runDailyBrief(deps());

    expect(result).toMatchObject({ date: DATE, status: 'published', fetched: 4, newCandidates: 4, assessed: 4, issueItems: 4, failedBatches: 0 });
    const issue = await repo.publishedIssueByDate(DATE);
    expect(issue?.headline).toBe('Today');
    expect(issue?.items).toHaveLength(4);
    expect(issue?.recommendations[0]?.itemIds).toEqual(['item-0001']);
    expect(onPublished).toHaveBeenCalledTimes(1);
    expect(describeDailyBrief(result)).toBe(
      'fetched 4, new 4, assessed 4, dropped 0, failed-batches 0, failed-sources 0, issue 2026-12-04 (4 items)',
    );
  });

  it('regression: a second run the same UTC date does nothing - no fetch, no model call, no second issue', async () => {
    await runDailyBrief(deps());
    llm.completeJson.mockClear();
    onPublished.mockClear();
    const fetcher = vi.fn(async () => fetched);
    const again = await runDailyBrief({
      ...deps(),
      fetchers: { rss: fetcher, arxiv: fetcher, 'hf-daily-papers': fetcher, 'github-search': fetcher, 'openrouter-models': fetcher },
    });

    expect(again.status).toBe('already-published');
    expect(fetcher).not.toHaveBeenCalled();
    expect(llm.completeJson).not.toHaveBeenCalled();
    expect(onPublished).not.toHaveBeenCalled();
    expect(repo.publishCalls).toBe(1);
    expect(describeDailyBrief(again)).toBe('issue 2026-12-04 already published');
  });

  it('makes no issue when fewer than three items qualify, and says so', async () => {
    fetched = [feed(1), feed(2)];
    const result = await runDailyBrief(deps());

    expect(result).toMatchObject({ status: 'no-issue', noIssueReason: 'too-few-items', assessed: 2 });
    expect(repo.publishCalls).toBe(0);
    expect(onPublished).not.toHaveBeenCalled();
    expect(describeDailyBrief(result)).toContain('fewer than 3 qualifying items');
  });

  it('keeps assessed items in the library when composition fails, and publishes nothing', async () => {
    llm.completeJson.mockImplementation(async (_d: unknown, request: { useCase: string; user: string }) => {
      if (request.useCase === 'ai-brief-assess') {
        const batch = JSON.parse(request.user) as Array<{ index: number }>;
        return {
          ok: true,
          value: batch.map(({ index }) => ({
            index, category: 'agentic-ai', summary: 'S', whyItMatters: 'W', evidence: 'claim', maturity: 'beta',
            novelty: 1, relevance: 1, repoUrl: null, license: null, benchmark: null,
          })),
        };
      }
      return { ok: false, reason: 'gateway', detail: 'down' };
    });
    const result = await runDailyBrief(deps());

    expect(result).toMatchObject({ status: 'no-issue', noIssueReason: 'llm-failed' });
    expect(repo.items).toHaveLength(4);
    expect(repo.publishCalls).toBe(0);
    expect(onPublished).not.toHaveBeenCalled();
  });

  it('counts failed assessment batches and still composes from what is already in the library', async () => {
    repo.items.push(
      ...[1, 2, 3].map((n) => ({
        id: `old-${n}`, sourceKey: 'metr', fingerprint: `old${n}`, url: `https://x.test/${n}`, title: `Old ${n}`, publishedAt: null,
        discoveredAt: '2026-12-04T01:00:00.000Z', category: CATEGORIES[n % 4]!, summary: 'S', whyItMatters: 'W', evidence: 'claim' as const,
        maturity: 'beta' as const, novelty: 2, relevance: 2, repoUrl: null, license: null, benchmark: null, score: 9,
      })),
    );
    llm.completeJson.mockImplementation(async (_d: unknown, request: { useCase: string }) =>
      request.useCase === 'ai-brief-assess'
        ? { ok: false, reason: 'gateway', status: 500, detail: 'x' }
        : { ok: true, value: { headline: 'H', summary: 'S', recommendations: [{ rank: 1, title: 't', rationale: 'r', itemIds: ['old-1'] }] } },
    );
    const result = await runDailyBrief(deps());

    expect(result).toMatchObject({ status: 'published', failedBatches: 1, assessed: 0, issueItems: 3 });
    expect(describeDailyBrief(result)).toContain('failed-batches 1');
  });

  it('counts failed sources in the summary and carries on', async () => {
    const failing: SourceFetcher = async () => { throw new Error('boom'); };
    const result = await runDailyBrief({
      ...deps(),
      fetchers: { rss: failing, arxiv: failing, 'hf-daily-papers': failing, 'github-search': failing, 'openrouter-models': failing },
    });
    expect(result.failedSources).toBe(1);
    expect(result.status).toBe('no-issue');
  });
});
