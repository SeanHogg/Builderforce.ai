import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));

import type { FetchersByKind, RawCandidate, SourceFetcher } from './briefPorts';
import type { BriefSource } from './briefSources';
import {
  briefDateOf,
  decideBriefStage,
  isRunnable,
  runBriefStage,
  settledResult,
  type AdvanceDeps,
  type AdvanceResult,
  type BriefEmailProgress,
} from './advanceDailyBrief';
import { ASSESS_PER_STAGE } from './assessStage';
import { COLLECT_SOURCES_PER_STAGE } from './collectStage';
import { FakeBriefRepo } from './briefRepoFake.testUtil';
import { FakeStagingRepo } from './briefStagingFake.testUtil';

const NOW = new Date('2026-12-05T10:00:00Z');
const DATE = '2026-12-05';

const source = (key: string): BriefSource => ({
  key, label: key, group: 'models-benchmarks', kind: 'rss', url: `https://${key}.test/feed`, homepage: `https://${key}.test`,
});

const post = (host: string, n: number, title = `Autonomous agent ${host}${n} for WebContainers`): RawCandidate => ({
  url: `https://${host}.test/post-${n}`,
  title,
  publishedAt: '2026-12-05T05:00:00.000Z',
  summary: 'An autonomous agent runtime. It ships today.',
});

let repo: FakeBriefRepo;
let staging: FakeStagingRepo;
let onPublished: ReturnType<typeof vi.fn<() => Promise<void>>>;
let emailBatch: ReturnType<typeof vi.fn<(now: Date) => Promise<BriefEmailProgress>>>;
let feeds: Record<string, RawCandidate[] | Error>;
let sources: BriefSource[];
let fetcher: ReturnType<typeof vi.fn<SourceFetcher>>;

function deps(): AdvanceDeps {
  const fetchers: FetchersByKind = {
    rss: fetcher, arxiv: fetcher, 'hf-daily-papers': fetcher, 'github-search': fetcher, 'openrouter-models': fetcher,
  };
  return { repo, staging, fetchers, onPublished, emailBatch, sources };
}

/** ONE step of the stage machine (decide, then run), the way `runBriefStages` drives it but with no budget. */
async function advanceDailyBrief(d: AdvanceDeps, now: Date = NOW): Promise<AdvanceResult> {
  const decision = await decideBriefStage(d, now);
  return isRunnable(decision) ? runBriefStage(d, decision, now) : settledResult(decision, briefDateOf(now));
}

/** Advance until `done` (bounded), returning every stage reported. */
async function runDay(limit = 30) {
  const stages: string[] = [];
  for (let i = 0; i < limit; i += 1) {
    const result = await advanceDailyBrief(deps(), NOW);
    stages.push(result.stage);
    if (result.done) break;
  }
  return stages;
}

beforeEach(() => {
  vi.clearAllMocks();
  repo = new FakeBriefRepo();
  repo.clock = () => '2026-12-05T08:00:00.000Z';
  staging = new FakeStagingRepo(repo);
  onPublished = vi.fn(async () => {});
  emailBatch = vi.fn(async () => ({ status: 'sent' as const, complete: true, capReached: false, summary: 'sent 3' }));
  sources = [source('a'), source('b'), source('c'), source('d'), source('e')];
  feeds = {
    a: [post('a', 1), post('a', 2)],
    b: [post('b', 3)],
    c: [post('c', 4)],
    d: [],
    e: [post('e', 5)],
  };
  fetcher = vi.fn<SourceFetcher>(async (src) => {
    const out = feeds[src.key];
    if (out instanceof Error) throw out;
    return out ?? [];
  });
});

