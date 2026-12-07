/**
 * The `plan-price-migrate` operation: at or after a grandfathered subscriber's renewal, move its
 * subscription item to the new Stripe price, so nobody keeps paying the old price for the new
 * allowances.
 *
 * Data-driven: each billed product is one entry in `PRICE_MIGRATIONS` that says which subscriptions
 * are due, what they should cost now, and how to stamp them done. The run itself is one loop:
 *   - Pro / Teams carry a catalogue price id from the environment (`STRIPE_PRICE_*`); a plan/cycle
 *     with no configured id is skipped and counted, never guessed.
 *   - Managed AgentHost is billed by an inline amount (`price_data`) taken from the published
 *     pricing document at checkout, so its target is that document's current monthly amount on the
 *     item's existing product.
 *
 * ONE Stripe call per subscription: a subscription-item update with `proration_behavior=none`
 * (the current period stays paid at the old price; the next invoice carries the new one, i.e. the
 * change lands at renewal), through `stripePost` with an idempotency key derived from (tenant,
 * subscription, item, target), so a retry or a second operator run is refused at the processor.
 * A subscription already on the target is stamped migrated without a Stripe write.
 *
 * Nobody is moved before `plan-change-notice` has told their workspace (`plan_change_notified_at`).
 */
import { and, asc, eq, inArray, isNotNull, isNull, lte, sql } from 'drizzle-orm';
import type { Env } from '../../../env';
import type { Db } from '../../../infrastructure/database/connection';
import { settings, tenants } from '../../../infrastructure/database/schema';
import { acrossTenants, scopedToTenant } from '../../../infrastructure/database/tenantScope';
import { stripePriceIds } from '../../../infrastructure/payment';
import { derivedIdempotencyKey, stripePost } from '../../../infrastructure/payment/stripeHttp';
import { reportCaughtError } from '../../observability/caughtErrorReporter';
import { getPublishedPricing } from '../../tenant/pricingConfiguration';
import { MANAGED_AGENT_HOST_FEATURE } from '../../tenant/managedAgentHostSubscription';
import { TenantBillingStatus, TenantPlan } from '../../../domain/shared/types';
import { fetchSubscriptionFacts, type SubscriptionFacts } from './subscriptionFacts';

export interface PlanPriceMigrateResult {
  candidates: number;
  migrated: number;
  alreadyOnPrice: number;
  /** No target price is configured for the subscription (no `STRIPE_PRICE_*` id, no published amount). */
  missingPrice: number;
  skipped: number;
  failed: number;
}

/** What a subscription item should be billed at now. */
export type PriceTarget =
  /** A catalogue price id. */
  | { kind: 'price'; priceId: string }
  /** An inline recurring amount on the item's existing product (`price_data`). */
  | { kind: 'amount'; unitAmountCents: number; currency: string; interval: 'month' | 'year' };

/** One subscription a product's entry says is due for migration. */
export interface PriceMigrationCandidate {
  tenantId: number;
  subscriptionId: string;
  /** Product-specific facts the entry needs to resolve the target (plan, cycle, …). */
  plan?: string | null;
  billingCycle?: string | null;
}

