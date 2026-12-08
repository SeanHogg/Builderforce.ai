import { sql, type SQL } from 'drizzle-orm';
import { agentHosts } from './schema';

/**
 * Drizzle SQL predicate mirroring {@link isAgentHostOnline} for query-level use
 * (WHERE clauses, FILTER aggregates) where pulling rows into JS first would be
 * wasteful. A host is online while the relay DO holds its connection (`connected`,
 * stamped with `last_seen_at` on attach). See onlineStatus.ts.
 */
export function agentHostOnlineCondition(): SQL {
  return sql`(${agentHosts.connected} and ${agentHosts.lastSeenAt} is not null)`;
}
