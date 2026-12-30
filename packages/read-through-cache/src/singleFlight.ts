/**
 * Bounded single-flight: concurrent callers for one key share ONE load, and no caller can be
 * held for ever by a load that never settles.
 *
 * In a Worker, I/O belongs to the request that started it. When that request is cancelled its
 * load can stay pending for ever, so a module-level `Map<key, Promise>` hands every later
 * request a dead promise. Here a load still pending after a bound is REPLACED: one waiter runs
 * its own load and the others share that one. Use this instead of such a map.
 *
 * Holds no values: an entry exists only while its load is pending. Per isolate, no Worker-only API.
 */

/**
 * How long after it STARTED a load may still be joined, unless the caller passes `waitMs`.
 *
 * Well above an ordinary database or KV read, so a healthy load is not duplicated. Pass a larger
 * `waitMs` for work known to run longer, or whose duplicate costs money or has side effects.
 */
export const SHARED_LOAD_WAIT_MS = 10_000;

/** Back-off never lengthens a wait past this; a bound already at or above it does not back off. */
const MAX_BACKED_OFF_WAIT_MS = 40_000;

interface PendingLoad {
  promise: Promise<unknown>;
  startedAt: number;
  /** 1 for a first load, one more for each replacement of an overdue one. */
  generation: number;
  /** Identifies the load: a generation repeats once the key is forgotten. */
  flight: Flight;
}

/** What a load may do with its result. */
export interface Flight {
  /**
   * True while this is the key's current load: only then may its result be stored. False once it
   * was forgotten, or replaced as overdue. Ask AFTER the result is in: the answer changes while
   * the load runs, and is false until `load` has returned its promise.
   */
  isCurrent(): boolean;
}

export interface SingleFlightOptions<T> {
  /**
   * The bound on joining a pending load. Default {@link SHARED_LOAD_WAIT_MS}. Each replacement of
   * an overdue load is given twice as long as the one before, up to 40 s, so under constant traffic
   * a load slower than the bound still finishes as the current one and is stored. A bound of 40 s
   * or more never backs off. Work that can take longer than 40 s needs a bound above its own time.
   */
  waitMs?: number;
  /** Asked after an expired wait: a value stored meanwhile answers instead of another load. */
  recheck?: () => { value: T } | undefined;
}

export interface BoundedSingleFlight {
  /** Join the pending load for `key`, or run `load`. A rejected load rejects its waiters. */
  run<T>(key: string, load: (flight: Flight) => Promise<T>, opts?: SingleFlightOptions<T>): Promise<T>;
  /** The source changed, or a newer value was stored: the pending load for `key` is no longer
   *  joined and may not store. */
  forget(key: string): void;
  /** Forget every key. */
  clear(): void;
}

/**
 * The first of `loads` to succeed, or undefined after `ms`. Only the LAST (newest) load's rejection
 * rejects: an overdue one failing says nothing about the healthy load that replaced it.
 *
 * The caller awaits a promise and a timer it created ITSELF, never another request's promise
 * directly: a Workers request with nothing of its own pending is cancelled as hung. The timer is
 * cleared here, after the await, and not in a `then` callback, which may run in the other request.
 */
async function firstSettledWithin<T>(loads: readonly Promise<unknown>[], ms: number): Promise<{ value: T } | undefined> {
  let expire!: () => void;
  const outcome = new Promise<{ value: T } | undefined>((resolve, reject) => {
    expire = () => resolve(undefined);
    const newest = loads.length - 1;
    loads.forEach((load, i) => {
      // The overdue load's own caller receives its rejection; here it is only marked handled.
      load.then((value) => resolve({ value: value as T }), i === newest ? reject : () => undefined);
    });
  });
  const timer = setTimeout(() => expire(), ms);
  try {
    return await outcome;
  } finally {
    clearTimeout(timer);
  }
}

/** Make ONE per kind of work, at module level: two instances do not see each other's loads. */
export function createBoundedSingleFlight(): BoundedSingleFlight {
  const inFlight = new Map<string, PendingLoad>();

  return {
    async run<T>(key: string, load: (flight: Flight) => Promise<T>, opts: SingleFlightOptions<T> = {}): Promise<T> {
      const waitMs = opts.waitMs ?? SHARED_LOAD_WAIT_MS;
      // Every load this caller has joined, oldest first: an overdue one that succeeds after all
      // still answers it, so a slow but healthy load never makes a waiter wait longer than it takes.
      const joined: Promise<unknown>[] = [];
      let pending = inFlight.get(key);
      while (pending) {
        const patience = Math.max(waitMs, Math.min(waitMs * 2 ** (pending.generation - 1), MAX_BACKED_OFF_WAIT_MS));
        const remaining = pending.startedAt + patience - Date.now();
        if (remaining <= 0) break;
        if (!joined.includes(pending.promise)) joined.push(pending.promise);
        const settled = await firstSettledWithin<T>(joined, remaining);
        if (settled) return settled.value;
        const rechecked = opts.recheck?.();
        if (rechecked) return rechecked.value;
        pending = inFlight.get(key);
      }
      // NO await between the last `inFlight.get` above and `inFlight.set` below: that is what
      // makes exactly one of many expired waiters start the replacement and the rest join it.
      const flight: Flight = { isCurrent: () => inFlight.get(key)?.flight === flight };
      const generation = (pending?.generation ?? 0) + 1;
      const startedAt = Date.now();
      const promise = load(flight);
      inFlight.set(key, { promise, startedAt, generation, flight });
      try {
        return await promise;
      } finally {
        if (flight.isCurrent()) inFlight.delete(key);
      }
    },

    forget(key: string): void {
      inFlight.delete(key);
    },

    clear(): void {
      inFlight.clear();
    },
  };
}
