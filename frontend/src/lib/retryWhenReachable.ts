/**
 * After a recovery stopped because this origin could not be reached (`chunkErrorRecovery`'s `offline` outcome): keep
 * asking, and run the retry once it answers. The browser's `online` event alone is not enough: it fires before the
 * network really works (a laptop waking), it can fire before anyone listens, and it never comes when the browser was
 * online all along (an outage of the site). The waiting is the ONE polling engine's: it doubles the wait up to a
 * ceiling and asks nothing while the tab is hidden.
 */
import { startPollLoop, type PollLoop } from '@/hooks/usePolledResource';
import { isDocumentHidden } from './polling/pollPolicy';
import { isOriginReachable } from './originReachability';

/** The first wait; it doubles per failed answer up to {@link RETRY_MAX_MS}. */
export const RETRY_BASE_MS = 3_000;
export const RETRY_MAX_MS = 60_000;

/**
 * Runs `retry` once, when the origin answers, or whatever else `isReachable` asks. Returns the stop: nothing is asked and nothing
 * runs after it.
 */
export function retryWhenReachable(retry: () => void, isReachable: () => Promise<boolean> = isOriginReachable): () => void {
  const ask = async (signal: AbortSignal) => {
    const reachable = await isReachable();
    if (signal.aborted) return;
    // The engine reads a rejected load as "wait longer".
    if (!reachable) throw new Error('Still unreachable');
    stop();
    retry();
  };
  const start = (immediate: boolean): PollLoop =>
    startPollLoop(ask, { intervalMs: RETRY_BASE_MS, maxDelayMs: RETRY_MAX_MS, immediate });

  // The origin has just failed to answer, so the first question waits.
  let loop = start(false);
  /** Something changed: ask now, and wait short again if it still does not answer. */
  const restart = () => {
    loop.stop();
    loop = start(true);
  };
  const onVisibility = () => { if (!isDocumentHidden()) restart(); };
  function stop() {
    loop.stop();
    window.removeEventListener('online', restart);
    document.removeEventListener('visibilitychange', onVisibility);
  }
  window.addEventListener('online', restart);
  document.addEventListener('visibilitychange', onVisibility);
  return stop;
}
