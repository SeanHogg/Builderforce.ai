/**
 * Schema — the Operations page's last-run record (migration 1383 / transactional 0036).
 *
 * LIVES ON THE OPERATIONAL ENDPOINT: `transactional-migrations/0036_operation_runs.sql` creates
 * it there and the primary track carries the same DDL so single-database environments have the
 * table too. Resolved through `siblingDatabaseOf(db, 'operational')` by
 * `application/operations/operationRunsRepository.ts`, the only reader and writer.
 *
 * One row per run of one operation (`key` is the registry key in `application/operations/groups`).
 * The acting user is a plain id, never a key: this endpoint cannot enforce one across Neon
 * projects. Retention is 90 days (`SWEPT_TABLES`).
 */
import { boolean, index, pgTable, text, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

export const operationRuns = pgTable('operation_runs', {
  id:          uuid('id').primaryKey().defaultRandom(),
  key:         varchar('key', { length: 64 }).notNull(),
  startedAt:   timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
  /** NULL until the run reports back; a row that stays NULL is a run that never finished. */
  finishedAt:  timestamp('finished_at', { withTimezone: true }),
  ok:          boolean('ok'),
  summary:     text('summary'),
  actorUserId: varchar('actor_user_id', { length: 64 }),
  /** 'manual' | 'event' | 'lazy' | 'group' */
  trigger:     varchar('trigger', { length: 16 }).notNull().default('manual'),
}, (t) => ({
  keyStartedIdx: index('idx_operation_runs_key_started').on(t.key, t.startedAt),
  startedIdx:    index('idx_operation_runs_started').on(t.startedAt),
}));
