/**
 * The two steps the project and ticket importers (rows keyed by a unique `key`) share,
 * written once: answering a failed write, and archiving a mapped row on a delete. What
 * differs — the codes, the table, the tombstone — is a typed parameter.
 */

import { and, eq } from 'drizzle-orm';
import type { Tx } from '../../../infrastructure/database/connection';
import { projects, tasks } from '../../../infrastructure/database/schema';
import { reportCaughtError } from '../../observability/caughtErrorReporter';
import { isUniqueViolation } from '../../../infrastructure/database/uniqueViolation';
import type { SyncEntityMappingRow, SyncEventInput, SyncImportContext } from '../syncPorts';
import { mappedServerKey } from '../syncIds';
import {
  appliedNew,
  insertedId,
  mutateGate,
  rejected,
  type BoundedImportOutcome,
} from './index';

/** How one importer's failed write is reported and answered. */
export interface KeyedWriteFailure {
  /** The importer's file, named in the report. */
  source: string;
  /** The answer for a unique-key violation. */
  conflictCode: string;
  /** The answer for any other failure (reported, never swallowed). */
  failedCode: string;
}

export function keyedWriteFailure(error: unknown, spec: KeyedWriteFailure, operation: string): BoundedImportOutcome {
  if (isUniqueViolation(error)) return rejected(spec.conflictCode);
  reportCaughtError(error, { source: spec.source, operation });
  return rejected(spec.failedCode);
}

/** What differs between archiving a project and archiving a ticket: all data. */
export interface ArchiveRow {
  /** The table the row is in; both have a numeric `id` and a `tenantId`. */
  table: typeof projects | typeof tasks;
  /** The columns that archive the row (`updatedAt` is added). */
  set: Record<string, unknown>;
  /** The stored payload of the tombstone, which the delete gate compares against. */
  tombstone: unknown;
  failure: KeyedWriteFailure;
  /** The importer's operation name, for the failure report. */
  operation: string;
  /** The answer when the row is no longer there. */
  notFoundCode: string;
}

/** Delete a mapped row by archiving it: gate, resolve the server id, archive, acknowledge. */
export async function archiveMappedRow(
  tx: Tx,
  event: SyncEventInput,
  ctx: SyncImportContext,
  mapping: SyncEntityMappingRow | null,
  spec: ArchiveRow,
): Promise<BoundedImportOutcome> {
  const gate = mutateGate(event, ctx, mapping, spec.tombstone);
  if (gate) return gate;
  const current = mapping as SyncEntityMappingRow;
  const id = mappedServerKey(current);
  if (id === null) return rejected('server_id_invalid');
  const table = spec.table as typeof tasks;
  try {
    const rows = await tx.transaction((savepoint) => savepoint
      .update(table)
      .set({ ...spec.set, updatedAt: ctx.now } as never)
      .where(and(eq(table.id, id), eq(table.tenantId, ctx.auth.tenantId)))
      .returning({ id: table.id }));
    if (insertedId(rows) === null) return rejected(spec.notFoundCode);
    return appliedNew(current.serverId, current.serverVersion + 1, ctx.destinationKey, spec.tombstone);
  } catch (error) {
    return keyedWriteFailure(error, spec.failure, spec.operation);
  }
}
