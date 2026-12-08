import { beforeEach, describe, expect, it, vi } from 'vitest';

const reported = vi.hoisted(() => ({ reportCaughtError: vi.fn() }));
vi.mock('../observability/caughtErrorReporter', () => reported);

import * as lazyBriefTrigger from './lazyBriefTrigger';
import {
  DONE_TTL_SECONDS,
  IN_FLIGHT_EXPIRY_MS,
  UNCLAIMED_RECHECK_MS,
  doneKey,
  maybeAdvanceBrief,
  resetLazyBriefTriggerForTests,
  type BriefAdvanceOutcome,
} from './lazyBriefTrigger';

const AFTER = new Date('2026-12-05T09:30:00Z');
const BEFORE = new Date('2026-12-05T08:59:00Z');
const DATE = '2026-12-05';

/** A Map-backed KV recording its operations. */
function fakeKv(seed: Record<string, string> = {}) {
  const store = new Map(Object.entries(seed));
  return {
    store,
    get: vi.fn(async (key: string) => store.get(key) ?? null),
    put: vi.fn(async (key: string, value: string) => { store.set(key, value); }),
  };
}

const outcome = (over: Partial<BriefAdvanceOutcome> = {}): BriefAdvanceOutcome => ({ claimed: true, done: false, summary: 's', ...over });

beforeEach(() => {
  vi.clearAllMocks();
  resetLazyBriefTriggerForTests();
});

