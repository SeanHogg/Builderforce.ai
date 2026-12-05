import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));

import type { FetchersByKind, RawCandidate, SourceFetcher, SourceRunRecord } from './briefPorts';
import type { BriefSource } from './briefSources';
import { MAX_COLLECTED_PER_STAGE, SOURCE_MAX_ATTEMPTS, SOURCE_RETRY_AFTER_MS, collectStage, planSourceReads } from './collectStage';
import { fingerprintUrl } from './canonicalUrl';
import { FakeBriefRepo } from './briefRepoFake.testUtil';
import { FakeStagingRepo } from './briefStagingFake.testUtil';
import * as collectStageModule from './collectStage';

const NOW = new Date('2026-12-05T10:00:00Z');
const DATE = '2026-12-05';

const source = (key: string): BriefSource => ({
  key, label: key, group: 'models-benchmarks', kind: 'rss', url: `https://${key}.test/feed`, homepage: `https://${key}.test`,
});

const post = (host: string, n: number, title = `Distinct topic ${host} number ${n} alpha${n} beta${n}`): RawCandidate => ({
  url: `https://${host}.test/post-${n}`,
  title,
  publishedAt: '2026-12-05T05:00:00.000Z',
  summary: 'text',
});

const run = (sourceKey: string, over: Partial<SourceRunRecord> = {}): SourceRunRecord => ({
  sourceKey, runDate: DATE, status: 'ok', items: 0, attempts: 1, error: null, fetchedAt: NOW.toISOString(), ...over,
});

let repo: FakeBriefRepo;
let staging: FakeStagingRepo;
let feeds: Record<string, RawCandidate[] | Error>;

const fetchers = (): FetchersByKind => {
  const fetcher: SourceFetcher = async (src) => {
    const out = feeds[src.key];
    if (out instanceof Error) throw out;
    return out ?? [];
  };
  return { rss: fetcher, arxiv: fetcher, 'hf-daily-papers': fetcher, 'github-search': fetcher, 'openrouter-models': fetcher };
};

const stage = (due: BriefSource[], runs: SourceRunRecord[] = []) =>
  collectStage({ repo, staging, fetchers: fetchers(), sources: due }, DATE, NOW, { due, runs });

beforeEach(() => {
  repo = new FakeBriefRepo();
  staging = new FakeStagingRepo(repo);
  feeds = {};
});

describe('planSourceReads', () => {
  const sources = [source('a'), source('b'), source('c')];

  it('a source with no run today is due', () => {
    expect(planSourceReads(sources, [], NOW).due.map((s) => s.key)).toEqual(['a', 'b', 'c']);
  });

  it('an ok source is never due again the same day', () => {
    const plan = planSourceReads(sources, [run('a'), run('b'), run('c')], NOW);
    expect(plan).toEqual({ due: [], retryAt: null });
  });

  it('regression: a FAILED source with attempts left is due again only once 30 minutes have passed', () => {
    const failedAt = new Date(NOW.getTime() - SOURCE_RETRY_AFTER_MS + 60_000);
    const soon = planSourceReads([source('a')], [run('a', { status: 'failed', fetchedAt: failedAt.toISOString() })], NOW);
    expect(soon.due).toEqual([]);
    expect(soon.retryAt?.toISOString()).toBe(new Date(failedAt.getTime() + SOURCE_RETRY_AFTER_MS).toISOString());

    const ready = planSourceReads([source('a')], [run('a', { status: 'failed', fetchedAt: new Date(NOW.getTime() - SOURCE_RETRY_AFTER_MS).toISOString() })], NOW);
    expect(ready.due.map((s) => s.key)).toEqual(['a']);
    expect(ready.retryAt).toBeNull();
  });

  it('regression: a failed source that has used its attempts is never due again', () => {
    const old = new Date(NOW.getTime() - 5 * SOURCE_RETRY_AFTER_MS).toISOString();
    const plan = planSourceReads([source('a')], [run('a', { status: 'failed', attempts: SOURCE_MAX_ATTEMPTS, fetchedAt: old })], NOW);
    expect(plan).toEqual({ due: [], retryAt: null });
  });

  it('reports the EARLIEST retry among several waiting sources', () => {
    const at = (minutesAgo: number) => new Date(NOW.getTime() - minutesAgo * 60_000).toISOString();
    const plan = planSourceReads(sources, [
      run('a', { status: 'failed', fetchedAt: at(5) }),
      run('b', { status: 'failed', fetchedAt: at(20) }),
      run('c'),
    ], NOW);
    expect(plan.retryAt?.toISOString()).toBe(new Date(NOW.getTime() + 10 * 60_000).toISOString());
  });
});

