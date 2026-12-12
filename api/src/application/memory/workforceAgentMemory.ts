/**
 * workforceAgentMemory — a MANIFEST agent's own memory on the platform (WC-G021).
 *
 * A workforce connected to builderforce.ai keeps each agent's memory in `agent_memory` (scope `agent`, 1406), owned by
 * `workforceAgentRef(scope, agentId)`: the agent id qualified by the project/session the workforce runs in, so two
 * apps' `writer` agents never share memory. Every call goes through the governed path (`memoryService`: embed on
 * write, cache version bump on write, cached recall and list) and answers ONLY the agent's own scope — the workspace's
 * shared facts are never returned here, and a forget never reaches a shared fact of the same key.
 *
 * The routes depend on {@link WorkforceAgentMemoryPort}, never on a table. A failed call THROWS (the route reports it);
 * the connected adapter on the client reports it through the workforce's event channel and falls back to the host store.
 */
import { bumpCacheVersion } from '../../infrastructure/cache/readThroughCache';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { workforceAgentRef } from '../../domain/memory/workforceAgentRef';
import { deleteAgentMemoryFact } from './agentMemoryFacts';
import { memoryVersionKey } from './memoryCacheVersion';
import { listGovernedMemories, recall, remember } from './memoryService';

/** Whose memory: the workspace scope (project/session) and the manifest agent id inside it. */
export interface WorkforceAgentKey {
  scope: string;
  agentId: string;
}

/** One fact of an agent's own memory, as the workforce's memory port reads it (`id` is the fact's key). */
export interface WorkforceMemoryEntry {
  id: string;
  title: string;
  body: string;
}

export interface WorkforceMemoryFact {
  title: string;
  body: string;
  kind?: string;
}

export interface WorkforceAgentMemoryPort {
  recall(who: WorkforceAgentKey, query: string, limit?: number): Promise<WorkforceMemoryEntry[]>;
  list(who: WorkforceAgentKey, limit?: number): Promise<WorkforceMemoryEntry[]>;
  remember(who: WorkforceAgentKey, fact: WorkforceMemoryFact): Promise<{ id: string }>;
  forget(who: WorkforceAgentKey, id: string): Promise<boolean>;
}

const KEY_MAX = 255;

export function workforceAgentMemory(env: Env, db: Db, tenantId: number): WorkforceAgentMemoryPort {
  const ctxFor = (who: WorkforceAgentKey) => ({ tenantId, agentId: workforceAgentRef(who.scope, who.agentId) });
  const entry = (key: string, content: string): WorkforceMemoryEntry => ({ id: key, title: key, body: content });

  return {
    async recall(who, query, limit) {
      const result = await recall(env, db, ctxFor(who), query, limit);
      if (!result.ok) throw new Error(result.error ?? 'Failed to recall agent memory');
      return (result.entries ?? []).filter((e) => e.scope === 'agent').map((e) => entry(e.key, e.content));
    },
    async list(who, limit) {
      const rows = await listGovernedMemories(env, db, ctxFor(who), limit !== undefined ? { limit } : undefined);
      return rows.filter((row) => row.scope === 'agent').map((row) => entry(row.key, row.content));
    },
    async remember(who, fact) {
      const key = fact.title.trim().slice(0, KEY_MAX);
      const stored = await remember(env, db, { ...ctxFor(who), origin: 'agent' }, {
        key, content: fact.body, scope: 'agent', ...(fact.kind ? { tags: [fact.kind] } : {}),
      });
      if (!stored.ok) throw new Error(stored.error ?? 'Failed to store agent memory');
      return { id: key };
    },
    async forget(who, id) {
      const ref = workforceAgentRef(who.scope, who.agentId);
      const removed = await deleteAgentMemoryFact(db, tenantId, { kind: 'agent', id: 0, ref }, id.trim().slice(0, KEY_MAX));
      if (removed) await bumpCacheVersion(env, memoryVersionKey(tenantId));
      return removed;
    },
  };
}
