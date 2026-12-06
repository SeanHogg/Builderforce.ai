/**
 * The `tenant-storage-usage` operation body (zero-cost-platform §3.3): measure every tenant's
 * stored data, append the measurement, and mail the owners who crossed 80% / 100%.
 *
 * MANUAL. Nothing runs on a clock; an operator runs it from the Operations page, and the cap
 * guard (`assertTenantStorageAvailable`) enforces against the newest measurement.
 *
 * BOUNDED AND RESUMABLE. Tenants are walked in id order in pages of {@link PAGE}; a tenant
 * measured within {@link FRESH_MS} is skipped, and one run measures at most
 * {@link MAX_TENANTS_PER_RUN}. A run that stopped at the budget reports `pending`; running it
 * again continues with the tenants that are still stale (the fresh ones are skipped), so a big
 * deployment converges in a few clicks instead of one run that outlives the Worker.
 *
 * Notification is evaluated only for tenants big enough to possibly reach 80% of the SMALLEST
 * allowance any plan grants, so the per-tenant plan/seat reads happen for a handful of tenants,
 * never for the whole table.
 */
import { gt, asc } from 'drizzle-orm';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { tenants } from '../../infrastructure/database/schema';
import { PLAN_LIMITS } from '../../domain/tenant/planLimitTable';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { measureTenantStorage } from './tenantStorageMeasure';
import { tenantStorageStatus } from './tenantStorageCap';
import { notifyStorageThreshold, storageThresholdDue } from './storageCapNotifier';
import { latestUsageForTenants, recordTenantStorageMeasurements, type StorageThreshold } from './tenantStorageUsageRepository';
import { HOUR_MS } from '../../domain/shared/time';
import { BATCH_SIZES } from '../operations/batchSizes';

/** Tenants per round trip. */
export const PAGE = 200;
/** Tenants one run measures before it stops and reports `pending`. */
export const { MAX_TENANTS_PER_RUN } = BATCH_SIZES;
/** A measurement newer than this is not repeated. */
export const FRESH_MS = 12 * HOUR_MS;

const SOURCE = 'application/storage/tenantStorageUsageOperation.ts';

/** The smallest per-seat allowance on any plan: a tenant below 80% of it cannot be over 80% of any cap. */
const SMALLEST_ALLOWANCE_BYTES = Math.min(
  ...Object.values(PLAN_LIMITS).map((limits) => limits.dataStorageBytesPerSeat).filter((bytes) => bytes > 0),
);
export const NOTIFY_FLOOR_BYTES = Math.floor(SMALLEST_ALLOWANCE_BYTES * 0.8);

/** What the operations registry hands a body, narrowed to what this one reads. */
export interface TenantStorageOperationContext {
  env: Env;
  db: Db;
}

export interface TenantStorageOperationResult {
  summary: string | null;
  counts?: Record<string, number>;
}

export async function runTenantStorageUsage(
  ctx: TenantStorageOperationContext,
  now: Date = new Date(),
): Promise<TenantStorageOperationResult> {
  const { env, db } = ctx;
  const counts = { tenants: 0, measured: 0, skippedFresh: 0, pending: 0, atCap: 0, over80: 0, mailed80: 0, mailed100: 0 };
  let cursor = 0;

  // Walks to the end of the tenant list unless the budget runs out on a page that still has stale
  // tenants (`pending`); a page that is entirely fresh costs one cheap read, so the walk is cheap.
  for (;;) {
    const page = await db.select({ id: tenants.id }).from(tenants).where(gt(tenants.id, cursor)).orderBy(asc(tenants.id)).limit(PAGE);
    if (page.length === 0) break;
    const ids = page.map((row) => row.id);
    cursor = ids[ids.length - 1] as number;
    counts.tenants += ids.length;

    const latest = await latestUsageForTenants(env, db, ids);
    const stale = ids.filter((id) => {
      const prior = latest.get(id);
      return !prior || now.getTime() - new Date(prior.measuredAt).getTime() >= FRESH_MS;
    });
    counts.skippedFresh += ids.length - stale.length;

    const budget = MAX_TENANTS_PER_RUN - counts.measured;
    const batch = stale.slice(0, budget);
    counts.pending += stale.length - batch.length;
    if (batch.length > 0) {
      const measured = await measureTenantStorage(env, db, batch);
      await recordTenantStorageMeasurements(env, db, batch.map((tenantId) => ({
        tenantId,
        bytes: (measured.get(tenantId) as { bytes: number }).bytes,
      })), latest, now);
      counts.measured += batch.length;

      for (const tenantId of batch) {
        const bytes = (measured.get(tenantId) as { bytes: number }).bytes;
        if (bytes < NOTIFY_FLOOR_BYTES) continue;
        try {
          const status = await tenantStorageStatus(db, tenantId, env);
          if (!status || status.capBytes < 0 || status.ratio < 0.8) continue;
          counts.over80++;
          if (status.capped) counts.atCap++;
          const due: StorageThreshold | null = storageThresholdDue(status.ratio, latest.get(tenantId), now);
          if (!due) continue;
          const mailed = await notifyStorageThreshold(env, db, { tenantId, threshold: due, usedBytes: status.usedBytes, capBytes: status.capBytes }, now);
          if (mailed > 0) counts[due === 100 ? 'mailed100' : 'mailed80']++;
        } catch (error) {
          reportCaughtError(error, { source: SOURCE, operation: 'runTenantStorageUsage', context: { tenantId } });
        }
      }
    }
    // The budget is spent: leave the rest for the next run rather than overrun the Worker.
    if (counts.pending > 0) break;
    if (page.length < PAGE) break;
  }

  return { summary: null, counts };
}
