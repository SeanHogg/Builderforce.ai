/**
 * Can THIS origin (the host the app is served from) be reached right now? Asked before anything that would throw away
 * the offline copy of the app (`chunkErrorRecovery`): `navigator.onLine` is only trustworthy when it says false, so a
 * browser that claims to be online is checked with one real request.
 */
import { isBrowserOnline } from '@/hooks/useBrowserOnline';
import { fetchWithTransportReport } from './errors/transportFailure';
import { withTimeout } from './withTimeout';

/**
 * Always deployed (a static asset, so it costs no server render). Asked with HEAD: `public/sw.js` answers only GET, so
 * the request always goes to the network and never to its cache race.
 */
const PROBE_URL = '/sw.js';
/** A connection that has not answered by now is not one to reload the app over. */
export const PROBE_TIMEOUT_MS = 3000;

let probing: Promise<boolean> | null = null;

async function probe(): Promise<boolean> {
  const controller = new AbortController();
  const request = fetchWithTransportReport(
    PROBE_URL,
    { method: 'HEAD', cache: 'no-store', redirect: 'error', signal: controller.signal },
    { silent: true },
  );
  // Only an ok answer for a file that is always deployed counts. An outage (5xx), a refusal (4xx) or a redirect (a sign-in
  // or captive page, rejected by `redirect: 'error'`) means the app could not be downloaded again either.
  const reachable = await withTimeout(request, PROBE_TIMEOUT_MS).then((response) => response.ok, () => false);
  controller.abort(); // stops a request that ran past the bound; a no-op once it answered
  return reachable;
}

/**
 * True when the origin answers now. Never rejects (the caller reports) and settles within {@link PROBE_TIMEOUT_MS};
 * callers at the same moment share one probe.
 */
export async function isOriginReachable(): Promise<boolean> {
  if (!isBrowserOnline()) return false;
  probing ??= probe().finally(() => { probing = null; });
  return probing;
}
