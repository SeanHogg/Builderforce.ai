/**
 * THE PRICING CONTRACT — `GET /api/pricing`: prices from the published pricing document and
 * limits from the CURRENT plan table, as structured rows. The pricing page, its JSON-LD offers,
 * the legal render tokens and every "what does my plan include" line read this one shape, so a
 * plan change never needs a copy edit. Labels are catalog keys (`pricing.limit.<key>`) on the
 * client; nothing here is prose.
 *
 * Limits are the NEW table (`resolveTenantLimits` with no grandfathering stamp): what a tenant
 * who signs up today gets. A grandfathered subscriber's own table is resolved per tenant.
 */
import type { PlanTier } from '@builderforce/spend-contract';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { getOrSetCached } from '../../infrastructure/cache/readThroughCache';
import type { PlanLimits } from '../../domain/tenant/planLimitTable';
import { resolveTenantLimits } from '../../domain/tenant/tenantLimits';
import { getPublishedPricing, PRICING_CONTRACT_CACHE_KEY, type PublishedPricingContract } from '../tenant/pricingConfiguration';
import { loadCreditExamples, type CreditExamples } from './creditExamples';

export type PricingLimitUnit = 'count' | 'bytes' | 'tokens' | 'days' | 'minutes' | 'credits' | 'requests' | 'flag';

export interface PricingContractLimit {
  /** A `PlanLimits` field name. */
  key: keyof PlanLimits;
  /** A number (`-1` = unlimited) or a boolean for a feature flag. */
  value: number | boolean;
  unit: PricingLimitUnit;
}

export interface PricingContractPlan {
  tier: PlanTier;
  prices: { monthlyCents: number; yearlyCents: number; perSeat: boolean; minimumSeats: number };
  limits: PricingContractLimit[];
}

export interface PricingContract {
  plans: PricingContractPlan[];
  creditExamples: CreditExamples;
  /** When the published prices took effect (ISO). */
  effectiveFrom: string;
}

/** The unit of each numeric limit; a key not listed is a plain count. Booleans are always `flag`. */
const UNIT_BY_KEY: Readonly<Partial<Record<keyof PlanLimits, PricingLimitUnit>>> = {
  maxCreationArtifactBytes: 'bytes',
  ingestionMonthlyBytes: 'bytes',
  dataStorageBytesPerSeat: 'bytes',
  tokenDailyLimit: 'tokens',
  maxTokensPerRequest: 'tokens',
  historyRetentionDays: 'days',
  containerMinutesMonthlyPerSeat: 'minutes',
  aiCreditsMonthlyPerSeat: 'credits',
  autoRequestsPer5Hours: 'requests',
};

const TIERS: readonly PlanTier[] = ['free', 'pro', 'teams'];

/** The limit rows of one plan's table, in the table's field order. */
export function limitRows(limits: PlanLimits): PricingContractLimit[] {
  return (Object.keys(limits) as Array<keyof PlanLimits>).map((key) => {
    const value = limits[key];
    return { key, value, unit: typeof value === 'boolean' ? 'flag' : (UNIT_BY_KEY[key] ?? 'count') };
  });
}

/** Pure: the contract for a published document and the examples. Money is in cents. */
export function buildPricingContract(published: Pick<PublishedPricingContract, 'plans' | 'publishedAt'>, creditExamples: CreditExamples): PricingContract {
  return {
    plans: TIERS.map((tier) => {
      const priced = published.plans.find((plan) => plan.id === tier);
      const perSeat = tier === 'teams';
      return {
        tier,
        prices: {
          monthlyCents: Math.round((priced?.monthly ?? 0) * 100),
          yearlyCents: Math.round((priced?.yearly ?? 0) * 100),
          perSeat,
          minimumSeats: priced?.minimumSeats ?? 1,
        },
        limits: limitRows(resolveTenantLimits({ effectivePlan: tier })),
      };
    }),
    creditExamples,
    effectiveFrom: published.publishedAt,
  };
}

/** The contract, through the shared cache; dropped when the pricing document is published. */
export async function getPricingContract(db: Db, env: Env | undefined): Promise<PricingContract> {
  return getOrSetCached(env, PRICING_CONTRACT_CACHE_KEY, async () => {
    const [published, examples] = await Promise.all([
      getPublishedPricing(db, env),
      env ? loadCreditExamples(env) : Promise.resolve({ imageCredits: 0, videoSecondCredits: 0, typicalChatTurnCredits: 0 }),
    ]);
    return buildPricingContract(published, examples);
  }, { kvTtlSeconds: 3600, l1TtlMs: 300_000 });
}