describe('collectStage', () => {
  it('regression: stores ALL new candidates in ONE multi-row statement (no per-stage cap of 30)', async () => {
    feeds = { a: Array.from({ length: 150 }, (_, i) => post('a', i)) };
    const result = await stage([source('a')]);
    expect(result.stored).toBe(150);
    expect(staging.candidates).toHaveLength(150);
    expect(staging.upsertCalls).toBe(1);
    expect(MAX_COLLECTED_PER_STAGE).toBeGreaterThanOrEqual(500);
    expect((collectStageModule as Record<string, unknown>).STAGE_CANDIDATE_CAP).toBeUndefined();
  });

  it('regression: a URL reported by two sources in the same batch becomes ONE candidate carrying the second source (a corroboration, not a drop)', async () => {
    feeds = { a: [post('x', 1)], b: [post('x', 1)] };
    await stage([source('a'), source('b')]);
    expect(staging.candidates).toHaveLength(1);
    expect(staging.candidates[0]).toMatchObject({ sourceKey: 'a', alsoFrom: ['b'] });
  });

  it('regression: a URL already PENDING from another source merges the new source into that row instead of being re-read', async () => {
    feeds = { a: [post('x', 1)] };
    await stage([source('a')]);
    feeds = { b: [post('x', 1)] };
    const result = await stage([source('b')]);
    expect(staging.candidates).toHaveLength(1);
    expect(staging.candidates[0]).toMatchObject({ sourceKey: 'a', alsoFrom: ['b'] });
    expect(result.stored).toBe(0);
  });

  it('regression: a known library URL from another source adds ONE pair; fetching it again every day adds nothing', async () => {
    repo.clock = () => '2026-12-05T08:00:00.000Z';
    const known = post('known', 1);
    await repo.insertItems([{
      sourceKey: 'a', fingerprint: (await fingerprintUrl(known.url))!, url: known.url, title: 'Known story', publishedAt: null,
      category: 'agentic-ai', summary: 's', whyItMatters: 'w', evidence: 'claim', maturity: 'beta', novelty: 2, relevance: 3,
      repoUrl: null, license: null, benchmark: null, score: 10, corroborations: 0,
    }]);
    const itemId = repo.items[0]!.id;
    feeds = { b: [known] };

    const first = await stage([source('b')]);
    expect(first.corroborated).toBe(1);
    expect(repo.itemSources.get(itemId)).toEqual(new Set(['a', 'b']));
    expect(repo.items[0]).toMatchObject({ corroborations: 1, novelty: 3, score: 11 });

    const again = await stage([source('b')]);
    expect(again.corroborated).toBe(0);
    expect(repo.items[0]).toMatchObject({ corroborations: 1, novelty: 3, score: 11 });
    expect(staging.candidates).toHaveLength(0);
  });

  it('regression: the item\'s OWN source is never a corroboration (a row stored before the pair table gets no spurious novelty bump)', async () => {
    repo.clock = () => '2026-12-05T08:00:00.000Z';
    const known = post('known', 1);
    await repo.insertItems([{
      sourceKey: 'a', fingerprint: (await fingerprintUrl(known.url))!, url: known.url, title: 'Known story', publishedAt: null,
      category: 'agentic-ai', summary: 's', whyItMatters: 'w', evidence: 'claim', maturity: 'beta', novelty: 2, relevance: 3,
      repoUrl: null, license: null, benchmark: null, score: 10, corroborations: 0,
    }]);
    // A pre-1379 row: it has NO pair rows yet.
    repo.itemSources.delete(repo.items[0]!.id);
    feeds = { a: [known] };

    const result = await stage([source('a')]);

    expect(result.corroborated).toBe(0);
    expect(staging.corroborateCalls).toEqual([]);
    expect(repo.items[0]).toMatchObject({ novelty: 2, score: 10 });
  });

  it('regression: a source whose candidate upsert throws is reported and recorded FAILED, and the other sources still store', async () => {
    const { reportCaughtError } = await import('../observability/caughtErrorReporter');
    feeds = { a: [post('a', 1)], b: [post('b', 2)] };
    const upsert = staging.upsertCandidates.bind(staging);
    staging.upsertCandidates = async (candidates, at) => {
      if (candidates.some((candidate) => candidate.sourceKey === 'a')) throw new Error('invalid byte sequence');
      return upsert(candidates, at);
    };

    const result = await stage([source('a'), source('b')]);

    expect(result.stored).toBe(1);
    expect(staging.candidates.map((candidate) => candidate.sourceKey)).toEqual(['b']);
    expect(result.failures).toEqual([{ sourceKey: 'a', message: expect.stringContaining('invalid byte sequence') }]);
    expect(staging.runs.find((r) => r.sourceKey === 'a')).toMatchObject({ status: 'failed', items: 0, attempts: 1 });
    expect(staging.runs.find((r) => r.sourceKey === 'b')).toMatchObject({ status: 'ok', items: 1 });
    expect(reportCaughtError).toHaveBeenCalled();

    // It takes the normal retry path: due again after the wait, while attempts remain.
    const later = new Date(NOW.getTime() + SOURCE_RETRY_AFTER_MS);
    expect(planSourceReads([source('a'), source('b')], staging.runs, later).due.map((s) => s.key)).toEqual(['a']);
  });

  it('records each read with its attempt count, incrementing a retried source', async () => {
    feeds = { a: new Error('feed 503') };
    const first = await stage([source('a')]);
    expect(first.failures).toEqual([{ sourceKey: 'a', message: 'feed 503' }]);
    expect(staging.runs[0]).toMatchObject({ sourceKey: 'a', status: 'failed', attempts: 1, error: 'feed 503', fetchedAt: NOW.toISOString() });

    feeds = { a: [post('a', 1)] };
    await stage([source('a')], staging.runs);
    expect(staging.runs).toHaveLength(1);
    expect(staging.runs[0]).toMatchObject({ status: 'ok', attempts: 2, items: 1, error: null });
  });
});
