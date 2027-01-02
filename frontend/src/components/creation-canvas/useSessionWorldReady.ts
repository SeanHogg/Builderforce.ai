import { useEffect } from 'react';
import { recordedFailure } from '@/lib/reportError';
import { loadCanvasWorldSurface } from './canvasLazyPanels';

/** The latest it starts on a page that is never idle, and when it starts in a browser that does not say when it is. */
const START_WITHIN_MS = 5_000;
const START_AFTER_MS = 2_000;

/** Runs `load` once the page has nothing else to do; the answer takes it back. */
function whenIdle(load: () => void): () => void {
  if (!window.requestIdleCallback) {
    const timer = setTimeout(load, START_AFTER_MS);
    return () => clearTimeout(timer);
  }
  const idle = window.requestIdleCallback(load, { timeout: START_WITHIN_MS });
  return () => window.cancelIdleCallback?.(idle);
}

/**
 * Loads a session's World ahead, once the page it is used on has nothing else to do: the next session opens at once, and it is on
 * this device when the connection goes. Somebody saving data loads it when they open a session. `after`: what the page itself shows
 * comes first. `board`: loads the session's board with it, where the shell has not. Keep both between renders.
 */
export function useSessionWorldReady(after?: Promise<void>, board?: () => Promise<unknown>): void {
  useEffect(() => {
    if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return undefined;
    let left = false, takeBack: (() => void) | undefined;
    const failed = recordedFailure('useSessionWorldReady', undefined);
    const load = () => {
      // Not every browser can take the request back: the load then finds the page left.
      if (left) return;
      loadCanvasWorldSurface().catch(failed);
      board?.().catch(failed);
    };
    const wait = () => { if (!left) takeBack = whenIdle(load); };
    if (after) after.then(wait).catch(failed); else wait();
    return () => { left = true; takeBack?.(); };
  }, [after, board]);
}
