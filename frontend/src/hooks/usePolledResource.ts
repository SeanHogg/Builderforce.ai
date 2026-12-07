/**
 * The ONE polling primitive.
 *
 * Fetch-on-mount plus `setInterval` was hand-rolled two dozen times across the
 * product, and each copy made its own choices: one paused when the tab was hidden
 * (PollJoin), one bounded itself (PullRequestPanel), none backed off after a
 * failure, and six independent thirty-second notification polls ran on one page.
 * Three primitives then grew beside each other (a per-component hook, a shared
 * per-resource poll, an imperative canvas poll). They are ONE engine now,
 * {@link startPollLoop}, with the shapes the product needs as thin faces of it:
 *
 *   • {@link usePolledResource} — one loop per component (a panel-scoped read);
 *   • {@link createSharedPoll} / {@link useSharedPoll} — one loop per resource key,
 *     shared by every reader (the header badge, a drawer, a table row's badge);
 *   • `startCanvasWorkflowLivePoll` — an imperative loop started from a click.
 *
 * The rules, held once by the engine:
 *
 *   • it reads the LATEST `load` through a ref (the hook), so a caller passes a plain
 *     inline function and never needs a memoised callback or a dependency list that
 *     tears the timer down on every render;
 *   • it skips ticks while the tab is hidden and loads once on return (a phone in a
 *     pocket must not fetch a tally, and a tab you come back to must be current);
 *   • a rejected load doubles the wait, up to eight intervals, and a successful one
 *     resets it — an outage costs one request a minute, not one every few seconds;
 *   • a tick never overlaps the one before it;
 *   • `maxTicks` bounds a poll that only exists to watch something finish, and
 *     `stopWhen` ends one that has seen what it was waiting for.
 *
 * `load` receives an `AbortSignal` that fires when the poll stops (unmount,
 * `enabled` going false, a `restartKey` change): check it before writing state
 * from a late response.
 */
import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { backoffDelay, isDocumentHidden, MAX_BACKOFF_FACTOR } from '@/lib/polling/pollPolicy';

export interface PollLoopOptions<T = unknown> {
  intervalMs: number;
  /** Load once as the loop starts. Default true. */
  immediate?: boolean;
  /** Skip ticks while the document is hidden; load once on return. Default true. */
  pauseWhenHidden?: boolean;
  /** Double the wait after a rejected load, capped at `maxDelayMs`. Default true. */
  backoffOnError?: boolean;
  /** Stop after this many scheduled ticks (the immediate load is not one). */
  maxTicks?: number;
  /** The wait after a successful load, chosen from what it returned. Default `intervalMs`. */
  nextDelayMs?: (result: T) => number;
  /** Ceiling of the failure backoff. Default eight times `intervalMs`. */
  maxDelayMs?: number;
  /** End the loop once a load returns something this accepts. */
  stopWhen?: (result: T) => boolean;
  /** A `refresh()` that lands on a load already in flight runs one more as soon as it ends. Default false. */
  coalesceRefresh?: boolean;
}

export interface PollLoop {
  /** Force a load now (`fresh: true` is handed to `load`). */
  refresh: () => Promise<void>;
  stop: () => void;
}