/** One billed product the operation migrates. Adding a product is adding an entry, not a branch. */
export interface PriceMigration {
  product: string;
  candidates(db: Db, now: Date, limit: number): Promise<PriceMigrationCandidate[]>;
  /** The target for one candidate, or null when this deployment has none configured. */
  target(env: Env, db: Db, candidate: PriceMigrationCandidate): Promise<PriceTarget | null>;
  /** Mark the candidate migrated, so it is never selected again. */
  stamp(db: Db, candidate: PriceMigrationCandidate, target: PriceTarget, now: Date): Promise<void>;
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

/** Pure: whether the item is already billed at the target. */
export function isOnTarget(target: PriceTarget, facts: SubscriptionFacts): boolean {
  if (target.kind === 'price') return facts.priceId === target.priceId;
  return facts.unitAmountCents === target.unitAmountCents
    && (facts.currency ?? '').toLowerCase() === target.currency.toLowerCase()
    && (facts.interval ?? target.interval) === target.interval;
}

/**
 * The form body of the one subscription-item update. No proration: the next invoice simply carries
 * the new price. An inline amount keeps the item's product, so the line on the invoice is unchanged.
 * Null when an inline amount cannot be built because Stripe returned no product for the item.
 */
export function priceMigrationParams(target: PriceTarget, facts?: Pick<SubscriptionFacts, 'productId'>): URLSearchParams | null {
  if (target.kind === 'price') return new URLSearchParams({ price: target.priceId, proration_behavior: 'none' });
  if (!facts?.productId) return null;
  return new URLSearchParams({
    'price_data[currency]': target.currency.toLowerCase(),
    'price_data[product]': facts.productId,
    'price_data[unit_amount]': String(target.unitAmountCents),
    'price_data[recurring][interval]': target.interval,
    proration_behavior: 'none',
  });
}

/** Pure: the stable token naming a target, for the idempotency key. */
export function targetToken(target: PriceTarget): string {
  return target.kind === 'price' ? target.priceId : `amount:${target.currency.toLowerCase()}:${target.unitAmountCents}:${target.interval}`;
}

/** The idempotency key of one subscription's migration: the same move maps to the same key. */
export function priceMigrationKey(tenantId: number, subscriptionId: string, itemId: string, target: string): Promise<string> {
  return derivedIdempotencyKey('plan-price-migrate', `${tenantId}:${subscriptionId}:${itemId}:${target}`);
}

/** Pro and Teams: the tenant's own subscription, due once its renewal (`limits_effective_from`) has passed. */
const PLAN_MIGRATION: PriceMigration = {
  product: 'plan',
  async candidates(db, now, limit) {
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
      .limit(limit);
    return rows.map((row) => ({ tenantId: row.id, subscriptionId: row.subscriptionId!, plan: row.plan, billingCycle: row.billingCycle }));
  },
  async target(env, _db, candidate) {
    const priceId = targetPriceId(env, candidate.plan ?? null, candidate.billingCycle ?? null);
    return priceId ? { kind: 'price', priceId } : null;
  },
  async stamp(db, candidate, _target, now) {
    await db.update(tenants).set({ planPriceMigratedAt: now }).where(eq(tenants.id, candidate.tenantId));
  },
};

const managedHostValue = (path: string) => sql`${settings.value} ->> ${path}`;

/**
 * Managed AgentHost: the add-on's own subscription (recorded on the `managed_agent_host` setting),
 * moved to the published per-host monthly amount once the workspace has been noticed. Proration is
 * off, so the paid period finishes at the old amount and the add-on's next renewal bills the new one.
 * The stamp lives on the same setting (`priceMigratedAt`). A later webhook rewrites the setting with
 * the item's billed unit amount (`billedMonthlyCentsField`), so `monthlyCents` stays migrated; it drops
 * the stamp, and the next run reads the item, finds it already on the target and re-stamps it without a write.
 */
const MANAGED_AGENT_HOST_MIGRATION: PriceMigration = {
  product: MANAGED_AGENT_HOST_FEATURE,
  async candidates(db, _now, limit) {
    const rows = await db
      .select({ tenantId: settings.tenantId, subscriptionId: sql<string>`${managedHostValue('externalSubscriptionId')}` })
      .from(settings)
      .innerJoin(tenants, eq(tenants.id, settings.tenantId))
      .where(acrossTenants(
        settings,
        'scheduled_sweep',
        eq(settings.scope, 'tenant'),
        eq(settings.scopeRef, ''),
        eq(settings.feature, MANAGED_AGENT_HOST_FEATURE),
        sql`${managedHostValue('status')} = 'active'`,
        sql`${managedHostValue('externalSubscriptionId')} is not null`,
        sql`${managedHostValue('priceMigratedAt')} is null`,
        isNotNull(tenants.planChangeNotifiedAt),
      ))
      .orderBy(asc(settings.tenantId))
      .limit(limit);
    return rows.map((row) => ({ tenantId: row.tenantId, subscriptionId: row.subscriptionId }));
  },
  async target(env, db) {
    const published = await getPublishedPricing(db, env);
    const monthly = published.pricing.managedAgentHost.perAgentHostMonthly;
    if (!Number.isFinite(monthly) || monthly <= 0) return null;
    return { kind: 'amount', unitAmountCents: Math.round(monthly * 100), currency: published.currency, interval: 'month' };
  },
  async stamp(db, candidate, target, now) {
    const patch: Record<string, unknown> = { priceMigratedAt: now.toISOString() };
    if (target.kind === 'amount') patch.monthlyCents = target.unitAmountCents;
    await db.update(settings)
      .set({ value: sql`${settings.value} || ${JSON.stringify(patch)}::jsonb`, updatedAt: now })
      .where(scopedToTenant(settings, candidate.tenantId, eq(settings.scope, 'tenant'), eq(settings.scopeRef, ''), eq(settings.feature, MANAGED_AGENT_HOST_FEATURE)));
  },
};

/** Every billed product the operation migrates, in run order. */
export const PRICE_MIGRATIONS: readonly PriceMigration[] = [PLAN_MIGRATION, MANAGED_AGENT_HOST_MIGRATION];

export async function runPlanPriceMigrate(
  env: Env,
  db: Db,
  opts: { batchSize?: number; now?: Date; migrations?: readonly PriceMigration[] } = {},
): Promise<PlanPriceMigrateResult> {
  const now = opts.now ?? new Date();
  const result: PlanPriceMigrateResult = { candidates: 0, migrated: 0, alreadyOnPrice: 0, missingPrice: 0, skipped: 0, failed: 0 };
  const secretKey = env.STRIPE_SECRET_KEY ?? '';
  if (!secretKey) return result;

  for (const migration of opts.migrations ?? PRICE_MIGRATIONS) {
    const candidates = await migration.candidates(db, now, opts.batchSize ?? 200);
    for (const candidate of candidates) {
      result.candidates++;
      try {
        const target = await migration.target(env, db, candidate);
        if (!target) { result.missingPrice++; continue; }
        const facts = await fetchSubscriptionFacts(secretKey, candidate.subscriptionId);
        if (!facts) { result.skipped++; continue; }

        if (isOnTarget(target, facts)) {
          result.alreadyOnPrice++;
        } else {
          const params = priceMigrationParams(target, facts);
          if (!params) { result.skipped++; continue; }
          await stripePost(
            secretKey,
            `https://api.stripe.com/v1/subscription_items/${encodeURIComponent(facts.itemId)}`,
            params,
            'Plan price migration failed',
            await priceMigrationKey(candidate.tenantId, candidate.subscriptionId, facts.itemId, targetToken(target)),
          );
          result.migrated++;
        }
        await migration.stamp(db, candidate, target, now);
      } catch (error) {
        result.failed++;
        reportCaughtError(error, {
          source: 'application/billing/planChange/planPriceMigrate.ts',
          operation: 'runPlanPriceMigrate',
          context: { tenantId: candidate.tenantId, product: migration.product },
        });
      }
    }
  }
  return result;
}
