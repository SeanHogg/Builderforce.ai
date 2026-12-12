import { and, eq, or, sql, type SQL } from 'drizzle-orm';
import { inTransaction, type Db } from '../../infrastructure/database/connection';
import { agentMemory } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { publishMemoryFactChanges } from './projectMemoryFactProjection';
import { isImportedProjectMemoryKey, type MemoryFactOwner } from './projectMemoryKeys';

export type AgentMemoryOwner = Extract<MemoryFactOwner, { kind: 'tenant' | 'ticket' }>;

/** Every owner an `agent_memory` row can have: a shared one (tenant / ticket) or ONE agent's own (`agent_ref`, 1406). */
export type AgentMemoryRowOwner = AgentMemoryOwner | { kind: 'agent'; id: 0; ref: string };

type AgentMemoryWrite = Omit<typeof agentMemory.$inferInsert, 'id' | 'createdAt' | 'updatedAt'> & {
  scopeKind: AgentMemoryRowOwner['kind'];
  scopeId: number;
};

/** The `agent_ref` a scope's rows carry: the agent's id for an `agent` scope, '' for every shared one. */
const agentRefOf = (scope: { kind: string; ref?: string }): string => (scope.kind === 'agent' ? scope.ref ?? '' : '');

/**
 * THE predicate for "rows in these scopes" — kind, owner id AND agent_ref, so an agent's own rows are reachable only
 * through that agent's scope, and a shared scope never reads an agent's private rows.
 */
export function agentMemoryScopeClause(scopes: ReadonlyArray<{ kind: string; id: number; ref?: string }>): SQL | undefined {
  return or(...scopes.map((s) => and(eq(agentMemory.scopeKind, s.kind), eq(agentMemory.scopeId, s.id), eq(agentMemory.agentRef, agentRefOf(s)))));
}

export function scopedAgentMemory(tenantId: number, scope: AgentMemoryRowOwner, key: string) {
  return scopedToTenant(agentMemory, tenantId,
    eq(agentMemory.scopeKind, scope.kind), eq(agentMemory.scopeId, scope.id), eq(agentMemory.agentRef, agentRefOf(scope)), eq(agentMemory.key, key));
}

export async function lockAgentMemoryOwner(db: Db, tenantId: number, scope: AgentMemoryOwner): Promise<void> {
  const lockKey = `agent-memory:${tenantId}:${scope.kind}:${scope.id}`;
  await db.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`);
}

/** The governed tenant/ticket store and its sync importer use the same replace semantics. */
export async function upsertAgentMemoryFact(db: Db, row: AgentMemoryWrite, now: Date): Promise<void> {
  const { tenantId, scopeKind, scopeId, agentRef, key, ...fields } = row;
  await db.insert(agentMemory).values(row).onConflictDoUpdate({
    target: [agentMemory.tenantId, agentMemory.scopeKind, agentMemory.scopeId, agentMemory.agentRef, agentMemory.key],
    set: { ...fields, updatedAt: now },
  });
}

export async function deleteAgentMemoryFact(db: Db, tenantId: number, scope: AgentMemoryRowOwner, key: string): Promise<boolean> {
  const removed = await db.delete(agentMemory).where(scopedAgentMemory(tenantId, scope, key)).returning({ id: agentMemory.id });
  return removed.length > 0;
}

/** A bound device mirror changes only after its canonical owner changes. */
export async function mutateAgentMemoryFact(input: {
  db: Db; tenantId: number; scope: AgentMemoryOwner; key: string; statement: string | null; expiresAt?: Date | null; actorId: string | null;
}, mutate: (db: Db) => Promise<boolean>): Promise<boolean> {
  const { db, tenantId, scope, key, statement, expiresAt, actorId } = input;
  if (!isImportedProjectMemoryKey(key)) return mutate(db);
  return inTransaction(db, async (tx) => {
    const handle = tx as unknown as Db;
    await lockAgentMemoryOwner(handle, tenantId, scope);
    const changed = await mutate(handle);
    if (changed) {
      await publishMemoryFactChanges(tx, {
        tenantId, scope, actorId, changes: [{ key, statement, expiresAt: expiresAt?.toISOString() }],
      });
    }
    return changed;
  });
}