export function startPollLoop<T>(
  load: (signal: AbortSignal, ctx: { fresh: boolean }) => T | Promise<T>,
  {
    intervalMs,
    immediate = true,
    pauseWhenHidden = true,
    backoffOnError = true,
    maxTicks,
    nextDelayMs,
    maxDelayMs,
    stopWhen,
    coalesceRefresh = false,
  }: PollLoopOptions<T>,
): PollLoop {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let delay = intervalMs;
  let ticks = 0;
  let inFlight = false;
  let pendingFresh = false;

  const hidden = () => pauseWhenHidden && isDocumentHidden();

  const stop = () => {
    controller.abort();
    if (timer) clearTimeout(timer);
    timer = null;
    if (pauseWhenHidden && typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
  };

  const run = async (fresh = false): Promise<void> => {
    if (controller.signal.aborted || hidden()) return;
    if (inFlight) {
      if (fresh && coalesceRefresh) pendingFresh = true;
      return;
    }
    inFlight = true;
    try {
      const result = await load(controller.signal, { fresh });
      delay = nextDelayMs ? nextDelayMs(result) : intervalMs;
      if (stopWhen?.(result)) stop();
    } catch {
      if (backoffOnError) delay = backoffDelay(delay, intervalMs, maxDelayMs);
    } finally {
      inFlight = false;
    }
    if (pendingFresh && !controller.signal.aborted) {
      pendingFresh = false;
      await run(true);
    }
  };

  const schedule = () => {
    if (controller.signal.aborted) return;
    timer = setTimeout(async () => {
      if (maxTicks != null && ++ticks > maxTicks) return;
      await run();
      schedule();
    }, delay);
  };

  function onVisibility() {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') void run();
  }
  if (pauseWhenHidden && typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);

  // The first wait is chosen from what the immediate load returned (nextDelayMs), so schedule once it settles.
  if (immediate) void run().then(schedule);
  else schedule();

  return { refresh: () => run(true), stop };
}

// ── One loop per component ──────────────────────────────────────────────────

export interface PolledResourceOptions {
  intervalMs: number;
  /** `false` stops the poll entirely (and skips the immediate load). Default true. */
  enabled?: boolean;
  /** Load once as the poll starts. Default true. */
  immediate?: boolean;
  /** Skip ticks while the document is hidden; load once on return. Default true. */
  pauseWhenHidden?: boolean;
  /** Double the wait after a rejected load, capped at eight intervals. Default true. */
  backoffOnError?: boolean;
  /** Stop after this many scheduled ticks (the immediate load is not one). */
  maxTicks?: number;
  /** A value whose change restarts the poll (with its immediate load). */
  restartKey?: string | number | null;
}

export function usePolledResource(
  load: (signal: AbortSignal) => unknown,
  {
    intervalMs,
    enabled = true,
    immediate = true,
    pauseWhenHidden = true,
    backoffOnError = true,
    maxTicks,
    restartKey = null,
  }: PolledResourceOptions,
): { refresh: () => void } {
  const loadRef = useRef(load);
  useEffect(() => { loadRef.current = load; });
  const runRef = useRef<() => Promise<void>>(async () => undefined);

  useEffect(() => {
    if (!enabled) return undefined;
    const loop = startPollLoop((signal) => loadRef.current(signal), {
      intervalMs,
      immediate,
      pauseWhenHidden,
      backoffOnError,
      ...(maxTicks != null ? { maxTicks } : {}),
    });
    runRef.current = loop.refresh;
    return () => {
      loop.stop();
      runRef.current = async () => undefined;
    };
  }, [enabled, intervalMs, immediate, pauseWhenHidden, backoffOnError, maxTicks, restartKey]);

  const refresh = useCallback(() => { void runRef.current(); }, []);
  return { refresh };
}

// ── One loop per resource, shared by every reader ───────────────────────────

/**
 * {@link usePolledResource} is per component: two components reading the same
 * endpoint run two loops. That is right for a panel-scoped read and wrong for a
 * shell-level signal that the header, a launcher badge and a drawer all show at
 * once, or for a badge rendered on every row of a table — N readers became N
 * requests per tick. A shared poll is created ONCE at module level per resource
 * and every reader subscribes to it:
 *
 *   • one loop per key (e.g. per project, per marketplace side), ref-counted — the
 *     first subscriber starts it, the last one stops it;
 *   • the engine's rules: no tick while the tab is hidden and one load on return,
 *     never two loads of a key in flight, a rejected load doubles the wait (capped),
 *     a success resets it;
 *   • `nextDelayMs` lets a resource pick its cadence from what it just read (quick
 *     while something is live, lazy when idle);
 *   • `refresh(param)` forces a load (`fresh: true`), coalesced with one in flight.
 */

/** A poll is keyed by a primitive (a project id, a marketplace side) — one loop per value. */
export type SharedPollParam = string | number | null | undefined;

export interface SharedPollConfig<P extends SharedPollParam, T> {
  /** The value every key starts with (and every disabled reader sees). */
  initial: T;
  /** Read the resource. Throw to signal a failure (keeps the last value, backs off). */
  load: (param: P, opts: { fresh: boolean }) => Promise<T>;
  /** The wait after a successful load. */
  nextDelayMs: (value: T) => number;
  /** Ceiling of the failure backoff. Default eight times the first `nextDelayMs(initial)`. */
  maxDelayMs?: number;
}

export interface SharedPoll<P extends SharedPollParam, T> {
  initial: T;
  subscribe: (param: P, listener: () => void) => () => void;
  get: (param: P) => T;
  refresh: (param: P) => void;
}

interface Slot<T> {
  value: T;
  listeners: Set<() => void>;
  loop: PollLoop;
}

export function createSharedPoll<P extends SharedPollParam, T>(config: SharedPollConfig<P, T>): SharedPoll<P, T> {
  const keyOf = (param: P) => `${typeof param}:${String(param)}`;
  const slots = new Map<string, Slot<T>>();
  const baseDelay = config.nextDelayMs(config.initial);
  const maxDelay = config.maxDelayMs ?? baseDelay * MAX_BACKOFF_FACTOR;

  return {
    initial: config.initial,
    subscribe(param, listener) {
      const key = keyOf(param);
      let slot = slots.get(key);
      if (!slot) {
        const created: Slot<T> = { value: config.initial, listeners: new Set(), loop: { refresh: async () => undefined, stop: () => undefined } };
        created.loop = startPollLoop<T>(
          async (_signal, { fresh }) => {
            const next = await config.load(param, { fresh });
            if (!Object.is(next, created.value)) {
              created.value = next;
              for (const l of created.listeners) l();
            }
            return next;
          },
          { intervalMs: baseDelay, nextDelayMs: config.nextDelayMs, maxDelayMs: maxDelay, coalesceRefresh: true },
        );
        slot = created;
        slots.set(key, slot);
      }
      slot.listeners.add(listener);
      return () => {
        const s = slots.get(key);
        if (!s) return;
        s.listeners.delete(listener);
        if (s.listeners.size > 0) return;
        s.loop.stop();
        slots.delete(key);
      };
    },
    get(param) {
      return slots.get(keyOf(param))?.value ?? config.initial;
    },
    refresh(param) {
      void slots.get(keyOf(param))?.loop.refresh();
    },
  };
}

const noopSubscribe = () => () => undefined;

/**
 * Read a shared poll from a component. `enabled: false` neither subscribes nor
 * starts a loop, and reads the poll's initial value.
 */
export function useSharedPoll<P extends SharedPollParam, T>(poll: SharedPoll<P, T>, param: P, enabled = true): { value: T; refresh: () => void } {
  const subscribe = useCallback((listener: () => void) => poll.subscribe(param, listener), [poll, param]);
  const getSnapshot = useCallback(() => poll.get(param), [poll, param]);
  const getInitial = useCallback(() => poll.initial, [poll]);
  const value = useSyncExternalStore(enabled ? subscribe : noopSubscribe, enabled ? getSnapshot : getInitial, getInitial);
  const refresh = useCallback(() => poll.refresh(param), [poll, param]);
  return { value, refresh };
}
