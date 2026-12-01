import { describe, expect, it, vi } from 'vitest';
import { createShaCache } from './shaCache.js';

describe('the per-sha cache', () => {
    it('runs once per key and shares a run between concurrent askers', async () => {
        const cache = createShaCache<number>();
        const work = vi.fn(async () => 7);
        const [a, b] = await Promise.all([cache.getOrRun('sha1', work), cache.getOrRun('sha1', work)]);
        expect([a, b]).toEqual([7, 7]);
        await cache.getOrRun('sha1', work);
        expect(work).toHaveBeenCalledTimes(1);
        await cache.getOrRun('sha2', work);
        expect(work).toHaveBeenCalledTimes(2);
    });

    it('never caches an unidentifiable tree (null key)', async () => {
        const cache = createShaCache<number>();
        const work = vi.fn(async () => 1);
        await cache.getOrRun(null, work);
        await cache.getOrRun(null, work);
        expect(work).toHaveBeenCalledTimes(2);
        expect(cache.size).toBe(0);
    });

    it('drops a result it is told not to keep, and a failed run, so the next ask retries', async () => {
        const cache = createShaCache<number>({ keep: (v) => v > 0 });
        const work = vi.fn(async () => 0);
        await cache.getOrRun('k', work);
        await cache.getOrRun('k', work);
        expect(work).toHaveBeenCalledTimes(2);

        const failing = vi.fn(async (): Promise<number> => { throw new Error('boom'); });
        await expect(cache.getOrRun('f', failing)).rejects.toThrow('boom');
        await expect(cache.getOrRun('f', failing)).rejects.toThrow('boom');
        expect(failing).toHaveBeenCalledTimes(2);
    });

    it('evicts the oldest entry past its bound', async () => {
        const cache = createShaCache<number>({ max: 2 });
        const work = vi.fn(async () => 1);
        for (const k of ['a', 'b', 'c']) await cache.getOrRun(k, work);
        expect(cache.size).toBe(2);
        await cache.getOrRun('a', work);
        expect(work).toHaveBeenCalledTimes(4);
    });

    it('regression: the default clock is read per call, so a Date swapped after the cache was built still drives expiry', async () => {
        const cache = createShaCache<number>({ ttlMs: 1000 });
        const work = vi.fn(async () => 1);
        vi.useFakeTimers({ toFake: ['Date'] });
        try {
            await cache.getOrRun('k', work);
            vi.setSystemTime(Date.now() + 500);
            await cache.getOrRun('k', work);
            expect(work).toHaveBeenCalledTimes(1);
            vi.setSystemTime(Date.now() + 600);
            await cache.getOrRun('k', work);
            expect(work).toHaveBeenCalledTimes(2);
        } finally {
            vi.useRealTimers();
        }
    });

    it('expires an entry after its lifetime, whether the cache or the verdict set it', async () => {
        let t = 0;
        const cache = createShaCache<number>({ ttlMs: 100, now: () => t, keep: (v) => (v === 2 ? 10 : true) });
        const work = vi.fn(async () => 1);
        await cache.getOrRun('k', work);
        t = 99;
        await cache.getOrRun('k', work);
        expect(work).toHaveBeenCalledTimes(1);
        t = 101;
        await cache.getOrRun('k', work);
        expect(work).toHaveBeenCalledTimes(2);

        // The verdict's own lifetime (10 ms from when the run finished, t = 101) beats the cache's 100.
        const short = vi.fn(async () => 2);
        await cache.getOrRun('s', short);
        t = 110;
        await cache.getOrRun('s', short);
        expect(short).toHaveBeenCalledTimes(1);
        t = 112;
        await cache.getOrRun('s', short);
        expect(short).toHaveBeenCalledTimes(2);
    });

    it('stops a shared run only when EVERY asker has stopped', async () => {
        const cache = createShaCache<number>();
        let seen: AbortSignal | undefined;
        let release!: (v: number) => void;
        const work = vi.fn((signal?: AbortSignal) => { seen = signal; return new Promise<number>((r) => { release = r; }); });
        const a = new AbortController(), b = new AbortController();
        const first = cache.getOrRun('k', work, a.signal);
        const second = cache.getOrRun('k', work, b.signal);
        expect(work).toHaveBeenCalledTimes(1);
        a.abort();
        expect(seen?.aborted).toBe(false);
        b.abort();
        expect(seen?.aborted).toBe(true);
        release(5);
        expect(await Promise.all([first, second])).toEqual([5, 5]);
    });

    it('an asker without a signal keeps the shared run alive', async () => {
        const cache = createShaCache<number>();
        let seen: AbortSignal | undefined;
        let release!: (v: number) => void;
        const work = (signal?: AbortSignal) => { seen = signal; return new Promise<number>((r) => { release = r; }); };
        const a = new AbortController();
        const first = cache.getOrRun('k', work, a.signal);
        const second = cache.getOrRun('k', work);
        a.abort();
        expect(seen?.aborted).toBe(false);
        release(1);
        await Promise.all([first, second]);
    });

    // regression: a forced recompute ran uncached, so its result never replaced the stale entry and the next ask got the old one.
    it('regression: a fresh run replaces the entry; later askers join it and then get its result', async () => {
        const cache = createShaCache<number>();
        await cache.getOrRun('k', async () => 1);
        let finish: (v: number) => void = () => undefined;
        const work = vi.fn(() => new Promise<number>((resolve) => { finish = resolve; }));
        const fresh = cache.getOrRun('k', work, undefined, { fresh: true });
        const joined = cache.getOrRun('k', async () => 99);
        finish(2);
        expect(await Promise.all([fresh, joined])).toEqual([2, 2]);
        expect(await cache.getOrRun('k', async () => 99)).toBe(2);
        expect(work).toHaveBeenCalledTimes(1);
    });

    it('a fresh run over an in-flight run: the old askers keep the old result, later askers get the fresh one', async () => {
        const cache = createShaCache<number>();
        let finishOld: (v: number) => void = () => undefined;
        const old = cache.getOrRun('k', () => new Promise<number>((resolve) => { finishOld = resolve; }));
        const oldJoined = cache.getOrRun('k', async () => 99);
        const fresh = cache.getOrRun('k', async () => 2, undefined, { fresh: true });
        finishOld(1);
        expect(await Promise.all([old, oldJoined, fresh])).toEqual([1, 1, 2]);
        expect(await cache.getOrRun('k', async () => 99)).toBe(2);
    });

    it('a failed fresh run leaves the key empty: the next ask runs cold', async () => {
        const cache = createShaCache<number>();
        await cache.getOrRun('k', async () => 1);
        await expect(cache.getOrRun('k', async () => { throw new Error('boom'); }, undefined, { fresh: true })).rejects.toThrow('boom');
        expect(cache.size).toBe(0);
        const work = vi.fn(async () => 3);
        expect(await cache.getOrRun('k', work)).toBe(3);
        expect(work).toHaveBeenCalledTimes(1);
    });
});

