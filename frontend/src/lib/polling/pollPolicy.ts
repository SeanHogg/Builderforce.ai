/**
 * The polling rules, written once.
 *
 * Every client poll in the product follows the same two decisions: a hidden tab
 * does not fetch (a phone in a pocket must not keep the database awake), and a
 * failed load doubles the wait up to a ceiling (an outage costs one request a
 * minute, not one every few seconds). The one polling engine (`startPollLoop` in
 * hooks/usePolledResource.ts, behind `usePolledResource`, `createSharedPoll` and
 * the canvas workflow poll) reads them from here. Socket reconnects follow the
 * same two rules through `reconnectPolicy`.
 */

/** A failed load may stretch the wait to at most this many base intervals. */
export const MAX_BACKOFF_FACTOR = 8;

/**
 * The cadence of the lazy domain checks (docs/specs/zero-cost-platform.md §3.1): `custom-domains`,
 * `sso-domains` and `publisher-domains` run when the settings read (`GET`) happens, so while a
 * domain still waits on its DNS proof the page re-reads every 30 s (the first re-read waits one
 * interval — the page just loaded the "pending" state), for twenty minutes (40 ticks); after that,
 * "Check now" or a reload. Spread into `usePolledResource` with `enabled: <pending>`.
 */
export const DOMAIN_CHECK_POLL = { intervalMs: 30_000, immediate: false, maxTicks: 40 } as const;

/** True while the document is hidden. False outside a browser, where there is no tab to hide. */
export function isDocumentHidden(): boolean {
  return typeof document !== 'undefined' && document.visibilityState === 'hidden';
}

/**
 * Resolve once the document is visible — at once when it already is, or outside a
 * browser. For an imperative wait loop (no component to hang `usePolledResource`
 * on): a hidden tab parks here instead of asking. Rejects when `signal` aborts.
 */
export function whenDocumentVisible(signal?: AbortSignal): Promise<void> {
  const abortError = () => signal?.reason ?? new DOMException('Aborted', 'AbortError');
  if (signal?.aborted) return Promise.reject(abortError());
  if (!isDocumentHidden()) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const done = () => {
      document.removeEventListener('visibilitychange', onChange);
      signal?.removeEventListener('abort', onAbort);
    };
    const onChange = () => { if (!isDocumentHidden()) { done(); resolve(); } };
    const onAbort = () => { done(); reject(abortError()); };
    document.addEventListener('visibilitychange', onChange);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/** The wait after a failed load: double the current one (never below `baseMs`), capped at `maxMs`. */
export function backoffDelay(currentMs: number, baseMs: number, maxMs: number = baseMs * MAX_BACKOFF_FACTOR): number {
  return Math.min(Math.max(currentMs, baseMs) * 2, maxMs);
}