describe('maybeAdvanceBrief', () => {
  it('is a no-op before 09:00 UTC (no KV read, no run)', async () => {
    const kv = fakeKv();
    const advance = vi.fn(async () => outcome());
    await maybeAdvanceBrief({ AUTH_CACHE_KV: kv as never }, advance, BEFORE);
    expect(advance).not.toHaveBeenCalled();
    expect(kv.get).not.toHaveBeenCalled();
  });

  it('is a no-op when the done flag is set, and remembers it in the isolate so KV is not read again', async () => {
    const kv = fakeKv({ [doneKey(DATE)]: '1' });
    const advance = vi.fn(async () => outcome());
    await maybeAdvanceBrief({ AUTH_CACHE_KV: kv as never }, advance, AFTER);
    await maybeAdvanceBrief({ AUTH_CACHE_KV: kv as never }, advance, AFTER);
    expect(advance).not.toHaveBeenCalled();
    expect(kv.get).toHaveBeenCalledTimes(1);
    expect(kv.put).not.toHaveBeenCalled();
  });

  it('regression: there is no KV lease any more - KV is read once for the done flag and never written mid-day', async () => {
    const kv = fakeKv();
    const advance = vi.fn(async () => outcome({ summary: 'collect, assess' }));
    await maybeAdvanceBrief({ AUTH_CACHE_KV: kv as never }, advance, AFTER);
    expect(advance).toHaveBeenCalledTimes(1);
    expect(advance).toHaveBeenCalledWith(AFTER);
    expect(kv.get).toHaveBeenCalledTimes(1);
    expect(kv.get).toHaveBeenCalledWith(doneKey(DATE));
    expect(kv.put).not.toHaveBeenCalled();
    expect(Object.keys(lazyBriefTrigger).filter((name) => /lease/i.test(name))).toEqual([]);
  });

  it('writes the done flag (24 h TTL) once, when the runner reports the day complete', async () => {
    const kv = fakeKv();
    await maybeAdvanceBrief({ AUTH_CACHE_KV: kv as never }, async () => outcome({ done: true }), AFTER);
    expect(kv.put).toHaveBeenCalledTimes(1);
    expect(kv.put).toHaveBeenCalledWith(doneKey(DATE), '1', { expirationTtl: DONE_TTL_SECONDS });
  });

  it('does nothing more when the runner did not win the day lease, and does not ask the database again for a minute', async () => {
    const kv = fakeKv();
    const advance = vi.fn(async () => outcome({ claimed: false }));
    await maybeAdvanceBrief({ AUTH_CACHE_KV: kv as never }, advance, AFTER);
    expect(kv.put).not.toHaveBeenCalled();
    await maybeAdvanceBrief({ AUTH_CACHE_KV: kv as never }, advance, new Date(AFTER.getTime() + 30_000));
    expect(advance).toHaveBeenCalledTimes(1);
    await maybeAdvanceBrief({ AUTH_CACHE_KV: kv as never }, advance, new Date(AFTER.getTime() + UNCLAIMED_RECHECK_MS + 1));
    expect(advance).toHaveBeenCalledTimes(2);
  });

  it('remembers a same-day source retry that is not due yet, so reads before it cost no database call', async () => {
    const retryAt = new Date(AFTER.getTime() + 20 * 60_000);
    const advance = vi.fn(async () => outcome({ retryAt }));
    await maybeAdvanceBrief({}, advance, AFTER);
    await maybeAdvanceBrief({}, advance, new Date(AFTER.getTime() + 10 * 60_000));
    expect(advance).toHaveBeenCalledTimes(1);
    await maybeAdvanceBrief({}, advance, new Date(retryAt.getTime() + 1));
    expect(advance).toHaveBeenCalledTimes(2);
  });

  it('regression: a second read in the same isolate does not start a second run while one is in flight', async () => {
    let release!: () => void;
    const advance = vi.fn(() => new Promise<BriefAdvanceOutcome>((resolve) => { release = () => resolve(outcome()); }));
    const first = maybeAdvanceBrief({}, advance, AFTER);
    await maybeAdvanceBrief({}, advance, new Date(AFTER.getTime() + 1_000));
    // The second read has returned; the first reaches its run after the (async) done-flag check.
    await vi.waitFor(() => expect(advance).toHaveBeenCalled());
    expect(advance).toHaveBeenCalledTimes(1);
    release();
    await first;
  });

  it('regression: the in-flight marker EXPIRES after 60 s, so a stuck run can never block the isolate forever', async () => {
    // The first run never settles (an isolate that lost its work mid-flight).
    const never = vi.fn(() => new Promise<BriefAdvanceOutcome>(() => {}));
    void maybeAdvanceBrief({}, never, AFTER);
    const advance = vi.fn(async () => outcome());

    await maybeAdvanceBrief({}, advance, new Date(AFTER.getTime() + IN_FLIGHT_EXPIRY_MS - 1_000));
    expect(advance).not.toHaveBeenCalled();
    await maybeAdvanceBrief({}, advance, new Date(AFTER.getTime() + IN_FLIGHT_EXPIRY_MS + 1_000));
    expect(advance).toHaveBeenCalledTimes(1);
    expect(IN_FLIGHT_EXPIRY_MS).toBe(60_000);
  });

  it('the marker clears after a run, so the next read (after the recheck window) runs again', async () => {
    const advance = vi.fn(async () => outcome());
    await maybeAdvanceBrief({}, advance, AFTER);
    await maybeAdvanceBrief({}, advance, new Date(AFTER.getTime() + 1_000));
    expect(advance).toHaveBeenCalledTimes(2);
  });

  it('reports a failing run and never throws to the reader; the marker still clears', async () => {
    await expect(
      maybeAdvanceBrief({}, async () => { throw new Error('db down'); }, AFTER),
    ).resolves.toBeUndefined();
    expect(reported.reportCaughtError).toHaveBeenCalledTimes(1);
    expect(reported.reportCaughtError.mock.calls[0]![1]).toMatchObject({ operation: 'advanceBrief' });
    const advance = vi.fn(async () => outcome());
    await maybeAdvanceBrief({}, advance, new Date(AFTER.getTime() + 1_000));
    expect(advance).toHaveBeenCalledTimes(1);
  });

  it('reports a KV failure of the done-flag read and falls through to the lease-guarded run, as with no KV bound', async () => {
    // The done flag is only a cheap read gate (`hasWindowRan` says "not run" on a read error);
    // the Postgres day lease inside `advance` is the guard against a duplicate run.
    const kv = fakeKv();
    kv.get.mockRejectedValueOnce(new Error('kv down'));
    const advance = vi.fn(async () => outcome());
    await expect(maybeAdvanceBrief({ AUTH_CACHE_KV: kv as never }, advance, AFTER)).resolves.toBeUndefined();
    expect(reported.reportCaughtError).toHaveBeenCalledTimes(1);
    expect(reported.reportCaughtError.mock.calls[0]![1]).toMatchObject({ operation: 'hasWindowRan' });
    expect(advance).toHaveBeenCalledTimes(1);
    expect(kv.put).not.toHaveBeenCalled();
  });

  it('still advances when no KV is bound (the Postgres lease is the guard)', async () => {
    const advance = vi.fn(async () => outcome());
    await maybeAdvanceBrief({}, advance, AFTER);
    expect(advance).toHaveBeenCalledTimes(1);
  });

  it('regression: the brief advances from a read alone - no cron, no scheduled handler is involved', async () => {
    const advance = vi.fn(async () => outcome({ summary: 'collect' }));
    await maybeAdvanceBrief({ AUTH_CACHE_KV: fakeKv() as never }, advance, AFTER);
    expect(advance).toHaveBeenCalledTimes(1);
  });
});
