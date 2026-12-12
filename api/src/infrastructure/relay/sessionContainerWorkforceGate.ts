/**
 * The gate `SessionContainerDO.fetch` puts in front of the workforce routes (WC-G019): they are questions about a run
 * that is LIVE, so they must never be what starts the container. A request to one while the container is stopped is
 * answered 409 `{ attached: false }` (read by `sessionContainerWorkforceHost` as "not attached") instead of being
 * forwarded — the container class auto-starts on a forwarded fetch, and a status question would otherwise bill minutes.
 */
export const WORKFORCE_ROUTE_PREFIX = '/workforce/';

/** The 409 answer for a workforce route while no container run is live, or null to forward the request. */
export function workforceGateAnswer(pathname: string, containerRunning: boolean): Response | null {
  if (!pathname.startsWith(WORKFORCE_ROUTE_PREFIX) || containerRunning) return null;
  return new Response(JSON.stringify({ attached: false }), { status: 409, headers: { 'Content-Type': 'application/json' } });
}
