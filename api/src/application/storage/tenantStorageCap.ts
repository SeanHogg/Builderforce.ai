/**
 * The tenant storage cap: ONE application-layer guard for every append-only writer.
 *
 * `assertTenantStorageAvailable(db, tenantId)` reads the tenant's newest measurement (cached,
 * `tenantStorageUsageRepository`) against `dataStorageBytesPerSeat x seats` and throws a typed
 * `PlanLimitError` (HTTP 402, `storage_cap_reached`) at or over the cap. It is used two ways
 * (zero-cost-platform §7.1): the Hono middleware `presentation/middleware/storageCapGuard.ts`
 * on the direct ingest routes, and an in-writer call (`brainMessageStore`, the creation event
 * writer, the ingest engines) for the writes that do not come from a route.
 *
 * WHO NEVER CALLS IT. Reads, deletes, billing, auth and membership: a capped tenant must be
 * able to clean up, pay and sign in. A delete that has to write a bookkeeping row (the
 * `session.deleted` event) goes through a writer that takes an explicit {@link StorageExemption}.
 *
 * FAILS OPEN. A tenant that was never measured, or a lookup that errors, is allowed through:
 * the cap is a plan control, and a metering hiccup must not drop a customer's data (same rule
 * as every monthly ledger cap).
 */
import { eq } from 'drizzle-orm';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { tenants } from '../../infrastructure/database/schema';
import { getOrSetCached } from '../../infrastructure/cache/readThroughCache';
import { resolveDataStorageBytes } from '../../domain/tenant/PlanLimits';
import { resolveTenantLimits, type TenantLimitsInput } from '../../domain/tenant/tenantLimits';
import { storageCapReachedError } from '../../domain/tenant/planLimitError';
import type { TenantPlan } from '../../domain/shared/types';
import { effectivePlanOf, loadTenantPlanRow } from '../tenant/tenantPlanSnapshot';
import { tenantHasLimitsExemptMember } from '../llm/tenantTokenAvailability';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { currentRequestScope } from '../shared/requestScope';
import { getTenantStorageUsage } from './tenantStorageUsageRepository';

/**
 * Why a write may skip the cap. An explicit value, never a boolean: the call site names the
 * reason, and a grep for the union lists every exempt writer.
 *   • consolidation / advisory / demo_seed: platform-initiated system writes.
 *   • external_actor: a tiny event written on behalf of a non-member (a prospect on a shared
 *     board); the workspace's own writes are what the cap governs.
 *   • cleanup: bookkeeping a delete or archive must write (the `session.deleted` event).
 */
export type StorageExemption = 'consolidation' | 'advisory' | 'demo_seed' | 'external_actor' | 'cleanup';

export interface StorageGuardOptions {
  /** Serves the plan, seat and usage reads through the read-through cache. */
  env?: Env;
  /** Skip the cap for a named system write. */
  exempt?: StorageExemption;
}

export interface TenantStorageStatus {
  usedBytes: number;
  /** -1 = unlimited. */
  capBytes: number;
  plan: TenantPlan;
  /** True when the tenant has a cap and its measured usage is at or over it. */
  capped: boolean;
  /** usedBytes / capBytes, 0 when unlimited. */
  ratio: number;
}

const SEAT_KV_TTL_SECONDS = 300;

/** Seats a per-seat allowance multiplies (stored data, AI credits): the plan's own seat cap, else the purchased `seat_count`. */
export async function seatsFor(env: Env | undefined, db: Db, tenantId: number, tenant: TenantLimitsInput): Promise<number> {
  const planSeats = resolveTenantLimits(tenant).maxSeats;
  if (planSeats !== -1) return Math.max(1, planSeats);
  return getOrSetCached(env, `tenant-seat-count:${tenantId}`, async () => {
    const [row] = await db.select({ seatCount: tenants.seatCount }).from(tenants).where(eq(tenants.id, tenantId)).limit(1);
    return Math.max(1, Number(row?.seatCount ?? 1));
  }, { kvTtlSeconds: SEAT_KV_TTL_SECONDS });
}

