import { sql, type SQL } from 'drizzle-orm';
import { agentHosts } from './schema';
import { AGENT_HOST_STALE_MS } from '../../domain/agentHost/onlineStatus';

/**
 * Drizzle SQL predicate mirroring {@link isAgentHostOnline} for query-level use
 * (WHERE clauses, FILTER aggregates) where pulling rows into JS first would be
 * wasteful. A host is online while the relay DO holds its connection (`connected`,
 * stamped with `last_seen_at` on attach). A row the DO never wrote (`connected` null) is
 * judged by the legacy rule — stamped AND heard from within the staleness window — until
 * the contract push makes the column NOT NULL. See onlineStatus.ts.
 */
const AGENT_HOST_STALE_SECONDS = Math.round(AGENT_HOST_STALE_MS / 1000);

export function agentHostOnlineCondition(): SQL {
  return sql`(case when ${agentHosts.connected} is not null then ${agentHosts.connected} and ${agentHosts.lastSeenAt} is not null else ${agentHosts.connectedAt} is not null and ${agentHosts.lastSeenAt} > now() - make_interval(secs => ${AGENT_HOST_STALE_SECONDS}) end)`;
}
