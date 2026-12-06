import { beforeEach, describe, expect, it, vi } from 'vitest';

const reported = vi.hoisted(() => ({ reportCaughtError: vi.fn() }));
vi.mock('../observability/caughtErrorReporter', () => reported);

import type { AdvanceDeps, BriefEmailProgress } from './advanceDailyBrief';
import type { FetchersByKind, RawCandidate, SourceFetcher } from './briefPorts';
import type { BriefSource } from './briefSources';
import { BRIEF_EMAIL_SENDS_PER_BATCH, BRIEF_STAGE_COSTS, BRIEF_SUBREQUEST_BUDGET, stageEstimate } from './briefStageCosts';
import { FakeDayLease } from './briefDayLeaseFake.testUtil';
import { FakeBriefRepo } from './briefRepoFake.testUtil';
import { FakeStagingRepo } from './briefStagingFake.testUtil';
import { runBriefStages, runLeasedBriefStages } from './runBriefStages';

const NOW = new Date('2026-12-05T10:00:00Z');
const DATE = '2026-12-05';

const source = (key: string): BriefSource => ({
  key, label: key, group: 'models-benchmarks', kind: 'rss', url: `https://${key}.test/feed`, homepage: `https://${key}.test`,
});

const post = (host: string, n: number): RawCandidate => ({
  url: `https://${host}.test/post-${n}`,
  title: `Autonomous agent ${host}${n} for WebContainers`,
  publishedAt: '2026-12-05T05:00:00.000Z',
  summary: 'An autonomous agent runtime. It ships today.',
});

let repo: FakeBriefRepo;
let staging: FakeStagingRepo;
let emailBatch: ReturnType<typeof vi.fn<(now: Date) => Promise<BriefEmailProgress>>>;
let fetcher: ReturnType<typeof vi.fn<SourceFetcher>>;
let feeds: Record<string, RawCandidate[] | Error>;

const FOUR = [source('a'), source('b'), source('c'), source('d')];

function deps(sources: BriefSource[] = [source('a'), source('b'), source('c')]): AdvanceDeps {
  const fetchers: FetchersByKind = {
    rss: fetcher, arxiv: fetcher, 'hf-daily-papers': fetcher, 'github-search': fetcher, 'openrouter-models': fetcher,
  };
  return { repo, staging, fetchers, onPublished: vi.fn(async () => {}), emailBatch, sources };
}

beforeEach(() => {
  vi.clearAllMocks();
  repo = new FakeBriefRepo();
  repo.clock = () => '2026-12-05T08:00:00.000Z';
  staging = new FakeStagingRepo(repo);
  // Like the real broadcast, a finished batch stamps the issue emailed.
  emailBatch = vi.fn(async (now: Date) => {
    await repo.markIssueEmailed(`issue-${DATE}`, now);
    return { status: 'sent' as const, complete: true, capReached: false, summary: 'sent 3', recipients: 3 };
  });
  feeds = { a: [post('a', 1)], b: [post('b', 2)], c: [post('c', 3)], d: [post('d', 4)] };
  fetcher = vi.fn<SourceFetcher>(async (src) => {
    const out = feeds[src.key];
    if (out instanceof Error) throw out;
    return out ?? [];
  });
});

describe('the per-kind subrequest table', () => {
  it('declares a positive estimate for every stage kind, with the email costing its sends on top of its base', () => {
    for (const kind of Object.keys(BRIEF_STAGE_COSTS) as Array<keyof typeof BRIEF_STAGE_COSTS>) {
      expect(stageEstimate(kind), kind).toBeGreaterThan(0);
    }
    // Two subrequests per send (the Resend fetch and its failure write) and 3 extra in the base for a mid-stage wrap.
    expect(BRIEF_STAGE_COSTS.email).toMatchObject({ base: 16, perUnit: 2, maxUnits: BRIEF_EMAIL_SENDS_PER_BATCH });
    expect(stageEstimate('email')).toBe(16 + 2 * BRIEF_EMAIL_SENDS_PER_BATCH);
    // ... and a FRESH invocation (2 decision reads) can still start it, or the day could never be emailed.
    expect(2 + stageEstimate('email')).toBeLessThanOrEqual(BRIEF_SUBREQUEST_BUDGET);
    // Every single stage fits the budget on its own, so a day can always make progress.
    for (const kind of Object.keys(BRIEF_STAGE_COSTS) as Array<keyof typeof BRIEF_STAGE_COSTS>) {
      expect(stageEstimate(kind), kind).toBeLessThanOrEqual(BRIEF_SUBREQUEST_BUDGET);
    }
    // 35 of the 50 Free subrequests: the rest is headroom for the read route, the claim, the release and KV.
    expect(BRIEF_SUBREQUEST_BUDGET).toBe(35);
  });
});