/**
 * A tenant's storage allowance in bytes (-1 = unlimited): the plan's per-seat bytes x seats.
 * ONE resolution for the guard AND the consumption meter, so the cap shown is the cap enforced.
 * `limitsExempt` (the plan usage-limit exemption) is passed by a caller that already resolved
 * it (the meter), else the tenant's exempt membership is looked up.
 */
export async function tenantStorageCapBytes(
  db: Db,
  tenantId: number,
  env: Env | undefined,
  input: { effectivePlan: TenantPlan; limitsEffectiveFrom?: string | null; tenantUsageOverride: number | null; limitsExempt?: boolean },
): Promise<number> {
  const [seats, limitsExempt] = await Promise.all([
    seatsFor(env, db, tenantId, input),
    input.limitsExempt ?? tenantHasLimitsExemptMember(db, tenantId, env),
  ]);
  return resolveDataStorageBytes({ effectivePlan: input.effectivePlan, limitsEffectiveFrom: input.limitsEffectiveFrom, tenantUsageOverride: input.tenantUsageOverride, isSuperadmin: limitsExempt, seats });
}

/**
 * The cap a tenant is held to and what it has used. `null` when the tenant was never measured
 * (nothing to compare), which callers read as "allowed".
 */
export async function tenantStorageStatus(db: Db, tenantId: number, env?: Env): Promise<TenantStorageStatus | null> {
  const usage = await getTenantStorageUsage(env, db, tenantId);
  if (!usage) return null;
  const row = await loadTenantPlanRow(env, tenantId, db);
  const plan = effectivePlanOf(row);
  const capBytes = await tenantStorageCapBytes(db, tenantId, env, { effectivePlan: plan, limitsEffectiveFrom: row?.limitsEffectiveFrom ?? null, tenantUsageOverride: row?.tenantUsageOverride ?? null });
  const unlimited = capBytes < 0;
  return {
    usedBytes: usage.bytes,
    capBytes,
    plan,
    capped: !unlimited && usage.bytes >= capBytes,
    ratio: unlimited || capBytes === 0 ? 0 : usage.bytes / capBytes,
  };
}

/**
 * Refuse an append-only write when the tenant is at or over its storage allowance.
 * Resolves quietly when the write is allowed (or exempt); throws a `PlanLimitError` (402).
 */
export async function assertTenantStorageAvailable(db: Db, tenantId: number, options: StorageGuardOptions = {}): Promise<void> {
  if (options.exempt) return;
  let status: TenantStorageStatus | null;
  try {
    // A writer deep in a use case holds no env: the invocation's scope does, and it is what serves
    // the plan, seat and usage reads from the cache instead of three queries per write.
    status = await tenantStorageStatus(db, tenantId, options.env ?? (currentRequestScope()?.env as Env | undefined));
  } catch (error) {
    reportCaughtError(error, { source: 'application/storage/tenantStorageCap.ts', operation: 'assertTenantStorageAvailable', context: { tenantId } });
    return;
  }
  if (status?.capped) {
    throw storageCapReachedError({ usedBytes: status.usedBytes, capBytes: status.capBytes, plan: status.plan });
  }
}

/**
 * What the `data_storage` consumption meter shows: the newest measurement (0 before the first
 * one) against the allowance the guard enforces. A snapshot meter has no trend. Null when the
 * measurement cannot be read: one broken meter must not take the whole consumption snapshot down.
 */
export async function dataStorageMeterInput(
  db: Db,
  tenantId: number,
  env: Env | undefined,
  input: { effectivePlan: TenantPlan; limitsEffectiveFrom?: string | null; tenantUsageOverride: number | null; limitsExempt: boolean },
): Promise<{ used: number; limit: number } | null> {
  try {
    const [usage, limit] = await Promise.all([
      getTenantStorageUsage(env, db, tenantId),
      tenantStorageCapBytes(db, tenantId, env, input),
    ]);
    return { used: usage?.bytes ?? 0, limit };
  } catch (error) {
    reportCaughtError(error, { source: 'application/storage/tenantStorageCap.ts', operation: 'dataStorageMeterInput', context: { tenantId } });
    return null;
  }
}
