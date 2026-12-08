import { beforeEach, describe, expect, it, vi } from 'vitest';

const due = vi.hoisted(() => ({ collectDue: vi.fn() }));
vi.mock('./dueSources', () => due);
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));

import {
  clearPendingWork,
  DEFAULT_SIGNAL_HORIZON_MS,
  hasBatchWork,
  hasWindowRan,
  indicatorsBound,
  markBatchWork,
  markWindowRan,
  publishNextDue,
  readDueIndicator,
  readScheduleStall,
  readWorkWaitingSince,
  signalPendingWork,
  signalPendingWorkIfDueWithin,
  STALL_AFTER_MS,
  WORK_SIGNAL_KEY,
} from './workIndicators';

function kvEnv() {
  const store = new Map<string, string>();
  const puts: string[] = [];
  const kv = {
    get: async (k: string) => store.get(k) ?? null,
    put: async (k: string, v: string) => { puts.push(k); store.set(k, v); },
    delete: async (k: string) => { store.delete(k); },
  } as unknown as KVNamespace;
  return { env: { AUTH_CACHE_KV: kv } as never, store, puts };
}

// A block body: vitest runs a function returned from beforeEach as the cleanup, and `mockReset()` returns the mock itself.
beforeEach(() => {
  due.collectDue.mockReset();
});

describe('signalPendingWork / readWorkWaitingSince / clearPendingWork', () => {
  it('stamps the first moment and keeps it: a second signal writes nothing', async () => {
    const { env, puts } = kvEnv();
    await signalPendingWork(env);
    const first = await readWorkWaitingSince(env);
    expect(first).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    await signalPendingWork(env);
    expect(puts).toEqual([WORK_SIGNAL_KEY]);
    expect(await readWorkWaitingSince(env)).toBe(first);
  });

  it('clears the stamp', async () => {
    const { env } = kvEnv();
    await signalPendingWork(env);
    await clearPendingWork(env);
    expect(await readWorkWaitingSince(env)).toBeNull();
  });

  it('is a quiet no-op without KV', async () => {
    const env = {} as never;
    expect(indicatorsBound(env)).toBe(false);
    await expect(signalPendingWork(env)).resolves.toBeUndefined();
    expect(await readWorkWaitingSince(env)).toBeNull();
  });
});

describe('signalPendingWorkIfDueWithin', () => {
  const now = 1_000_000;
  it('signals only when the due moment is inside the horizon', async () => {
    const { env, puts } = kvEnv();
    expect(await signalPendingWorkIfDueWithin(env, null, now)).toBe(false);
    expect(await signalPendingWorkIfDueWithin(env, now + DEFAULT_SIGNAL_HORIZON_MS + 1, now)).toBe(false);
    expect(puts).toEqual([]);
    expect(await signalPendingWorkIfDueWithin(env, now - 5, now)).toBe(true);
    expect(puts).toEqual([WORK_SIGNAL_KEY]);
  });
});

describe('publishNextDue / readDueIndicator / readScheduleStall', () => {
  const now = Date.UTC(2026, 11, 6, 12, 0, 0);

  it('publishes the due count, the earliest due and the next due, and reads them back', async () => {
    due.collectDue.mockResolvedValue([
      { name: 'a', count: 2, earliest: new Date(now - 60_000), nextAt: new Date(now + 3_600_000) },
      { name: 'b', count: 1, earliest: new Date(now - 120_000), nextAt: null },
    ]);
    const { env } = kvEnv();
    const published = await publishNextDue(env, {} as never, now);
    expect(published).toEqual({
      dueCount: 3,
      dueSince: new Date(now - 120_000).toISOString(),
      nextDueAt: new Date(now + 3_600_000).toISOString(),
    });
    expect(await readDueIndicator(env)).toEqual(published);
    expect(await readScheduleStall(env)).toEqual([]);
  });

  it('reports a source whose earliest due row has waited past the stall window', async () => {
    const since = new Date(now - STALL_AFTER_MS - 1);
    due.collectDue.mockResolvedValue([{ name: 'campaigns', count: 1, earliest: since, nextAt: null }]);
    const { env } = kvEnv();
    await publishNextDue(env, {} as never, now);
    expect(await readScheduleStall(env)).toEqual([{ source: 'campaigns', since: since.toISOString() }]);
  });

  it('reads zeros before anything was published, and survives a failing read', async () => {
    const { env } = kvEnv();
    expect(await readDueIndicator(env)).toEqual({ dueCount: 0, dueSince: null, nextDueAt: null });
    due.collectDue.mockRejectedValue(new Error('db down'));
    expect(await publishNextDue(env, {} as never, now)).toEqual({ dueCount: 0, dueSince: null, nextDueAt: null });
  });
});

describe('window-ran marker', () => {
  it('is absent until markWindowRan stamps it, and an unbound KV reads as "not ran"', async () => {
    const { env, store } = kvEnv();
    expect(await hasWindowRan(env, 'gate:1')).toBe(false);
    await markWindowRan(env, 'gate:1', 60);
    expect(store.has('gate:1')).toBe(true);
    expect(await hasWindowRan(env, 'gate:1')).toBe(true);
    expect(await hasWindowRan({} as never, 'gate:1')).toBe(false);
    await expect(markWindowRan({} as never, 'gate:1', 60)).resolves.toBeUndefined();
  });

  it('regression: a failing KV read reports and reads as "not ran" instead of aborting the caller', async () => {
    const env = { AUTH_CACHE_KV: { get: async () => { throw new Error('kv down'); } } } as never;
    expect(await hasWindowRan(env, 'gate:2')).toBe(false);
  });
});

describe('batch work marker', () => {
  it('is set by markBatchWork, and fails OPEN without KV', async () => {
    const { env, store } = kvEnv();
    expect(await hasBatchWork(env)).toBe(false);
    await markBatchWork(env);
    expect(store.size).toBe(1);
    expect(await hasBatchWork(env)).toBe(true);
    expect(await hasBatchWork({} as never)).toBe(true);
  });
});