describe('runBriefStages', () => {
  it('regression: one call runs SEVERAL cheap stages (collect, assess, publish) and stops before the email would overrun the budget', async () => {
    const result = await runBriefStages(deps(), { subrequestBudget: BRIEF_SUBREQUEST_BUDGET, now: NOW });
    expect(result.stages.map((stage) => stage.stage)).toEqual(['collect', 'assess', 'publish']);
    expect(result.stoppedBy).toBe('budget');
    expect(result.done).toBe(false);
    expect(result.spent).toBeLessThanOrEqual(BRIEF_SUBREQUEST_BUDGET);
    expect(emailBatch).not.toHaveBeenCalled();
    expect((await repo.issueState(DATE)).published).toBe(true);
    expect(result.summary).toContain('[more stages remain]');
  });

  it('regression: never starts a stage whose estimate exceeds the remaining budget', async () => {
    const result = await runBriefStages(deps(), { subrequestBudget: 10, now: NOW });
    // 2 decision reads + the collect estimate (9) = 11 > 10: nothing runs.
    expect(result.stages).toEqual([]);
    expect(result.stoppedBy).toBe('budget');
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('regression: the running total never exceeds the budget, whatever the budget is', async () => {
    for (const budget of [12, 20, 27, 33, 40]) {
      repo = new FakeBriefRepo();
      repo.clock = () => '2026-12-05T08:00:00.000Z';
      staging = new FakeStagingRepo(repo);
      const result = await runBriefStages(deps(), { subrequestBudget: budget, now: NOW });
      expect(result.spent, `budget ${budget}`).toBeLessThanOrEqual(budget);
    }
  });

  it('keeps going across calls: the next call picks the day up at the email and completes it', async () => {
    await runBriefStages(deps(), { subrequestBudget: BRIEF_SUBREQUEST_BUDGET, now: NOW });
    const second = await runBriefStages(deps(), { subrequestBudget: BRIEF_SUBREQUEST_BUDGET, now: NOW });
    expect(second.stages.map((stage) => stage.stage)).toEqual(['email']);
    expect(second.done).toBe(true);
    expect(second.stoppedBy).toBe('done');
    expect(second.summary).toContain('[day complete]');
  });

  it('counts an email stage by the recipients it attempted', async () => {
    await runBriefStages(deps(), { subrequestBudget: BRIEF_SUBREQUEST_BUDGET, now: NOW });
    const second = await runBriefStages(deps(), { subrequestBudget: BRIEF_SUBREQUEST_BUDGET, now: NOW });
    expect(second.stages[0]!.cost).toBe(BRIEF_STAGE_COSTS.email.base + BRIEF_STAGE_COSTS.email.perUnit * 3);
  });

  it('regression: a failed source is retried the same day only after 30 minutes, and the loop idles until then', async () => {
    feeds.b = new Error('feed 503');
    const first = await runBriefStages(deps(FOUR), { subrequestBudget: BRIEF_SUBREQUEST_BUDGET, now: NOW });
    expect(first.stages[0]!.summary).toContain('b (feed 503)');
    // Finish the day with b still failed: the day is NOT done, it waits for the retry.
    const second = await runBriefStages(deps(FOUR), { subrequestBudget: BRIEF_SUBREQUEST_BUDGET, now: NOW });
    expect(second.done).toBe(false);
    expect(second.stoppedBy).toBe('idle');
    expect(second.retryAt?.toISOString()).toBe('2026-12-05T10:30:00.000Z');
    expect(fetcher).toHaveBeenCalledTimes(4);

    // 31 minutes later the retry is due: b is read again (attempt 2) and now succeeds; the day completes.
    feeds.b = [post('b', 2)];
    const later = new Date(NOW.getTime() + 31 * 60_000);
    const third = await runBriefStages(deps(FOUR), { subrequestBudget: BRIEF_SUBREQUEST_BUDGET, now: later });
    expect(third.stages[0]!.stage).toBe('collect');
    expect(staging.runs.find((run) => run.sourceKey === 'b')).toMatchObject({ status: 'ok', attempts: 2 });
    // The email stage's estimate (32) plus the decision's reads (3) is the whole budget (35), so it never shares a call
    // with collect/assess/publish: this call stops on the budget and the NEXT one mails and completes the day.
    expect(third.stages.map((s) => s.stage)).toEqual(['collect', 'assess', 'publish']);
    expect(third.stoppedBy).toBe('budget');
    const fourth = await runBriefStages(deps(FOUR), { subrequestBudget: BRIEF_SUBREQUEST_BUDGET, now: later });
    expect(fourth.done).toBe(true);
  });
});

describe('runLeasedBriefStages: the Postgres day lease', () => {
  const leased = (lease: FakeDayLease, advance: AdvanceDeps = deps()) => ({ advance, lease, newOwner: (() => { let n = 0; return () => `owner-${++n}`; })() });

  it('regression: two CONCURRENT runs - only one wins the claim and works; the other does nothing (no double email)', async () => {
    const lease = new FakeDayLease(() => NOW.getTime());
    const shared = deps();
    const [a, b] = await Promise.all([
      runLeasedBriefStages({ advance: shared, lease, newOwner: () => 'owner-a' }, NOW),
      runLeasedBriefStages({ advance: shared, lease, newOwner: () => 'owner-b' }, NOW),
    ]);
    expect([a.claimed, b.claimed].sort()).toEqual([false, true]);
    // The work ran once: three sources fetched once each, not six.
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(lease.releases).toHaveLength(1);
  });

  it('regression: the lazy trigger and "Run now" go through the SAME claim (a manual run while a lazy run holds the day does nothing)', async () => {
    const lease = new FakeDayLease(() => NOW.getTime());
    await lease.claim(DATE, 'a-lazy-run');
    const manual = await runLeasedBriefStages(leased(lease), NOW);
    expect(manual.claimed).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
    expect(emailBatch).not.toHaveBeenCalled();
  });

  it('releases the lease at the end of the work, handing the outcome back (done stamps the day)', async () => {
    const lease = new FakeDayLease(() => NOW.getTime());
    await runLeasedBriefStages(leased(lease), NOW);
    const second = await runLeasedBriefStages(leased(lease), NOW);
    expect(second).toMatchObject({ claimed: true, done: true });
    expect(lease.releases.map((release) => release.outcome)).toEqual([
      { failed: false, done: false, retryAt: null },
      { failed: false, done: true, retryAt: null },
    ]);
    // A done day can never be claimed again.
    expect((await runLeasedBriefStages(leased(lease), NOW)).claimed).toBe(false);
  });

  it('regression: a stage failure is released as failed (backoff), rethrown to the caller, and the next claim waits', async () => {
    let clock = NOW.getTime();
    const lease = new FakeDayLease(() => clock);
    const failing = deps();
    failing.repo = Object.assign(new FakeBriefRepo(), { issueState: async () => { throw new Error('db down'); } });
    await expect(runLeasedBriefStages(leased(lease, failing), NOW)).rejects.toThrow('db down');
    expect(lease.releases[0]!.outcome).toMatchObject({ failed: true, done: false });
    expect(lease.days.get(DATE)).toMatchObject({ failCount: 1 });

    // Backing off 1 minute (2^0): too soon is refused, 61 s later is allowed.
    expect((await runLeasedBriefStages(leased(lease), NOW)).claimed).toBe(false);
    clock += 61_000;
    expect((await runLeasedBriefStages(leased(lease), new Date(clock))).claimed).toBe(true);
    expect(lease.days.get(DATE)!.failCount).toBe(0);
  });

  it('a failing lease release is reported, never replaces the work\'s result', async () => {
    const lease = new FakeDayLease(() => NOW.getTime());
    lease.release = async () => { throw new Error('release down'); };
    const result = await runLeasedBriefStages(leased(lease), NOW);
    expect(result.claimed).toBe(true);
    expect(reported.reportCaughtError).toHaveBeenCalledTimes(1);
    expect(reported.reportCaughtError.mock.calls[0]![1]).toMatchObject({ operation: 'releaseLease' });
  });

  it('hands a same-day source retry to the release so the day is not claimable before it is due', async () => {
    const lease = new FakeDayLease(() => NOW.getTime());
    feeds.b = new Error('feed 503');
    await runLeasedBriefStages(leased(lease, deps(FOUR)), NOW);
    await runLeasedBriefStages(leased(lease, deps(FOUR)), NOW);
    const last = lease.releases[lease.releases.length - 1]!.outcome;
    expect(last).toMatchObject({ failed: false, done: false });
    expect(last.retryAt?.toISOString()).toBe('2026-12-05T10:30:00.000Z');
    expect(lease.days.get(DATE)!.nextAttemptAt).toBe(Date.parse('2026-12-05T10:30:00.000Z'));
  });
});
