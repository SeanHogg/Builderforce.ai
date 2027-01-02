/**
 * The browser's single read-through cache. Domain gateways own their keys and
 * invalidation rules; this module owns bounded storage, single-flight, and whose
 * answers it holds: an answer belongs to the session it was read in, and is dropped
 * when another workspace or person takes over ({@link startClientCacheSession}).
 * A key therefore needs no workspace in it.
 */

export interface ClientCacheOptions {
  /** How long a resolved value is reusable. Omit for session-lived values. */
  ttlMs?: number;
  /** Serve an expired value while one background refresh runs. */
  staleWhileRevalidate?: boolean;
  /** The answer is the same for everybody, signed in or not: it outlives the session. */
  shared?: true;
}

interface CacheEntry<T = unknown> {
  value?: T;
  resolvedAt?: number;
  promise?: Promise<T>;
  controller?: AbortController;
  shared?: boolean;
}

const MAX_ENTRIES = 256;
const entries = new Map<string, CacheEntry>();

/** Which session the held answers belong to: it goes up when another one starts. */
let epoch = 0;
const epochListeners = new Set<() => void>();

function fresh(entry: CacheEntry, ttlMs: number | undefined): boolean {
  if (entry.resolvedAt === undefined || !('value' in entry)) return false;
  return ttlMs === undefined || Date.now() - entry.resolvedAt < ttlMs;
}

function enforceBound(): void {
  while (entries.size > MAX_ENTRIES) {
    const oldest = entries.keys().next().value as string | undefined;
    if (oldest === undefined) return;
    const entry = entries.get(oldest);
    entry?.controller?.abort();
    entries.delete(oldest);
  }
}

function startLoad<T>(key: string, load: (signal: AbortSignal) => Promise<T>, shared: boolean, prior?: CacheEntry<T>): Promise<T> {
  const controller = new AbortController();
  const entry: CacheEntry<T> = prior ?? {};
  entry.controller = controller;
  entry.shared = shared;
  const promise = load(controller.signal)
    .then((value) => {
      if (entries.get(key) === entry) {
        entry.value = value;
        entry.resolvedAt = Date.now();
        entry.promise = undefined;
        entry.controller = undefined;
      }
      return value;
    })
    .catch((error) => {
      if (entries.get(key) === entry) entries.delete(key);
      throw error;
    });
  entry.promise = promise;
  entries.delete(key);
  entries.set(key, entry);
  enforceBound();
  return promise;
}

export function getOrSetClientCached<T>(
  key: string,
  load: (signal: AbortSignal) => Promise<T>,
  options: ClientCacheOptions = {},
): Promise<T> {
  const entry = entries.get(key) as CacheEntry<T> | undefined;
  if (entry && fresh(entry, options.ttlMs)) return Promise.resolve(entry.value as T);
  if (entry?.promise) {
    if (options.staleWhileRevalidate && 'value' in entry) return Promise.resolve(entry.value as T);
    return entry.promise;
  }
  const refresh = startLoad(key, load, options.shared === true, entry);
  if (options.staleWhileRevalidate && entry && 'value' in entry) {
    void refresh.catch(() => undefined);
    return Promise.resolve(entry.value as T);
  }
  return refresh;
}

/** Read a resolved entry synchronously for initial React state. */
export function readClientCached<T>(key: string, ttlMs?: number): T | undefined {
  const entry = entries.get(key) as CacheEntry<T> | undefined;
  return entry && fresh(entry, ttlMs) ? entry.value : undefined;
}

/** Invalidate one key or a namespace prefix. In-flight loads are aborted. */
export function invalidateClientCache(keyOrPrefix: string): void {
  for (const [key, entry] of entries) {
    if (key === keyOrPrefix || key.startsWith(keyOrPrefix)) {
      entry.controller?.abort();
      entries.delete(key);
    }
  }
}

/**
 * Another workspace or person takes over: everything read for the one before is dropped, and an answer still on its way
 * for it is not stored. That request is left to end by itself: whoever asked gets their answer, not an error.
 * `lib/auth` calls this, the one place that stores who is signed in and where.
 */
export function startClientCacheSession(): void {
  for (const [key, entry] of entries) if (!entry.shared) entries.delete(key);
  epoch += 1;
  // A host may hand a session over while it renders, and what follows the epoch may not be told in the middle of that.
  queueMicrotask(() => { for (const listener of [...epochListeners]) listener(); });
}

/** The session the cache holds answers for. An answer asked for in another epoch is another workspace's or person's. */
export const clientCacheEpoch = (): number => epoch;

/** Hear that another session took over. Returns the unsubscribe. */
export function subscribeClientCacheEpoch(listener: () => void): () => void {
  epochListeners.add(listener);
  return () => { epochListeners.delete(listener); };
}
