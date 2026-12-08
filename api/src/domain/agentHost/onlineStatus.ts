/**
 * Canonical "is this agentHost online?" rule — the single source of truth shared
 * by every route and service that reports liveness (list, fleet, fleet/route,
 * nodes, status).
 *
 * Presence is held by the relay Durable Object: it owns the host's WebSocket and writes
 * `connected` (with `last_seen_at`) once on attach and once on detach. The HTTP heartbeat
 * no longer touches the row, so while a host stays connected `last_seen_at` is only as
 * fresh as its attach — it carries no staleness signal, and `connected` alone decides.
 * `connected_at` is a timestamp only: it is never consulted for liveness (migration 1400
 * made `connected` NOT NULL, which retired the old `connectedAt` + heartbeat-freshness rule).
 */

type AgentHostLiveness = {
  /** Presence held by the relay DO. */
  connected: boolean;
  lastSeenAt: Date | string | null;
};

export function isAgentHostOnline(host: AgentHostLiveness): boolean {
  return host.connected && host.lastSeenAt != null;
}
