import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createReadThroughCache, SHARED_LOAD_WAIT_MS, type KvNamespaceLike } from './index';

function mapKv() {
  const entries = new Map<string, unknown>();
  const put = vi.fn(async (key: string, value: string) => { entries.set(key, JSON.parse(value)); });
  const kv: KvNamespaceLike = {
    get: async (key) => entries.get(key) ?? null,
    put,
    delete: async (key) => { entries.delete(key); },
  };
  return { kv, put };
}

/** A load settled by hand; left alone, it is the load of a cancelled request. */
function manualLoad<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { loader: vi.fn(() => promise), resolve, reject };
}

/** A healthy load that takes `ms`, answering 1, 2, 3… */
function timedLoader(ms: number) {
  let n = 0;
  return vi.fn(() => {
    const value = ++n;
    return new Promise<number>((resolve) => { setTimeout(() => resolve(value), ms); });
  });
}

/**
 * In a Worker, I/O belongs to the request that started it: a cancelled request can leave
 * its load pending for ever, and every later request for the key used to join it and hang.
 */
describe('createReadThroughCache · a shared load that does not settle', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('regression: a waiter on a dead load runs its own loader at the bound', async () => {
    const cache = createReadThroughCache();
    const dead = manualLoad<string>();
    void cache.getOrSet(undefined, 'k', dead.loader);
    const own = vi.fn(async () => 'own');
    const waiter = cache.getOrSet(undefined, 'k', own);

    await vi.advanceTimersByTimeAsync(SHARED_LOAD_WAIT_MS - 1);
    expect(own).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(await waiter).toBe('own');

    // The replacement is cached, and no timer outlives the wait.
    expect(await cache.getOrSet(undefined, 'k', async () => 'again')).toBe('own');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('regression: a request arriving after the bound replaces the dead load without waiting', async () => {
    const cache = createReadThroughCache();
    void cache.getOrSet(undefined, 'k', manualLoad<string>().loader);
    await vi.advanceTimersByTimeAsync(SHARED_LOAD_WAIT_MS);
    expect(await cache.getOrSet(undefined, 'k', async () => 'own')).toBe('own');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('regression: many waiters start ONE replacement per expiry, not a stampede', async () => {
    const cache = createReadThroughCache();
    void cache.getOrSet(undefined, 'k', manualLoad<number>().loader);
    // The first replacement dies too; the second is healthy; a third would be a stampede.
    const second = manualLoad<number>();
    const loader = vi.fn(async () => 3)
      .mockReturnValueOnce(manualLoad<number>().loader())
      .mockReturnValueOnce(second.loader());
    const waiters = Array.from({ length: 50 }, () => cache.getOrSet(undefined, 'k', loader));

    // Synchronous advance: every waiter's timer fires before any of them resumes.
    vi.advanceTimersByTime(SHARED_LOAD_WAIT_MS);
    await vi.advanceTimersByTimeAsync(0);
    expect(loader).toHaveBeenCalledTimes(1);
    // The replacement is given twice as long as the load it replaced.
    await vi.advanceTimersByTimeAsync(2 * SHARED_LOAD_WAIT_MS - 1);
    expect(loader).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(loader).toHaveBeenCalledTimes(2);

    // waiters[0] owns the dead replacement; everyone else is answered by the healthy one.
    second.resolve(2);
    expect(await Promise.all(waiters.slice(1))).toEqual(Array.from({ length: 49 }, () => 2));
    expect(loader).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('regression: a loader with a larger `waitMs` is not duplicated at the default bound', async () => {
    const cache = createReadThroughCache();
    const { kv, put } = mapKv();
    const billed = timedLoader(SHARED_LOAD_WAIT_MS * 2.5);
    const opts = { waitMs: SHARED_LOAD_WAIT_MS * 6 };
    const answers: Promise<number>[] = [];
    // One request a second, from before the default bound until after the load has settled.
    for (let second = 0; second < 30; second++) {
      answers.push(cache.getOrSet(kv, 'k', billed, opts));
      await vi.advanceTimersByTimeAsync(1_000);
    }
    expect(new Set(await Promise.all(answers))).toEqual(new Set([1]));
    expect(billed).toHaveBeenCalledTimes(1);
    expect(put).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('regression: constant traffic on a healthy load slower than the bound still fills L1 and KV', async () => {
    const cache = createReadThroughCache();
    const { kv, put } = mapKv();
    const loader = timedLoader(SHARED_LOAD_WAIT_MS * 1.5);
    // One request a second for 40 s, with an L1 life far shorter than the load.
    const answers: Promise<number>[] = [];
    for (let second = 0; second < 40; second++) {
      answers.push(cache.getOrSet(kv, 'k', loader, { l1TtlMs: 2_000 }));
      await vi.advanceTimersByTimeAsync(1_000);
    }
    // The first load is replaced once at 10 s; the replacement has 20 s, finishes as the current
    // load and is stored, so nothing loads after it.
    expect(loader).toHaveBeenCalledTimes(2);
    expect(put).toHaveBeenCalledTimes(1);
    expect(new Set(await Promise.all(answers))).toEqual(new Set([1, 2]));
  });

  /** An overdue load, its replacement still running, and a third caller waiting on both. */
  async function replaced(cache: ReturnType<typeof createReadThroughCache>, kv: KvNamespaceLike) {
    const overdue = manualLoad<string>();
    const replacement = manualLoad<string>();
    const first = cache.getOrSet(kv, 'k', overdue.loader);
    const second = cache.getOrSet(kv, 'k', replacement.loader);
    const waiter = cache.getOrSet(kv, 'k', replacement.loader);
    await vi.advanceTimersByTimeAsync(SHARED_LOAD_WAIT_MS);
    expect(replacement.loader).toHaveBeenCalledTimes(1);
    return { overdue, replacement, first, second, waiter };
  }

  it('regression: a replaced load answers its waiters but only the current load is stored', async () => {
    const cache = createReadThroughCache();
    const { kv, put } = mapKv();
    const { overdue, replacement, first, second, waiter } = await replaced(cache, kv);

    overdue.resolve('slow');
    expect(await Promise.all([first, waiter])).toEqual(['slow', 'slow']);
    expect(await cache.peek(kv, 'k')).toBeNull();

    replacement.resolve('newer');
    expect(await second).toBe('newer');
    expect(await cache.peek(kv, 'k')).toBe('newer');
    cache.clearL1();
    expect(await cache.peek(kv, 'k')).toBe('newer');
    expect(put).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('regression: the late result of a replaced load never overwrites the newer value', async () => {
    const cache = createReadThroughCache();
    const { kv, put } = mapKv();
    const { overdue, replacement, first, second, waiter } = await replaced(cache, kv);
    replacement.resolve('new');
    expect(await Promise.all([second, waiter])).toEqual(['new', 'new']);

    overdue.resolve('old');
    expect(await first).toBe('old');
    expect(await cache.peek(kv, 'k')).toBe('new');
    cache.clearL1();
    expect(await cache.peek(kv, 'k')).toBe('new');
    expect(put).toHaveBeenCalledTimes(1);
  });

  it('regression: neither a replaced load nor its replacement survives an invalidation', async () => {
    const cache = createReadThroughCache();
    const { kv } = mapKv();
    const { overdue, replacement, first, second, waiter } = await replaced(cache, kv);
    await cache.invalidate(kv, 'k');
    overdue.resolve('stale');
    replacement.resolve('stale too');
    await Promise.all([first, second, waiter]);
    expect(await cache.peek(kv, 'k')).toBeNull();
  });

  it('regression: a load running when `set` writes does not overwrite the written value', async () => {
    const cache = createReadThroughCache();
    const { kv, put } = mapKv();
    const running = manualLoad<string>();
    const reader = cache.getOrSet(kv, 'k', running.loader);
    await vi.advanceTimersByTimeAsync(0);
    expect(running.loader).toHaveBeenCalledTimes(1);

    await cache.set(kv, 'k', 'written');
    running.resolve('read before the write');
    expect(await reader).toBe('read before the write');
    expect(await cache.peek(kv, 'k')).toBe('written');
    cache.clearL1();
    expect(await cache.peek(kv, 'k')).toBe('written');
    expect(put).toHaveBeenCalledTimes(1);
  });

  it('a waiter takes the value reloaded after an invalidation instead of loading again', async () => {
    const cache = createReadThroughCache();
    void cache.getOrSet(undefined, 'k', manualLoad<string>().loader);
    const own = vi.fn(async () => 'own');
    const waiter = cache.getOrSet(undefined, 'k', own);
    await cache.invalidate(undefined, 'k');
    await cache.getOrSet(undefined, 'k', async () => 'reloaded');
    await vi.advanceTimersByTimeAsync(SHARED_LOAD_WAIT_MS);
    expect(await waiter).toBe('reloaded');
    expect(own).not.toHaveBeenCalled();
  });

  it('a rejected load rejects its waiters at once and leaves no timer', async () => {
    const cache = createReadThroughCache();
    const failing = manualLoad<string>();
    const own = vi.fn(async () => 'own');
    const outcomes = Promise.allSettled([
      cache.getOrSet(undefined, 'k', failing.loader),
      cache.getOrSet(undefined, 'k', own),
    ]);
    const error = new Error('source down');
    failing.reject(error);
    expect(await outcomes).toEqual([{ status: 'rejected', reason: error }, { status: 'rejected', reason: error }]);
    expect(own).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
