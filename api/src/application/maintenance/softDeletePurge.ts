/**
 * Hard-purge of SOFT-DELETED tenant rows (zero-cost-platform §3.3, "delete frees space").
 *
 * A user deleting a chat or a canvas session only marks the row (`SOFT_DELETE_RULES`), so the bytes
 * stay on disk. The storage measurer already forgives those rows; this is what finally removes them,
 * {@link SOFT_DELETE_PURGE_AFTER_DAYS} days after the delete. The children (messages, objects,
 * events, snapshots) go with the parent through their `ON DELETE CASCADE` foreign keys.
 *
 * The rule (which rows count as deleted, which column dates the delete) is the registry's, read
 * once here and once in the measurer, so what the cap forgives is exactly what is purged.
 * Bounded like every purge (`boundedDelete`) and sent as one batched round trip.
 */
import { sql } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import { brainChats, creationSessions } from '../../infrastructure/database/schema';
import type { Db } from '../../infrastructure/database/connection';
import { DAY_MS } from '../../domain/shared/time';
import { SOFT_DELETE_PURGE_AFTER_DAYS, SOFT_DELETE_RULES } from '../storage/tenantStorageRegistry';
import { boundedDelete, runPurgeBatch, type PurgeStatement } from './boundedPurge';

/** The drizzle table behind each relation that carries a soft-delete rule. */
const SOFT_DELETE_TABLES: Readonly<Record<string, PgTable>> = {
  brain_chats: brainChats,
  creation_sessions: creationSessions,
};

export interface NamedSoftDeletePurge {
  name: string;
  statement: PurgeStatement;
}

/** One bounded delete per soft-delete rule, for rows soft-deleted before `now - purgeAfterDays`. PURE: runs nothing. */
export function softDeletePurgeStatements(db: Db, now: Date, purgeAfterDays: number = SOFT_DELETE_PURGE_AFTER_DAYS): NamedSoftDeletePurge[] {
  const cutoff = new Date(now.getTime() - purgeAfterDays * DAY_MS);
  return Object.entries(SOFT_DELETE_RULES).map(([relation, rule]) => {
    const table = SOFT_DELETE_TABLES[relation];
    if (!table) throw new Error(`No table is registered for the soft-delete rule on ${relation}`);
    return {
      name: `${relation}@soft_deleted`,
      statement: boundedDelete(db, table, sql`(${sql.raw(rule.deleted(relation))}) AND ${sql.raw(`${relation}.${rule.stampColumn}`)} < ${cutoff.toISOString()}::timestamp`),
    };
  });
}

/** Purge the soft-deleted rows past their grace period. `onError` is told which statement failed. */
export async function runSoftDeletePurge(
  db: Db,
  now: Date,
  onError: (name: string, error: unknown) => void,
): Promise<{ statements: number }> {
  const purges = softDeletePurgeStatements(db, now);
  await runPurgeBatch(db, purges, onError);
  return { statements: purges.length };
}
