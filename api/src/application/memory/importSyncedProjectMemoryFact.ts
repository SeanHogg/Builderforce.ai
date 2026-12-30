import { projectMemoryFactId, readProjectMemoryFact } from '@builderforce/local-first';
import { stripReasoningScratchpad } from '@builderforce/agent-loop';
import { hasMinRole, TenantRole } from '../../domain/shared/types';
import type { Env } from '../../env';
import type { Db, Tx } from '../../infrastructure/database/connection';
import { agentMemory } from '../../infrastructure/database/schema';
import { bumpCacheVersion } from '../../infrastructure/cache/readThroughCache';
import { drizzleLedger } from '../knowledge/knowledgeLedger';
import { bumpKnowledgeVersion } from '../knowledge/knowledgeVersion';
import { knowledgeWritePortsFor } from '../knowledge/knowledgeWritePorts';
import { writeKnowledge } from '../knowledge/writeKnowledge';
import {
  appliedExisting, appliedNew, conflict, mutateGate, preludeRejection, rejected, sameCanonical,
} from '../sync/importers/importOutcomes';
import type { SyncMutationImporter } from '../sync/syncPorts';
import { importedProjectMemoryKey, IMPORTED_PROJECT_MEMORY_SOURCE, memoryFactDestinationOwner, memoryFactOwnerId } from './projectMemoryKeys';
import { publishMemoryFactChanges } from './projectMemoryFactProjection';
import { deleteAgentMemoryFact, lockAgentMemoryOwner, scopedAgentMemory, upsertAgentMemoryFact, type AgentMemoryOwner } from './agentMemoryFacts';
import { memoryVersionKey } from './memoryCacheVersion';
import { NO_MEMORY_EMBEDDING } from './memoryEmbeddingPolicy';

async function applyProjectFact(db: Db, env: Env, tenantId: number, projectId: number, key: string, statement: string | null): Promise<boolean> {
  const { store, extracted } = knowledgeWritePortsFor(env, db, tenantId, projectId);
  const source = (await store.factSources([key])).get(key);
  if (source !== undefined && source !== IMPORTED_PROJECT_MEMORY_SOURCE) return false;
  if (statement === null) {
    const removed = await store.deleteFactsByKeys([key], { userId: null, admin: false });
    return removed.length > 0 || source === undefined;
  }
  const result = await writeKnowledge({
    env, db, tenantId, projectId, store, blobs: extracted, userId: null, embedFacts: false, skipVersionBump: true,
    projectMemoryEventOwnsProjection: true,
  }, { facts: [{ key, content: statement, source: IMPORTED_PROJECT_MEMORY_SOURCE, fileAnchors: [] }] });
  return result.factsWritten === 1;
}

async function applyAgentFact(db: Db, tenantId: number, scope: AgentMemoryOwner, key: string, statement: string | null, now: Date): Promise<boolean> {
  const [current] = await db.select({ origin: agentMemory.origin }).from(agentMemory)
    .where(scopedAgentMemory(tenantId, scope, key)).limit(1);
  // Device events update their imported namespace while a person-authored memory remains under its cloud owner.
  if (current?.origin === 'user') return false;
  if (statement === null) {
    await deleteAgentMemoryFact(db, tenantId, scope, key);
  } else {
    await upsertAgentMemoryFact(db, {
      tenantId, scopeKind: scope.kind, scopeId: scope.id, key, content: statement,
      origin: 'ingestion', originExecutionId: null, expiresAt: null, tags: '[]', importance: 0.5,
      ...NO_MEMORY_EMBEDDING,
    }, now);
  }
  return true;
}

/** Governed memory writes and their outbox receipts commit in the same transaction. */
export function projectMemoryFactImporter(tx: Tx, env: Env): SyncMutationImporter {
  const db = tx as unknown as Db;
  return async (event, ctx, sync) => {
    const prelude = preludeRejection(event, ctx);
    if (prelude) return prelude;
    if (!hasMinRole(ctx.auth.role, TenantRole.MANAGER)) return rejected('project_memory_manager_required');
    const scope = memoryFactDestinationOwner(ctx.destination);
    if (!scope) {
      return rejected('project_destination_required');
    }
    if (!['create', 'import', 'update', 'delete'].includes(event.operation)) return rejected('operation_unsupported');
    const deleting = event.operation === 'delete';
    const parsed = readProjectMemoryFact(event.payload, deleting);
    const statement = parsed?.statement && stripReasoningScratchpad(parsed.statement).trim();
    if (!parsed || parsed.expiresAt !== undefined || (!deleting && !statement)
      || event.clientEntityId !== projectMemoryFactId(ctx.destination, parsed.key)) {
      return rejected('project_memory_fact_invalid');
    }
    const fact = { kind: parsed.kind, key: parsed.key, ...(statement ? { statement } : {}) };

    const tenantId = ctx.auth.tenantId;
    if (scope.kind === 'project') await drizzleLedger(db, tenantId, scope.id).lock();
    else await lockAgentMemoryOwner(db, tenantId, scope);
    const mapping = await sync.findMapping(tenantId, event.entityType, event.clientEntityId);
    if (mapping && mapping.destinationKey !== ctx.destinationKey) return rejected('destination_mismatch');
    if (event.operation === 'create' || event.operation === 'import') {
      if (mapping) {
        if (!mapping.deletedAt && sameCanonical(mapping, fact)) return appliedExisting(mapping, fact);
        return conflict(mapping, 'entity_already_imported');
      }
    } else {
      const intentionalRecreate = event.operation === 'update' && mapping?.deletedAt
        && event.baseVersion === mapping.serverVersion;
      const gate = intentionalRecreate ? null : mutateGate(event, ctx, mapping, fact);
      if (gate) return gate;
      if (mapping && !deleting && sameCanonical(mapping, fact)) return appliedExisting(mapping, fact);
    }

    const key = await importedProjectMemoryKey(fact.key);
    const canonical = fact.statement ?? null;
    const wrote = scope.kind === 'project'
      ? await applyProjectFact(db, env, tenantId, scope.id, key, canonical)
      : await applyAgentFact(db, tenantId, scope, key, canonical, ctx.now);
    if (!wrote) return rejected('project_memory_fact_owned_elsewhere');
    await publishMemoryFactChanges(tx, {
      tenantId, scope, actorId: ctx.auth.userId,
      changes: [{ key, statement: canonical }],
      excludeClientEntityId: event.clientEntityId,
    });
    ctx.afterCommit(() => scope.kind === 'project'
      ? bumpKnowledgeVersion(env, tenantId, scope.id)
      : bumpCacheVersion(env, memoryVersionKey(tenantId)));
    return appliedNew(memoryFactOwnerId(scope, key), (mapping?.serverVersion ?? 0) + 1, ctx.destinationKey, fact);
  };
}
