/**
 * Does a registered agent (`ide_agents.id`) belong to this workspace? The ownership check a route makes before it acts
 * for a named agent (an agent's own memory): the tenant is the AUTHENTICATED one, so an agent of another workspace is
 * indistinguishable from one that does not exist.
 */
import { and, eq } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { ideAgents } from '../../infrastructure/database/schema';

export async function agentInTenant(db: Db, tenantId: number, agentRef: string): Promise<boolean> {
  const [row] = await db
    .select({ id: ideAgents.id })
    .from(ideAgents)
    .where(and(eq(ideAgents.tenantId, tenantId), eq(ideAgents.id, agentRef)))
    .limit(1);
  return row !== undefined;
}
