/**
 * The `plan-price-migrate` operation: at or after a grandfathered subscriber's renewal, move its
 * subscription item to the new Stripe price, so nobody keeps paying the old price for the new
 * allowances.
 *
 * ONE Stripe call per tenant: a subscription-item update with `proration_behavior=none`, through
 * `stripePost` with an idempotency key derived from (tenant, subscription, item, target price), so a
 * retry or a second operator run is refused at the processor. The price ids stay in the environment
 * (`STRIPE_PRICE_*`): a plan/cycle with no configured id is skipped and counted, never guessed.
 *
 * A tenant is a candidate once it has been noticed (`plan_change_notified_at`), its renewal has
 * passed (`limits_effective_from <= now`) and it has not been migrated (`plan_price_migrated_at`).
 * A tenant already on the target price is stamped migrated without a Stripe write.
 */
import { and, asc, eq, inArray, isNotNull, isNull, lte } from 'drizzle-orm';
import type { Env } from '../../../env';
import type { Db } from '../../../infrastructure/database/connection';
import { tenants } from '../../../infrastructure/database/schema';
import { stripePriceIds } from '../../../infrastructure/payment';
import { derivedIdempotencyKey, stripePost } from '../../../infrastructure/payment/stripeHttp';
import { reportCaughtError } from '../../observability/caughtErrorReporter';
import { TenantBillingStatus, TenantPlan } from '../../../domain/shared/types';
import { fetchSubscriptionFacts } from './subscriptionFacts';

export interface PlanPriceMigrateResult {
  candidates: number;
  migrated: number;
  alreadyOnPrice: number;
  /** No `STRIPE_PRICE_*` id is configured for the tenant's plan and cycle. */
  missingPrice: number;
  skipped: number;
  failed: number;
}

const PAID_PLANS = [TenantPlan.PRO, TenantPlan.TEAMS] as const;

/** The configured Stripe price id for a plan and cycle, or '' when this deployment has none. */
export function targetPriceId(env: Env, plan: string | null, cycle: string | null): string {
  const ids = stripePriceIds(env);
  const yearly = cycle === 'yearly';
  if (plan === TenantPlan.TEAMS) return (yearly ? ids.priceTeamsYearly : ids.priceTeamsMonthly).trim();
  if (plan === TenantPlan.PRO) return (yearly ? ids.priceProYearly : ids.priceProMonthly).trim();
  return '';
}

/** The form body of the one subscription-item update. No proration: the next invoice simply carries the new price. */
export function priceMigrationParams(priceId: string): URLSearchParams {
  return new URLSearchParams({ price: priceId, proration_behavior: 'none' });
}

/** The idempotency key of one tenant's migration: the same move maps to the same key. */
export function priceMigrationKey(tenantId: number, subscriptionId: string, itemId: string, priceId: string): Promise<string> {
  return derivedIdempotencyKey('plan-price-migrate', `${tenantId}:${subscriptionId}:${itemId}:${priceId}`);
}

export async function runPlanPriceMigrate(
  env: Env,
  db: Db,
  opts: { batchSize?: number; now?: Date } = {},
): Promise<PlanPriceMigrateResult> {
  const now = opts.now ?? new Date();
  const result: PlanPriceMigrateResult = { candidates: 0, migrated: 0, alreadyOnPrice: 0, missingPrice: 0, skipped: 0, failed: 0 };
  const secretKey = env.STRIPE_SECRET_KEY ?? '';
  if (!secretKey) return result;

  const rows = await db
    .select({ id: tenants.id, plan: tenants.plan, billingCycle: tenants.billingCycle, subscriptionId: tenants.externalSubscriptionId })
    .from(tenants)
    .where(and(
      inArray(tenants.plan, [...PAID_PLANS]),
      eq(tenants.billingStatus, TenantBillingStatus.ACTIVE),
      isNotNull(tenants.externalSubscriptionId),
      isNotNull(tenants.planChangeNotifiedAt),
      isNull(tenants.planPriceMigratedAt),
      lte(tenants.limitsEffectiveFrom, now),
    ))
    .orderBy(asc(tenants.id))
    .limit(opts.batchSize ?? 200);

  for (const row of rows) {
    result.candidates++;
    try {
      const priceId = targetPriceId(env, row.plan, row.billingCycle);
      if (!priceId) { result.missingPrice++; continue; }
      const facts = await fetchSubscriptionFacts(secretKey, row.subscriptionId!);
      if (!facts) { result.skipped++; continue; }

      if (facts.priceId === priceId) {
        result.alreadyOnPrice++;
      } else {
        await stripePost(
          secretKey,
          `https://api.stripe.com/v1/subscription_items/${encodeURIComponent(facts.itemId)}`,
          priceMigrationParams(priceId),
          'Plan price migration failed',
          await priceMigrationKey(row.id, row.subscriptionId!, facts.itemId, priceId),
        );
        result.migrated++;
      }
      await db.update(tenants).set({ planPriceMigratedAt: now }).where(eq(tenants.id, row.id));
    } catch (error) {
      result.failed++;
      reportCaughtError(error, { source: 'application/billing/planChange/planPriceMigrate.ts', operation: 'runPlanPriceMigrate', context: { tenantId: row.id } });
    }
  }
  return result;
}
