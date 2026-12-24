/**
 * THE TENANT CREDIT POLICY LOADER — reads what {@link creditPolicy} needs for one tenant
 * (its unmetered status and wallet balance) and returns the decided policy.
 *
 * One loader for every surface that spends operator money on a tenant's behalf: media
 * (`mediaCreditPolicy`), cloud runs (`resolveCloudRouting`) and tenant-scoped proxies
 * (`tenantProxyForPlan`). A failed balance read decides the free tier: never spend platform
 * money on a guess.
 */
import { isPaidPlan, type PlanTier } from '@builderforce/spend-contract';
import { buildDatabase, type Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { isUnmeteredAccess } from '../../domain/tenant/limitResolver';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { aiCreditsWallet } from './creditLedger';
import { creditPolicy, creditRoutingFlags, type CreditPolicy, type CreditRoutingFlags } from './creditPolicy';

/** The facts of a caller's access the policy reads. */
export interface TenantCreditAccess {
  tenantId: number;
  effectivePlan: PlanTier;
  /** The caller's plan usage-limit exemption (`TenantAccess.limitsExempt`). */
  limitsExempt: boolean;
  tenantUsageOverride: number | null;
}

export interface TenantCreditPolicyOptions {
  /**
   * The caller only needs the ROUTE (`paidModelsAllowed` / `creditRoutingFlags`), not the
   * balance itself. A plan credits cannot unlock then skips the wallet read: its route is
   * Auto whatever the balance (the reported `balance` is 0).
   */
  routeOnly?: boolean;
}

/**
 * `db` may be a thunk so a caller that usually needs no wallet read (a route-only Free
 * tenant) never opens a handle for nothing; a handle that cannot be built is a failed read.
 */
export async function tenantCreditPolicy(
  db: Db | (() => Db),
  env: Env,
  access: TenantCreditAccess,
  opts?: TenantCreditPolicyOptions,
): Promise<CreditPolicy> {
  const unmetered = isUnmeteredAccess(access);
  const needsBalance = !unmetered && (!opts?.routeOnly || isPaidPlan(access.effectivePlan));
  let balance = 0;
  if (needsBalance) {
    try {
      balance = await aiCreditsWallet.balance(typeof db === 'function' ? db() : db, env, access.tenantId);
    } catch (error) {
      reportCaughtError(error, { source: 'application/credits/tenantCreditPolicy.ts', operation: 'tenantCreditPolicy', context: { tenantId: access.tenantId } });
    }
  }
  return creditPolicy({ plan: access.effectivePlan, balance, unmetered });
}

/** The plan facts a tenant call already holds (a `TenantPlanSnapshot` carries all of them). */
export interface TenantCreditPlan {
  tenantId: number;
  effectivePlan: PlanTier;
  tenantUsageOverride?: number | null;
}

/** A tenant's plan routing as a plan-bound proxy needs it: the credit facts plus the premium override. */
export type TenantRoutingPlan = TenantCreditPlan & { premiumOverride: boolean };

/**
 * The routing flags for a tenant call with no person on it (a tenant-scoped proxy, a
 * judge, an intent refiner): no usage-limit exemption applies, only the ROUTE is needed,
 * and the core handle is opened only when a paid plan's wallet must be read.
 */
export async function tenantCreditRouting(env: Env, tenant: TenantCreditPlan): Promise<CreditRoutingFlags> {
  return creditRoutingFlags(await tenantCreditPolicy(() => buildDatabase(env), env, {
    tenantId: tenant.tenantId,
    effectivePlan: tenant.effectivePlan,
    limitsExempt: false,
    tenantUsageOverride: tenant.tenantUsageOverride ?? null,
  }, { routeOnly: true }));
}
