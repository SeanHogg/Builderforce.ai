import { projectMemoryFactId, readProjectMemoryFact } from '@builderforce/local-first';
import { stripReasoningScratchpad } from '@builderforce/agent-loop';
import { parseSyncId } from '../../domain/sync/syncProtocol';
import { hasMinRole, TenantRole } from '../../domain/shared/types';
import type { Env } from '../../env';
import type { Db, Tx } from '../../infrastructure/database/connection';
import { drizzleLedger } from '../knowledge/knowledgeLedger';
import { bumpKnowledgeVersion } from '../knowledge/knowledgeVersion';
import { knowledgeWritePortsFor } from '../knowledge/knowledgeWritePorts';
import { writeKnowledge } from '../knowledge/writeKnowledge';
import {
  appliedExisting, appliedNew, conflict, mutateGate, preludeRejection, rejected, sameCanonical,
} from '../sync/importers';
import type { SyncMutationImporter } from '../sync/syncPorts';
import { importedProjectMemoryKey, IMPORTED_PROJECT_MEMORY_SOURCE, projectMemoryOwnerId } from './projectMemoryKeys';
import { publishProjectMemoryFactChanges } from './projectMemoryFactProjection';

/** Project memory writes and their outbox receipts commit on the same transaction. */
export function projectMemoryFactImporter(tx: Tx, env: Env): SyncMutationImporter {
  const db = tx as unknown as Db;
  return async (event, ctx, sync) => {
    const prelude = preludeRejection(event, ctx);
    if (prelude) return prelude;
    if (!hasMinRole(ctx.auth.role, TenantRole.MANAGER)) return rejected('project_memory_manager_required');
    const projectId = ctx.destination.kind === 'bound' ? parseSyncId(ctx.destination.projectId) : null;
    if (projectId == null || ctx.destination.kind !== 'bound' || ctx.destination.accountId || ctx.destination.repository) {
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
    await drizzleLedger(db, tenantId, projectId).lock();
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
    const { store, extracted } = knowledgeWritePortsFor(env, db, tenantId, projectId);
    const source = (await store.factSources([key])).get(key);
    if (source !== undefined && source !== IMPORTED_PROJECT_MEMORY_SOURCE) return rejected('project_memory_fact_owned_elsewhere');
    if (deleting) {
      const removed = await store.deleteFactsByKeys([key], { userId: null, admin: false });
      if (removed.length === 0 && source !== undefined) return rejected('project_memory_fact_owned_elsewhere');
    } else {
      const result = await writeKnowledge({
        env, db, tenantId, projectId, store, blobs: extracted, userId: null, embedFacts: false, skipVersionBump: true,
        projectMemoryEventOwnsProjection: true,
      }, { facts: [{ key, content: fact.statement!, source: IMPORTED_PROJECT_MEMORY_SOURCE, fileAnchors: [] }] });
      if (result.factsWritten !== 1) return rejected('project_memory_fact_owned_elsewhere');
    }
    await publishProjectMemoryFactChanges(tx, {
      tenantId, projectId, actorId: ctx.auth.userId,
      changes: [{ key, statement: deleting ? null : fact.statement! }],
      excludeClientEntityId: event.clientEntityId,
    });
    ctx.afterCommit(() => bumpKnowledgeVersion(env, tenantId, projectId));
    return appliedNew(projectMemoryOwnerId(projectId, key), (mapping?.serverVersion ?? 0) + 1, ctx.destinationKey, fact);
  };
}
