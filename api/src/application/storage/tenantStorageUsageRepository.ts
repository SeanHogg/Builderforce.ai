/**
 * The persisted per-tenant storage measurement: the ONLY reader and writer of
 * `tenant_storage_usage` (operational endpoint; see `schema/tenantStorageUsage.ts`).
 *
 * The newest row per tenant is "the usage". It is read through `getOrSetCached` (L1 + L2 KV)
 * because the cap guard asks for it on every capped write, and the cache entry is dropped
 * whenever a new measurement (or a notification stamp) is written, so a fresh measurement is
 * visible to the very next write rather than after a TTL.
 */
import { and, desc, eq, inArray } from 'drizzle-orm';
import type { Env } from '../../env';
import { siblingDatabase, type Db } from '../../infrastructure/database/connection';
import { tenantStorageUsage } from '../../infrastructure/database/schema';
import { getOrSetCached, invalidateCached, invalidateCachedAll } from '../../infrastructure/cache/readThroughCache';
import { utcMonthStart } from '../llm/tokenUsage';

export interface TenantStorageUsage {
  tenantId: number;
  bytes: number;
  measuredAt: string;
  notified80At: string | null;
  notified100At: string | null;
}

/** A tenant's measured size, as the operation hands it in. */
export interface TenantStorageMeasurement {
  tenantId: number;
  bytes: number;
}

/** The notification thresholds, as a percentage of the cap. */
export type StorageThreshold = 80 | 100;

/** Safety net only: every writer below invalidates explicitly. */
const KV_TTL_SECONDS = 60 * 60;
const L1_TTL_MS = 30_000;

export const tenantStorageUsageCacheKey = (tenantId: number): string => `tenant-storage-usage:v1:${tenantId}`;

const operationalDb = (env: Env | undefined, db: Db): Db => siblingDatabase(env, db, 'operational');

const iso = (value: Date | string | null): string | null =>
  value == null ? null : value instanceof Date ? value.toISOString() : new Date(value).toISOString();

type Row = typeof tenantStorageUsage.$inferSelect;

function toUsage(row: Row): TenantStorageUsage {
  return {
    tenantId: row.tenantId,
    bytes: Number(row.bytes),
    measuredAt: iso(row.measuredAt) as string,
    notified80At: iso(row.notified80At),
    notified100At: iso(row.notified100At),
  };
}

/** What the cache stores: a miss ("never measured") is a value too, or it would be re-read every write. */
type Cached = { found: true; usage: TenantStorageUsage } | { found: false };

/** The newest measurement for a tenant, or null when none was ever taken. */
export async function getTenantStorageUsage(env: Env | undefined, db: Db, tenantId: number): Promise<TenantStorageUsage | null> {
  const cached = await getOrSetCached<Cached>(env, tenantStorageUsageCacheKey(tenantId), async () => {
    const [row] = await operationalDb(env, db)
      .select()
      .from(tenantStorageUsage)
      .where(eq(tenantStorageUsage.tenantId, tenantId))
      .orderBy(desc(tenantStorageUsage.measuredAt))
      .limit(1);
    return row ? { found: true, usage: toUsage(row) } : { found: false };
  }, { kvTtlSeconds: KV_TTL_SECONDS, l1TtlMs: L1_TTL_MS });
  return cached.found ? cached.usage : null;
}

/**
 * The newest measurement of every given tenant, in ONE query (no N+1). Reads the table
 * directly (not the cache): the operation wants the truth to decide who is stale and which
 * notifications were already sent.
 */
export async function latestUsageForTenants(env: Env | undefined, db: Db, tenantIds: readonly number[]): Promise<Map<number, TenantStorageUsage>> {
  const latest = new Map<number, TenantStorageUsage>();
  if (tenantIds.length === 0) return latest;
  const rows = await operationalDb(env, db)
    .select()
    .from(tenantStorageUsage)
    .where(inArray(tenantStorageUsage.tenantId, [...tenantIds]))
    .orderBy(tenantStorageUsage.tenantId, desc(tenantStorageUsage.measuredAt));
  for (const row of rows) if (!latest.has(row.tenantId)) latest.set(row.tenantId, toUsage(row));
  return latest;
}

/** True when `stamp` falls in the same UTC calendar month as `now`. */
export function sameUtcMonth(stamp: string | null, now: Date): boolean {
  return stamp != null && new Date(stamp) >= utcMonthStart(now);
}

/**
 * Append one row per measured tenant (a single insert) and drop each tenant's cache entry.
 * The notify stamps carry forward from the previous row while they are still inside the
 * current UTC month, which is what makes each threshold mail once a month and not once a run.
 */
export async function recordTenantStorageMeasurements(
  env: Env | undefined,
  db: Db,
  measurements: readonly TenantStorageMeasurement[],
  previous: ReadonlyMap<number, TenantStorageUsage>,
  now: Date = new Date(),
): Promise<void> {
  if (measurements.length === 0) return;
  await operationalDb(env, db).insert(tenantStorageUsage).values(measurements.map((m) => {
    const prior = previous.get(m.tenantId);
    return {
      tenantId: m.tenantId,
      bytes: Math.max(0, Math.round(m.bytes)),
      measuredAt: now,
      notified80At: prior && sameUtcMonth(prior.notified80At, now) ? new Date(prior.notified80At as string) : null,
      notified100At: prior && sameUtcMonth(prior.notified100At, now) ? new Date(prior.notified100At as string) : null,
    };
  }));
  await invalidateCachedAll(env, measurements.map((m) => tenantStorageUsageCacheKey(m.tenantId)));
}

/** Stamp the newest row of a tenant as notified at `threshold`. */
export async function markStorageThresholdNotified(
  env: Env | undefined,
  db: Db,
  tenantId: number,
  threshold: StorageThreshold,
  now: Date = new Date(),
): Promise<void> {
  const handle = operationalDb(env, db);
  const [newest] = await handle
    .select({ id: tenantStorageUsage.id })
    .from(tenantStorageUsage)
    .where(eq(tenantStorageUsage.tenantId, tenantId))
    .orderBy(desc(tenantStorageUsage.measuredAt))
    .limit(1);
  if (!newest) return;
  await handle
    .update(tenantStorageUsage)
    .set(threshold === 80 ? { notified80At: now } : { notified100At: now })
    .where(and(eq(tenantStorageUsage.id, newest.id), eq(tenantStorageUsage.tenantId, tenantId)));
  await invalidateCached(env, tenantStorageUsageCacheKey(tenantId));
}
