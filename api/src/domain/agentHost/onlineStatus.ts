/**
 * Canonical "is this agentHost online?" rule — the single source of truth shared
 * by every route and service that reports liveness (list, fleet, fleet/route,
 * nodes, status).
 *
 * Presence is held by the relay Durable Object: it owns the host's WebSocket and writes
 * `connected` (with `last_seen_at`) once on attach and once on detach. The HTTP heartbeat
 * no longer touches the row, so while a host stays connected `last_seen_at` is only as
 * fresh as its attach — it carries no staleness signal, and `connected` alone decides.
 *
 * LEGACY rows (a cached entry written before `connected` existed) carry only `connectedAt`
 * and the old rule applies to them: `connectedAt` was set when the socket opened and cleared
 * by a best-effort close handler, so a killed host could stay stamped forever, and
 * `lastSeenAt` (refreshed by the 4-minute heartbeat) caught it within
 * {@link AGENT_HOST_STALE_MS}. That branch goes with the contract push that makes
 * `connected` NOT NULL.
 */

/** Legacy window: beats every 4 min with a 7-min write throttle → row ages ≤ 8 min, ≤ 12 min with one dropped beat. */
export const AGENT_HOST_STALE_MS = 15 * 60 * 1000;

type AgentHostLiveness = {
  /** Presence held by the relay DO; absent only on a legacy row. */
  connected?: boolean | null;
  connectedAt: Date | string | null;
  lastSeenAt: Date | string | null;
};

export function isAgentHostOnline(host: AgentHostLiveness, now: number = Date.now()): boolean {
  if (typeof host.connected === 'boolean') return host.connected && host.lastSeenAt != null;
  if (host.connectedAt == null) return false;
  if (host.lastSeenAt == null) return false;
  const seen = host.lastSeenAt instanceof Date ? host.lastSeenAt.getTime() : new Date(host.lastSeenAt).getTime();
  if (Number.isNaN(seen)) return false;
  return now - seen <= AGENT_HOST_STALE_MS;
}
