/**
 * The plan tiers, declared ONCE. The api's `TenantPlan` enum, the gateway's
 * `EffectivePlan`, the pricing documents and every frontend plan label all name the
 * same three values; before this each wrote the string-literal union out
 * inline. A new tier is a new entry here and nowhere else.
 */
export const PLAN_TIERS = ['free', 'pro', 'teams'] as const;
export type PlanTier = (typeof PLAN_TIERS)[number];

/** True when `raw` names one of the {@link PLAN_TIERS}. */
export function isPlanTier(raw: unknown): raw is PlanTier {
  return typeof raw === 'string' && (PLAN_TIERS as readonly string[]).includes(raw);
}

/**
 * True for any plan that is not the free tier. THE "is this a paid plan" predicate:
 * pass the EFFECTIVE plan (a trial or lapsed tenant resolves through `effectivePlanOf`
 * first), never the stored one. The api's `TenantPlan` enum values are assignable.
 */
export function isPaidPlan(plan: PlanTier | null | undefined): boolean {
  return plan != null && plan !== 'free';
}
