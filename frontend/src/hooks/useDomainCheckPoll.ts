/**
 * The client half of the lazy domain checks (docs/specs/zero-cost-platform.md §3.1).
 *
 * `custom-domains`, `sso-domains` and `publisher-domains` no longer run on a clock: the settings
 * read (`GET`) starts the check on the server. So while a settings page is open and a domain still
 * waits on its DNS proof, the page re-reads on this cadence, and the "Check now" button covers the
 * moment right after the record is added. Every domain settings page uses this one hook.
 *
 * Bounded: it stops once nothing is pending, after {@link DOMAIN_CHECK_MAX_TICKS}, and while the tab is hidden.
 */
import { usePolledResource } from './usePolledResource';

export const DOMAIN_CHECK_POLL_MS = 30_000;
/** Twenty minutes of re-reads; after that, "Check now" or a reload. */
export const DOMAIN_CHECK_MAX_TICKS = 40;

export function useDomainCheckPoll(load: (signal: AbortSignal) => unknown, pending: boolean): { refresh: () => void } {
  return usePolledResource(load, {
    intervalMs: DOMAIN_CHECK_POLL_MS,
    enabled: pending,
    // The page has just loaded the state that says "pending": the first re-read waits one interval.
    immediate: false,
    maxTicks: DOMAIN_CHECK_MAX_TICKS,
  });
}
