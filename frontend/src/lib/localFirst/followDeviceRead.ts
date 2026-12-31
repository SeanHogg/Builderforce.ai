/**
 * Keep a list read from this device's replica current: read it now, and again as the replica changes.
 *
 * A list that read once kept showing what it had: a rename replayed by the rail a moment after the library
 * had read, or a board first written while it was already on screen, was missing until the next visit.
 * This follows the store's own change notification (`store.subscribe`).
 *
 * That notification says nothing of what changed, comes with every autosave, transcript row and sync round,
 * and each read loads and clones the whole snapshot. So a run of commits is answered by ONE read once it
 * has been quiet for `QUIET_MS`, or after `MAX_WAIT_MS` when it does not go quiet; a hidden tab reads on
 * return; and a read never overlaps the one before it.
 *
 * The runtime is waited for (`studioBoot`), neither loaded nor booted here: the read is what boots it. A read
 * that booted none did not reach the board library, so it is tried again.
 */
import { reportStudioFailure } from '@/lib/pendingWork';
import { isDocumentHidden } from '@/lib/polling/pollPolicy';
import { retryWhenReachable } from '@/lib/retryWhenReachable';
import { studioBootStarted, whenStudioRuntimeBooted } from './studioBoot';
import type { StudioRuntime } from './studioRuntime';

/** A list may lag its board: longer than the 150 ms the open board's own readers wait, and than the 300 ms autosave. */
export const QUIET_MS = 500;
export const MAX_WAIT_MS = 3_000;
/** How often a list whose runtime did not come up is read again, each time once the origin answers. */
const MAX_RETRIES = 3;

export interface FollowedRead {
  /** Settles with the first read. */
  first: Promise<void>;
  stop: () => void;
}

/** The previous value when a re-read brought the same rows, so nothing that depends on it runs again. */
export const keepEqual = <T>(previous: T, next: T): T => (JSON.stringify(previous) === JSON.stringify(next) ? previous : next);

/** This page's runtime once a follower has met it: the next one subscribes before it reads, and needs no second read. */
let known: StudioRuntime | undefined;

/** `read` reports its own failures and does not reject. */
export function followDeviceRead(read: () => Promise<void>): FollowedRead {
  let stopped = false;
  let reading = false;
  let stale = false;
  /** Commits were seen while the tab was hidden. */
  let missed = false;
  let waitingSince: number | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let unsubscribe: (() => void) | undefined;
  let retries = 0;
  let stopRetry: (() => void) | undefined;

  const run = async (): Promise<void> => {
    if (reading) { stale = true; return; }
    reading = true;
    try {
      do { stale = false; await read(); } while (stale && !stopped);
    } finally {
      reading = false;
    }
  };
  const failed = (error: unknown): void => { void reportStudioFailure('followDeviceRead', error); };

  const reread = (): void => {
    waitingSince = undefined;
    missed = isDocumentHidden();
    if (!missed) run().catch(failed);
  };
  const committed = (): void => {
    const now = Date.now();
    waitingSince ??= now;
    clearTimeout(timer);
    timer = setTimeout(reread, Math.max(0, Math.min(QUIET_MS, waitingSince + MAX_WAIT_MS - now)));
  };

  const follow = (runtime: StudioRuntime): void => {
    known = runtime;
    stopRetry?.();
    unsubscribe = runtime.store.subscribe(committed);
  };
  const attach = async (): Promise<void> => {
    if (stopped || unsubscribe) return;
    if (!studioBootStarted()) retryLater();
    const runtime = await whenStudioRuntimeBooted();
    if (stopped || unsubscribe || !runtime) return;
    follow(runtime);
    // What was committed between the last read and the subscription.
    await run();
  };

  // The browser may have been online all along (one chunk that failed), so its `online` event is not enough.
  function retryLater(): void {
    stopRetry?.();
    if (stopped || retries >= MAX_RETRIES) return;
    retries += 1;
    stopRetry = retryWhenReachable(readAndAttach);
  }
  const notAttached = (error: unknown): void => {
    failed(error);
    retryLater();
  };
  // Read again, which boots the runtime when it can, and follow.
  function readAndAttach(): void { if (!unsubscribe) run().then(attach).catch(notAttached); }

  const onVisible = (): void => { if (missed) reread(); };
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('online', readAndAttach);

  const following = known;
  if (following) follow(following);
  const first = run();
  if (!following) void first.then(attach).catch(notAttached);

  return {
    first,
    stop: () => {
      stopped = true;
      clearTimeout(timer);
      unsubscribe?.();
      stopRetry?.();
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', readAndAttach);
    },
  };
}
