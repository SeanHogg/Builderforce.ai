/**
 * The superadmin's per-tenant plan overrides: the daily token-cap override and
 * the premium-routing override. Each reads the previous value (for the forensic
 * audit trail), writes the new one and drops the tenant's cached plan snapshot,
 * so the change is live on the next request.
 */
import { eq } from 'drizzle-orm';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { tenants } from '../../infrastructure/database/schema';
import { invalidateTenantPlan } from '../tenant/tenantPlanCache';

export interface TenantOverrideChange<T> {
  id: number;
  /** The value before the write (null when the tenant row read nothing). */
  previous: T | null;
  /** The value now stored. */
  current: T;
}

/** `null` clears the override, `-1` is unlimited, `>= 0` is the daily cap. `null` result: no such tenant. */
export async function setTenantTokenLimitOverride(
  db: Db,
  env: Env | undefined,
  tenantId: number,
  next: number | null,
): Promise<TenantOverrideChange<number | null> | null> {
  const [before] = await db.select({ prev: tenants.tenantUsageOverride }).from(tenants).where(eq(tenants.id, tenantId));
  const [updated] = await db
    .update(tenants)
    .set({ tenantUsageOverride: next, updatedAt: new Date() })
    .where(eq(tenants.id, tenantId))
    .returning({ id: tenants.id, tenantUsageOverride: tenants.tenantUsageOverride });
  if (!updated) return null;
  await invalidateTenantPlan(env, tenantId);
  return { id: updated.id, previous: before?.prev ?? null, current: updated.tenantUsageOverride };
}

/** `true` routes the tenant to premium models; `false` reverts to plan-driven routing. `null` result: no such tenant. */
export async function setTenantPremiumOverride(
  db: Db,
  env: Env | undefined,
  tenantId: number,
  premium: boolean,
): Promise<TenantOverrideChange<boolean> | null> {
  const [before] = await db.select({ prev: tenants.premiumOverride }).from(tenants).where(eq(tenants.id, tenantId));
  const [updated] = await db
    .update(tenants)
    .set({ premiumOverride: premium, updatedAt: new Date() })
    .where(eq(tenants.id, tenantId))
    .returning({ id: tenants.id, premiumOverride: tenants.premiumOverride });
  if (!updated) return null;
  await invalidateTenantPlan(env, tenantId);
  return { id: updated.id, previous: before?.prev ?? null, current: updated.premiumOverride };
}