describe('the per-group bound', () => {
    const groupOf = (key: string): string => key.split(':')[0]!;

    it('keeps up to maxPerGroup entries of each group and evicts that group\'s least recently used', async () => {
        const cache = createShaCache<number>({ max: 6, maxPerGroup: 2, groupOf });
        const work = vi.fn(async () => 1);
        for (const k of ['a:1', 'a:2']) await cache.getOrRun(k, work);
        await cache.getOrRun('a:1', work); // a:1 is now the more recent of the two
        await cache.getOrRun('a:3', work); // evicts a:2
        expect(cache.size).toBe(2);
        work.mockClear();
        await cache.getOrRun('a:1', work);
        expect(work).not.toHaveBeenCalled();
        await cache.getOrRun('a:2', work);
        expect(work).toHaveBeenCalledTimes(1);
    });

    it('regression: analyses of one root do not evict another root\'s', async () => {
        const cache = createShaCache<number>({ max: 6, maxPerGroup: 2, groupOf });
        const work = vi.fn(async () => 1);
        await cache.getOrRun('b:1', work);
        for (const k of ['a:1', 'a:2', 'a:3', 'a:4']) await cache.getOrRun(k, work);
        work.mockClear();
        await cache.getOrRun('b:1', work);
        expect(work).not.toHaveBeenCalled();
    });

    it('still bounds the whole cache by max across groups', async () => {
        const cache = createShaCache<number>({ max: 3, maxPerGroup: 2, groupOf });
        for (const k of ['a:1', 'b:1', 'c:1', 'd:1']) await cache.getOrRun(k, async () => 1);
        expect(cache.size).toBe(3);
    });
});
