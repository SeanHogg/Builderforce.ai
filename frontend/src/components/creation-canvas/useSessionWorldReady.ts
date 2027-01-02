import { useEffect } from 'react';
import { recordedFailure } from '@/lib/reportError';
import { loadCanvasWorldSurface } from './canvasLazyPanels';

/** The latest it starts on a page that is never idle, and when it starts in a browser that does not say when it is. */
const START_WITHIN_MS = 5_000;
const START_AFTER_MS = 2_000;

/**
 * Loads a session's World ahead, once the page it is used on has nothing else to do: the next session opens at once, and it is on
 * this device when the connection goes. Somebody saving data loads it when they open a session.
 */
export function useSessionWorldReady(): void {
  useEffect(() => {
    if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return undefined;
    let left = false;
    const load = () => { if (!left) loadCanvasWorldSurface().catch(recordedFailure('useSessionWorldReady', undefined)); };
    if (!window.requestIdleCallback) {
      const timer = setTimeout(load, START_AFTER_MS);
      return () => clearTimeout(timer);
    }
    const idle = window.requestIdleCallback(load, { timeout: START_WITHIN_MS });
    // Not every browser can take the request back: the load then finds the page left.
    return () => { left = true; window.cancelIdleCallback?.(idle); };
  }, []);
}
