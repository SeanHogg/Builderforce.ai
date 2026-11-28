import { eq, sql } from 'drizzle-orm';
import { inTransaction, type Db } from '../../infrastructure/database/connection';
import { agentMemory } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { publishMemoryFactChanges } from './projectMemoryFactProjection';
import { isImportedProjectMemoryKey, type MemoryFactOwner } from './projectMemoryKeys';

export type AgentMemoryOwner = Extract<MemoryFactOwner, { kind: 'tenant' | 'ticket' }>;

type AgentMemoryWrite = Omit<typeof agentMemory.$inferInsert, 'id' | 'createdAt' | 'updatedAt'> & {
  scopeKind: AgentMemoryOwner['kind'];
  scopeId: number;
};

export function scopedAgentMemory(tenantId: number, scope: AgentMemoryOwner, key: string) {
  return scopedToTenant(agentMemory, tenantId,
    eq(agentMemory.scopeKind, scope.kind), eq(agentMemory.scopeId, scope.id), eq(agentMemory.key, key));
}

export async function lockAgentMemoryOwner(db: Db, tenantId: number, scope: AgentMemoryOwner): Promise<void> {
  const lockKey = `agent-memory:${tenantId}:${scope.kind}:${scope.id}`;
  await db.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`);
}

/** The governed tenant/ticket store and its sync importer use the same replace semantics. */
export async function upsertAgentMemoryFact(db: Db, row: AgentMemoryWrite, now: Date): Promise<void> {
  const { tenantId, scopeKind, scopeId, key, ...fields } = row;
  await db.insert(agentMemory).values(row).onConflictDoUpdate({
    target: [agentMemory.tenantId, agentMemory.scopeKind, agentMemory.scopeId, agentMemory.key],
    set: { ...fields, updatedAt: now },
  });
}

export async function deleteAgentMemoryFact(db: Db, tenantId: number, scope: AgentMemoryOwner, key: string): Promise<boolean> {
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
