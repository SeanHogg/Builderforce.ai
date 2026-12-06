/**
 * Agent-host PRESENCE — the one write that says a host is connected or gone.
 *
 * The relay Durable Object holds the host's WebSocket, so it is the only thing that knows
 * when the host attaches and detaches. It reports each moment here ONCE (`POST
 * /api/agent-hosts/:id/presence`), and this stamps `connected` + `last_seen_at`. Nothing
 * else writes liveness: the 4-minute HTTP heartbeat no longer touches the row, so a host
 * that stays connected for hours costs no recurring write and never keeps Neon awake.
 *
 * Both cached answers that depend on presence are dropped with the write: the tenant's
 * "which host is online" egress pick (without it a freshly connected runtime stays invisible
 * to LLM routing for the cache TTL) and the host directory.
 */
import { and, eq } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { agentHosts } from '../../infrastructure/database/schema';
import type { Env } from '../../env';
import { invalidateOnlineAgentHost } from '../llm/hostEgress';
import { invalidateAgentHostDirectory } from './agentHostDirectory';

export async function recordHostPresence(
  db: Db,
  env: Env,
  host: { id: number; tenantId: number },
  connected: boolean,
  now: Date = new Date(),
): Promise<void> {
  await db
    .update(agentHosts)
    .set({ connected, connectedAt: connected ? now : null, lastSeenAt: now })
    .where(and(eq(agentHosts.id, host.id), eq(agentHosts.tenantId, host.tenantId)));
  await invalidateOnlineAgentHost(env, host.tenantId);
  await invalidateAgentHostDirectory(env, host.tenantId);
}