describe('advanceDailyBrief', () => {
  it('runs one bounded stage per call: collect (<=4 sources), collect, assess, publish, email, complete', async () => {
    const stages = await runDay();
    expect(COLLECT_SOURCES_PER_STAGE).toBe(4);
    expect(stages).toEqual(['collect', 'collect', 'assess', 'publish', 'email']);
    // 5 sources = a stage of 4 then a stage of 1.
    expect(fetcher).toHaveBeenCalledTimes(5);
    // Five items, but at most three per category reach the issue.
    expect((await repo.publishedIssueByDate(DATE))?.items).toHaveLength(3);
    expect(repo.items).toHaveLength(5);
    expect(onPublished).toHaveBeenCalledTimes(1);
    expect(staging.candidates).toHaveLength(0);
    expect(staging.runs.every((run) => run.status === 'ok' && run.runDate === DATE)).toBe(true);
  });

  it('collects at most four sources in one call and records each source run', async () => {
    const result = await advanceDailyBrief(deps(), NOW);
    expect(result).toMatchObject({ stage: 'collect', done: false });
    expect(fetcher).toHaveBeenCalledTimes(4);
    expect(staging.runs.map((run) => run.sourceKey).sort()).toEqual(['a', 'b', 'c', 'd']);
    expect(staging.runs.find((run) => run.sourceKey === 'a')?.items).toBe(2);
    expect(result.summary).toContain('1 sources left');
  });

  it('assesses at most ten pending candidates per call and deletes them from staging', async () => {
    feeds = { a: Array.from({ length: 25 }, (_, i) => post('a', i, `Distinct topic number ${i} alpha${i} beta${i}`)) };
    sources = [source('a')];
    await advanceDailyBrief(deps(), NOW);
    expect(staging.candidates.length).toBeGreaterThan(ASSESS_PER_STAGE);
    const before = staging.candidates.length;
    const result = await advanceDailyBrief(deps(), NOW);
    expect(result.stage).toBe('assess');
    expect(before - staging.candidates.length).toBe(ASSESS_PER_STAGE);
    expect(repo.items).toHaveLength(ASSESS_PER_STAGE);
  });

  it('regression: a failing source is recorded failed, reported in the summary, and the day publishes once its retries are used up', async () => {
    feeds.b = new Error('feed 503');
    const first = await advanceDailyBrief(deps(), NOW);
    expect(first.summary).toContain('b (feed 503)');
    expect(staging.runs.find((run) => run.sourceKey === 'b')).toMatchObject({ status: 'failed', items: 0, error: 'feed 503' });
    // Each round is 31 minutes later: b is read again (and fails again) until its 3 attempts are spent, then the day publishes.
    for (let round = 0; round < 12 && !(await repo.issueState(DATE)).published; round += 1) {
      await advanceDailyBrief(deps(), new Date(NOW.getTime() + round * 31 * 60_000));
    }
    expect(await repo.publishedIssueByDate(DATE)).not.toBeNull();
    expect(staging.runs.find((run) => run.sourceKey === 'b')).toMatchObject({ status: 'failed', attempts: 3 });
  });

  it('regression: while a failed source still owes its retry nothing is published - the day idles until the retry has run', async () => {
    feeds.b = new Error('feed 503');
    for (let i = 0; i < 6; i += 1) await advanceDailyBrief(deps(), NOW); // collect a-e, assess everything
    const waiting = await advanceDailyBrief(deps(), NOW);
    expect(waiting).toMatchObject({ stage: 'idle', done: false });
    expect(waiting.retryAt?.toISOString()).toBe('2026-12-05T10:30:00.000Z');
    expect(repo.publishCalls).toBe(0);
    expect(onPublished).not.toHaveBeenCalled();

    // Once the retry is due it is READ first (collect), and only then does the day publish.
    feeds.b = [post('b', 9)];
    const retry = await advanceDailyBrief(deps(), new Date(NOW.getTime() + 31 * 60_000));
    expect(retry.stage).toBe('collect');
    expect(staging.runs.find((run) => run.sourceKey === 'b')).toMatchObject({ status: 'ok', attempts: 2 });
  });

  it('regression: an item that no model touched is stored from the rules alone (category, why-it-matters, scores)', async () => {
    await runDay();
    const stored = repo.items[0]!;
    expect(stored.category).toBe('agentic-ai');
    expect(stored.whyItMatters.length).toBeGreaterThan(0);
    expect(stored.relevance).toBeGreaterThan(0);
  });

  it('regression: the pipeline publishes with no LLM dispatch dependency at all', async () => {
    const d = deps();
    expect(Object.keys(d).sort()).toEqual(['emailBatch', 'fetchers', 'onPublished', 'repo', 'sources', 'staging']);
    const stages: string[] = [];
    for (let i = 0; i < 30; i += 1) {
      const result = await advanceDailyBrief(d, NOW);
      stages.push(result.stage);
      if (result.done) break;
    }
    expect(stages).toContain('publish');
    expect((await repo.issueState(DATE)).published).toBe(true);
  });

  it('regression: a near-duplicate title from another source is a corroboration, not a second library row', async () => {
    feeds = {
      a: [post('a', 1, 'Google releases Gemma 4 open model family')],
      b: [post('b', 2, 'Google releases Gemma 4 open model family!')],
    };
    sources = [source('a'), source('b')];
    await advanceDailyBrief(deps(), NOW); // collect both
    await advanceDailyBrief(deps(), NOW); // assess both
    expect(repo.items).toHaveLength(1);
    expect(repo.items[0]!.corroborations).toBe(1);
  });

  it('regression: the same URL reported by a second source corroborates the stored item', async () => {
    sources = [source('a'), source('b')];
    feeds = { a: [post('shared', 1)], b: [] };
    await runDayThrough('assess');
    repo.items[0]!.sourceKey = 'a';
    feeds = { a: [], b: [post('shared', 1)] };
    staging.runs = [{ sourceKey: 'a', runDate: DATE, status: 'ok', items: 1, attempts: 1, error: null, fetchedAt: NOW.toISOString() }];
    await advanceDailyBrief(deps(), NOW);
    expect(repo.items).toHaveLength(1);
    expect(repo.items[0]!.corroborations).toBe(1);
  });

  it('regression: idempotent per date - once published and emailed, a call does nothing', async () => {
    await runDay();
    await repo.markIssueEmailed(`issue-${DATE}`, NOW);
    fetcher.mockClear();
    emailBatch.mockClear();
    onPublished.mockClear();

    const again = await advanceDailyBrief(deps(), NOW);
    expect(again).toMatchObject({ stage: 'complete', done: true });
    expect(fetcher).not.toHaveBeenCalled();
    expect(emailBatch).not.toHaveBeenCalled();
    expect(onPublished).not.toHaveBeenCalled();
    expect(repo.publishCalls).toBe(1);
  });

  it('publishes the issue in one transaction call and only then bumps the cache', async () => {
    const order: string[] = [];
    const publish = repo.publishIssue.bind(repo);
    repo.publishIssue = async (...args) => { order.push('publish'); await publish(...args); };
    onPublished.mockImplementation(async () => { order.push('bump'); });
    await runDay();
    expect(order).toEqual(['publish', 'bump']);
    expect(repo.publishCalls).toBe(1);
  });

  it('makes no issue and ends the day when fewer than three items qualify, and says so', async () => {
    feeds = { a: [post('a', 1), post('a', 2, 'Another topic entirely different')] };
    sources = [source('a')];
    const stages = await runDay();
    expect(stages).toEqual(['collect', 'assess', 'no-issue']);
    expect(repo.publishCalls).toBe(0);
    expect(onPublished).not.toHaveBeenCalled();
    const last = await advanceDailyBrief(deps(), NOW);
    expect(last.summary).toContain('only 2 qualifying items');
  });

  it('regression: general items are selected but do not qualify, and the no-issue summary reports the qualifying count', async () => {
    const unmatched = (n: number, title: string): RawCandidate => ({
      url: `https://g.test/post-${n}`,
      title,
      publishedAt: '2026-12-05T05:00:00.000Z',
      summary: 'Quarterly notes from the team.',
    });
    feeds = {
      a: [
        post('a', 1),
        post('a', 2, 'Another topic entirely different'),
        unmatched(3, 'Harbour lighthouse restoration'),
        unmatched(4, 'Mountain bakery opening hours'),
        unmatched(5, 'Violin concert season schedule'),
      ],
    };
    sources = [source('a')];
    const stages = await runDay();
    expect(stages).toEqual(['collect', 'assess', 'no-issue']);
    expect(repo.items.filter((item) => item.category === 'general')).toHaveLength(3);
    expect(repo.publishCalls).toBe(0);
    const last = await advanceDailyBrief(deps(), NOW);
    expect(last.summary).toContain('only 2 qualifying items (need 3)');
  });

  it('email stage: done only when the audience is exhausted or the cap is reached', async () => {
    await runDayThrough('publish');
    emailBatch.mockResolvedValueOnce({ status: 'sent', complete: false, capReached: false, summary: 'part' });
    expect(await advanceDailyBrief(deps(), NOW)).toMatchObject({ stage: 'email', done: false });
    emailBatch.mockResolvedValueOnce({ status: 'sent', complete: false, capReached: true, summary: 'capped' });
    expect(await advanceDailyBrief(deps(), NOW)).toMatchObject({ stage: 'email', done: true });
  });

  /** Advance until the given stage has just run. */
  async function runDayThrough(stage: string) {
    for (let i = 0; i < 30; i += 1) {
      if ((await advanceDailyBrief(deps(), NOW)).stage === stage) return;
    }
  }
});
