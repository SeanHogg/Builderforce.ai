/**
 * knowledge/shaCache.ts — the ONE content-addressed cache for expensive, deterministic work
 * keyed by a tree's id (a commit, plus a digest of its uncommitted state).
 *
 * The key IS the content, so an entry is right until the tree changes — and then it is
 * simply never asked for again. Bounded (oldest evicted), single-flight (concurrent askers
 * of one key share ONE run), and a result the caller will not `keep` — a stopped run — is
 * not retained, so the next ask retries. `keep` may also bound HOW LONG a result is
 * retained (a failed analyzer's verdict, a tree that cannot be identified), and `ttlMs`
 * bounds every entry (a value that is cheap to recompute but not free: the git fingerprint).
 *
 * A shared run is stopped only when EVERY asker that passed a signal has stopped: one
 * asker's Stop never takes the run away from another who is still waiting. An asker
 * without a signal keeps the run alive. A null key (the tree cannot be identified) is
 * never cached — the caller's own signal rides its own run.
 */

export interface ShaCacheOptions<T> {
    /** Entries kept. Default 8. */
    max?: number;
    /**
     * Entries kept per GROUP (`groupOf(key)`), least recently used evicted first — so one group's keys (one root's scopes) never push
     * out another's. `max` stays the ceiling across groups. Needs `groupOf`; absent ⇒ no per-group bound.
     */
    maxPerGroup?: number;
    /** The group a key belongs to (a root, say). Required for `maxPerGroup` to apply. */
    groupOf?: (key: string) => string;
    /**
     * Whether a finished result is worth keeping: `true` keeps it (for `ttlMs`, else for
     * good), `false` drops it, a number keeps it that many milliseconds. Default: keep.
     */
    keep?: (value: T) => boolean | number;
    /** Lifetime of every kept entry; absent ⇒ none (the key is the content). */
    ttlMs?: number;
    /** Clock, injectable for tests. */
    now?: () => number;
}

export interface ShaCacheRunOptions {
    /**
     * Run `work` whatever the cache holds for `key` (the person asked to compute it again): the new run REPLACES the entry,
     * so later askers of the key join it and then get its result. A run already in flight keeps serving its own askers.
     * A fresh run that fails (or that every asker stops) leaves the key EMPTY — the stale entry it replaced is gone — so the
     * next ask of the key runs cold.
     */
    fresh?: boolean;
}

export interface ShaCache<T> {
    /** `work` receives the shared run's signal (see above); `signal` is THIS asker's. */
    getOrRun(key: string | null, work: (signal?: AbortSignal) => Promise<T>, signal?: AbortSignal, opts?: ShaCacheRunOptions): Promise<T>;
    clear(): void;
    readonly size: number;
}

interface Entry<T> {
    run: Promise<T>;
    /** Epoch ms after which the entry is no longer served; undefined ⇒ never. */
    expires?: number;
    /** Askers sharing the run, and how many of them have stopped. */
    waiting: number;
    stopped: number;
    controller: AbortController;
    /** The run finished: a late Stop no longer concerns it. */
    settled: boolean;
}

export function createShaCache<T>(opts: ShaCacheOptions<T> = {}): ShaCache<T> {
    const max = opts.max ?? 8;
    // Read the clock at each call: a bound `Date.now` would keep the real clock after a test (or a host) swaps `Date`.
    const now = opts.now ?? (() => Date.now());
    const entries = new Map<string, Entry<T>>();

    /** Registers one asker with the shared run; aborts it (and forgets it, so a new asker starts afresh) once every asker has stopped. */
    const join = (key: string, entry: Entry<T>, signal: AbortSignal | undefined): void => {
        entry.waiting += 1;
        if (!signal) return; // Never stops: it keeps the run alive.
        const stop = (): void => {
            entry.stopped += 1;
            if (entry.settled || entry.stopped < entry.waiting) return;
            entry.controller.abort();
            if (entries.get(key) === entry) entries.delete(key);
        };
        if (signal.aborted) stop();
        else signal.addEventListener('abort', stop, { once: true });
    };

    return {
        getOrRun(key, work, signal, runOpts) {
            if (key === null) return work(signal);
            const hit = entries.get(key);
            if (hit && !runOpts?.fresh && (hit.expires === undefined || hit.expires > now())) {
                join(key, hit, signal);
                // Recently used: last in the map, so eviction (oldest first) takes the entries nobody asked for.
                entries.delete(key);
                entries.set(key, hit);
                return hit.run;
            }
            if (hit) entries.delete(key);

            const controller = new AbortController();
            const entry: Entry<T> = { run: undefined as unknown as Promise<T>, waiting: 0, stopped: 0, controller, settled: false };
            entries.set(key, entry);
            if (opts.maxPerGroup !== undefined && opts.groupOf) {
                const group = opts.groupOf(key);
                const mine = [...entries.keys()].filter((k) => opts.groupOf!(k) === group);
                for (const k of mine.slice(0, Math.max(0, mine.length - opts.maxPerGroup))) entries.delete(k);
            }
            while (entries.size > max) entries.delete(entries.keys().next().value as string);
            join(key, entry, signal);
            entry.run = work(controller.signal);
            const drop = (): void => { if (entries.get(key) === entry) entries.delete(key); };
            entry.run.then((value) => {
                entry.settled = true;
                const verdict = opts.keep ? opts.keep(value) : true;
                if (verdict === false) return drop();
                const lifetime = typeof verdict === 'number' ? verdict : opts.ttlMs;
                if (lifetime !== undefined) entry.expires = now() + lifetime;
            }, () => { entry.settled = true; drop(); });
            return entry.run;
        },
        clear: () => entries.clear(),
        get size() { return entries.size; },
    };
}
