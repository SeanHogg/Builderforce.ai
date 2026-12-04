import { beforeEach, describe, expect, it, vi } from 'vitest';

const reported = vi.hoisted(() => ({ reportCaughtError: vi.fn() }));
vi.mock('../observability/caughtErrorReporter', () => reported);

import type { FetchersByKind, RawCandidate, SourceFetcher } from './briefPorts';
import type { BriefSource } from './briefSources';
import { MAX_NEW_CANDIDATES, SOURCE_TIMEOUT_MS, collectCandidates } from './collectCandidates';
import { fingerprintUrl } from './canonicalUrl';
import { FakeBriefRepo } from './briefRepoFake.testUtil';

const NOW = new Date('2026-12-04T09:00:00Z');

const source = (key: string, kind: BriefSource['kind'] = 'rss'): BriefSource => ({
  key, label: key, group: 'research', kind, url: `https://${key}.test/feed`, homepage: `https://${key}.test`,
});

const raw = (url: string, hoursAgo: number | null = 1, title = url): RawCandidate => ({
  url,
  title,
  publishedAt: hoursAgo === null ? null : new Date(NOW.getTime() - hoursAgo * 3_600_000).toISOString(),
  summary: 'text',
});

function fetchersReturning(byKey: Record<string, RawCandidate[] | Error>): FetchersByKind {
  const fetcher: SourceFetcher = async (src) => {
    const out = byKey[src.key];
    if (out instanceof Error) throw out;
    return out ?? [];
  };
  return { rss: fetcher, arxiv: fetcher, 'hf-daily-papers': fetcher, 'github-search': fetcher, 'openrouter-models': fetcher };
}

let repo: FakeBriefRepo;
beforeEach(() => {
  vi.clearAllMocks();
  repo = new FakeBriefRepo();
});

describe('collectCandidates', () => {
  it('reports a failing source by key, keeps the rest, and counts it', async () => {
    const result = await collectCandidates({
      repo,
      sources: [source('a'), source('b')],
      fetchers: fetchersReturning({ a: new Error('feed 503'), b: [raw('https://b.test/1')] }),
      now: NOW,
    });
    expect(result.failures).toEqual([{ sourceKey: 'a', message: 'feed 503' }]);
    expect(result.candidates.map((c) => c.sourceKey)).toEqual(['b']);
    expect(reported.reportCaughtError).toHaveBeenCalledTimes(1);
    expect(reported.reportCaughtError.mock.calls[0]![1]).toMatchObject({ context: { sourceKey: 'a' } });
  });

  it('gives every fetcher its own abort signal for the 10 second timeout', async () => {
    const seen: AbortSignal[] = [];
    const fetcher: SourceFetcher = async (_src, ctx) => { seen.push(ctx.signal); return []; };
    await collectCandidates({
      repo,
      sources: [source('a'), source('b')],
      fetchers: { rss: fetcher, arxiv: fetcher, 'hf-daily-papers': fetcher, 'github-search': fetcher, 'openrouter-models': fetcher },
      now: NOW,
    });
    expect(SOURCE_TIMEOUT_MS).toBe(10_000);
    expect(seen).toHaveLength(2);
    expect(seen[0]).not.toBe(seen[1]);
    expect(seen.every((signal) => signal.aborted === false)).toBe(true);
  });

  it('skips fingerprints already stored and repeats within the run', async () => {
    const known = await fingerprintUrl('https://a.test/known');
    repo.items.push({ fingerprint: known! } as never);
    const result = await collectCandidates({
      repo,
      sources: [source('a'), source('b')],
      fetchers: fetchersReturning({
        a: [raw('https://a.test/known'), raw('https://a.test/new?utm_source=x')],
        b: [raw('https://a.test/new#frag')],
      }),
      now: NOW,
    });
    expect(result.candidates.map((c) => c.url)).toEqual(['https://a.test/new?utm_source=x']);
    expect(result.alreadyKnown).toBe(1);
    expect(result.fetched).toBe(3);
  });

  it('drops untitled, non-http and over-14-day-old items but keeps undated ones', async () => {
    const result = await collectCandidates({
      repo,
      sources: [source('a')],
      fetchers: fetchersReturning({
        a: [
          raw('https://a.test/old', 24 * 15),
          raw('https://a.test/blank', 1, '   '),
          raw('mailto:x@y.z'),
          raw('https://a.test/undated', null),
          raw('https://a.test/fresh', 2),
        ],
      }),
      now: NOW,
    });
    expect(result.candidates.map((c) => c.url)).toEqual(['https://a.test/fresh', 'https://a.test/undated']);
  });

  it('caps at 60 and balances round-robin so one prolific source cannot crowd out the rest', async () => {
    const many = Array.from({ length: 80 }, (_, i) => raw(`https://big.test/${i}`, 1 + i / 100));
    const result = await collectCandidates({
      repo,
      sources: [source('big'), source('small')],
      fetchers: fetchersReturning({ big: many, small: [raw('https://small.test/1'), raw('https://small.test/2')] }),
      now: NOW,
    });
    expect(result.candidates).toHaveLength(MAX_NEW_CANDIDATES);
    expect(result.candidates.slice(0, 4).map((c) => c.url)).toEqual([
      'https://big.test/0', 'https://small.test/1', 'https://big.test/1', 'https://small.test/2',
    ]);
    expect(result.candidates.filter((c) => c.sourceKey === 'small')).toHaveLength(2);
  });

  it('keeps the newest of each source', async () => {
    const result = await collectCandidates({
      repo,
      sources: [source('a')],
      fetchers: fetchersReturning({ a: [raw('https://a.test/older', 10), raw('https://a.test/newer', 1)] }),
      now: NOW,
    });
    expect(result.candidates.map((c) => c.url)).toEqual(['https://a.test/newer', 'https://a.test/older']);
  });
});
