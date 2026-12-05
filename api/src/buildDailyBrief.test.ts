import { beforeEach, describe, expect, it, vi } from 'vitest';

const runner = vi.hoisted(() => ({ runLeasedBriefStages: vi.fn() }));
vi.mock('./application/aiBrief/runBriefStages', () => runner);
vi.mock('./infrastructure/aiBrief/aiBriefRepository', () => ({ AiBriefDbRepository: class { readonly kind = 'repo'; } }));
vi.mock('./infrastructure/aiBrief/briefStagingRepository', () => ({ BriefStagingDbRepository: class { readonly kind = 'staging'; } }));
vi.mock('./infrastructure/aiBrief/briefDayLeaseRepository', () => ({ BriefDayLeaseDbRepository: class { readonly kind = 'lease'; } }));
vi.mock('./infrastructure/aiBrief/fetchers', () => ({ FETCHERS_BY_KIND: {} }));
vi.mock('./infrastructure/cache/readThroughCache', () => ({ bumpCacheVersion: vi.fn() }));
vi.mock('./application/aiBrief/sendDailyBriefEmail', () => ({ broadcastDailyBrief: vi.fn(), describeBriefEmail: vi.fn() }));

import * as wiring from './buildDailyBrief';
import { leasedBriefDepsFor, lazyBriefTriggerFor, runBriefManually, toAdvanceOutcome } from './buildDailyBrief';
import { resetLazyBriefTriggerForTests } from './application/aiBrief/lazyBriefTrigger';

const NOW = new Date('2026-12-05T10:00:00Z');

const claimed = (over: Record<string, unknown> = {}) => ({
  claimed: true, date: '2026-12-05', stages: [], done: false, spent: 20, stoppedBy: 'budget', retryAt: null,
  summary: 'collect | assess (20 subrequests) [more stages remain]', ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  resetLazyBriefTriggerForTests();
});

describe('the composition root', () => {
  it('wires the day lease and the repositories (the only place an adapter is constructed for the brief)', () => {
    const deps = leasedBriefDepsFor({} as never, {} as never);
    expect((deps.lease as unknown as { kind: string }).kind).toBe('lease');
    expect((deps.advance.repo as unknown as { kind: string }).kind).toBe('repo');
    expect((deps.advance.staging as unknown as { kind: string }).kind).toBe('staging');
  });

  it('regression: "Run now" and the lazy trigger run the SAME budgeted, leased runner (no per-path stage count)', async () => {
    runner.runLeasedBriefStages.mockResolvedValue(claimed());

    const summary = await runBriefManually({} as never, {} as never, NOW);
    expect(summary).toBe('collect | assess (20 subrequests) [more stages remain]');

    // A FIXED clock after 09:00 UTC: the lazy trigger must run, whatever the wall clock says when the suite runs.
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-05T12:00:00Z'));
    try {
      await lazyBriefTriggerFor({} as never)({ AUTH_CACHE_KV: { get: vi.fn(async () => null), put: vi.fn(async () => {}) } } as never);
    } finally {
      vi.useRealTimers();
    }
    // One call from "Run now", one from the lazy trigger; both go through the one shared leased runner.
    expect(runner.runLeasedBriefStages).toHaveBeenCalledTimes(2);
    for (const call of runner.runLeasedBriefStages.mock.calls) {
      expect(call[0]).toMatchObject({ advance: expect.anything(), lease: expect.anything() });
    }
    expect(Object.keys(wiring).sort()).toEqual(['briefDepsFor', 'lazyBriefTriggerFor', 'leasedBriefDepsFor', 'runBriefManually', 'toAdvanceOutcome']);
  });

  it('the lazy trigger passes a run through to the runner and reports a claimed run to the trigger', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-05T12:00:00Z'));
    try {
      runner.runLeasedBriefStages.mockResolvedValue(claimed({ done: true, stoppedBy: 'done' }));
      const kv = { get: vi.fn(async () => null), put: vi.fn(async () => {}) };
      await lazyBriefTriggerFor({} as never)({ AUTH_CACHE_KV: kv } as never);
      expect(runner.runLeasedBriefStages).toHaveBeenCalledTimes(1);
      expect(kv.put).toHaveBeenCalledWith('ai-brief:done:2026-12-05', '1', expect.anything());
    } finally {
      vi.useRealTimers();
    }
  });

  it('regression: the email stage reports THIS call\'s sends to the stage machine (its cost), not the cumulative recipients', async () => {
    const email = await import('./application/aiBrief/sendDailyBriefEmail');
    vi.mocked(email.broadcastDailyBrief).mockResolvedValue({
      status: 'sent', date: '2026-12-05', recipients: 40, attempted: 3, sent: 39, suppressed: 1, failed: 0, complete: false,
    });
    vi.mocked(email.describeBriefEmail).mockReturnValue('line');
    const progress = await wiring.briefDepsFor({} as never, {} as never).emailBatch(NOW);
    expect(progress).toMatchObject({ status: 'sent', complete: false, recipients: 3 });
  });

  it('"Run now" says so when another run holds the day, instead of running a stage', async () => {
    runner.runLeasedBriefStages.mockResolvedValue({ claimed: false, date: '2026-12-05' });
    const summary = await runBriefManually({} as never, {} as never, NOW);
    expect(summary).toContain('held by another run');
  });

  it('maps a leased result to the trigger outcome, carrying done and the retry instant', () => {
    const retryAt = new Date('2026-12-05T10:30:00Z');
    expect(toAdvanceOutcome(claimed({ done: false, retryAt }) as never)).toMatchObject({ claimed: true, done: false, retryAt });
    expect(toAdvanceOutcome({ claimed: false, date: 'd' })).toMatchObject({ claimed: false, done: false });
  });
});
