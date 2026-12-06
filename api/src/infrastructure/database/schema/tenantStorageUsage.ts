/**
 * Schema: the per-tenant storage measurement (migration 1384 / transactional 0037).
 *
 * LIVES ON THE OPERATIONAL ENDPOINT, like `operation_runs`: the `tenant-storage-usage`
 * operation writes it and `application/storage/tenantStorageUsageRepository.ts` is the only
 * reader and writer, resolving the handle through `siblingDatabaseOf(db, 'operational')`.
 * The primary track carries the same DDL so a single-database environment has the table too.
 *
 * ONE ROW PER TENANT PER MEASUREMENT (append-only; the newest row is "the usage"). The
 * tenant is a plain id, never a key: this endpoint cannot enforce one across Neon projects.
 * `notified_80_at` / `notified_100_at` record when the owners were mailed at that threshold;
 * a new measurement carries them forward inside the same UTC month so each threshold mails
 * at most once a month. Retention is 90 days (`SWEPT_TABLES`).
 */
import { bigint, index, integer, pgTable, timestamp, uuid } from 'drizzle-orm/pg-core';

export const tenantStorageUsage = pgTable('tenant_storage_usage', {
  id:            uuid('id').primaryKey().defaultRandom(),
  tenantId:      integer('tenant_id').notNull(),
  /** Stored tenant-data bytes at `measuredAt` (database rows plus R2 artifacts). */
  bytes:         bigint('bytes', { mode: 'number' }).notNull(),
  measuredAt:    timestamp('measured_at', { withTimezone: true }).notNull().defaultNow(),
  notified80At:  timestamp('notified_80_at', { withTimezone: true }),
  notified100At: timestamp('notified_100_at', { withTimezone: true }),
}, (t) => ({
  tenantMeasuredIdx: index('idx_tenant_storage_usage_tenant_measured').on(t.tenantId, t.measuredAt),
  measuredIdx:       index('idx_tenant_storage_usage_measured').on(t.measuredAt),
}));
