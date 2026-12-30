/**
 * The entry every bounded sync importer shares, written once and driven by data: refuse a
 * wrong entity type, run the prelude, look the mapping up, then route by operation
 * (`import` is a create). An importer is its entity type plus three routes; it has no
 * dispatch of its own.
 */

import type { Tx } from '../../../infrastructure/database/connection';
import type { SyncEntityMappingRow, SyncEventInput, SyncImportContext, SyncStoreSet, BoundedImportOutcome } from '../syncPorts';
import { preludeRejection, rejected } from './importOutcomes';

/** The per-operation handlers of one entity type; each receives the entity's existing mapping (or null). */
export interface SyncEntityHandlers {
  create(mapping: SyncEntityMappingRow | null): Promise<BoundedImportOutcome>;
  update(mapping: SyncEntityMappingRow | null): Promise<BoundedImportOutcome>;
  remove(mapping: SyncEntityMappingRow | null): Promise<BoundedImportOutcome>;
}

async function dispatchSyncEntityEvent(
  event: SyncEventInput,
  ctx: SyncImportContext,
  stores: SyncStoreSet,
  entityType: string,
  handlers: SyncEntityHandlers,
): Promise<BoundedImportOutcome> {
  if (event.entityType !== entityType) return rejected('entity_type_rejected');
  const prelude = preludeRejection(event, ctx);
  if (prelude) return prelude;
  const mapping = await stores.findMapping(ctx.auth.tenantId, event.entityType, event.clientEntityId);
  if (event.operation === 'delete') return handlers.remove(mapping);
  if (event.operation === 'update') return handlers.update(mapping);
  if (event.operation === 'create' || event.operation === 'import') return handlers.create(mapping);
  return rejected('operation_unsupported');
}

/** What every route is handed: the event and its context. */
export interface SyncCall {
  event: SyncEventInput;
  ctx: SyncImportContext;
  stores: SyncStoreSet;
  tx: Tx;
}

/** One operation of an entity; `Extra` is whatever the importer's entry takes beyond the common four. */
export type SyncRoute<Extra extends unknown[]> = (
  call: SyncCall,
  mapping: SyncEntityMappingRow | null,
  ...extra: Extra
) => Promise<BoundedImportOutcome>;

export interface SyncRoutes<Extra extends unknown[]> {
  create: SyncRoute<Extra>;
  update: SyncRoute<Extra>;
  remove: SyncRoute<Extra>;
}

/** An importer's entry: `(event, ctx, stores, tx, ...extra)`. */
export type SyncImporter<Extra extends unknown[]> = (
  event: SyncEventInput,
  ctx: SyncImportContext,
  stores: SyncStoreSet,
  tx: Tx,
  ...extra: Extra
) => Promise<BoundedImportOutcome>;

export function defineSyncImporter<Extra extends unknown[] = []>(
  entityType: string,
  routes: SyncRoutes<Extra>,
): SyncImporter<Extra> {
  return (event, ctx, stores, tx, ...extra) => {
    const call: SyncCall = { event, ctx, stores, tx };
    return dispatchSyncEntityEvent(event, ctx, stores, entityType, {
      create: (mapping) => routes.create(call, mapping, ...extra),
      update: (mapping) => routes.update(call, mapping, ...extra),
      remove: (mapping) => routes.remove(call, mapping, ...extra),
    });
  };
}
