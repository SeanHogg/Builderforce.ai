/**
 * The plan-limit refusals of the credit and allowance gates, as DATA.
 *
 * Each builder answers one `PlanLimitCode` with the facts the client's wall interpolates
 * (used, limit, unit, reset) and the doors it should offer. No prose lives here: the wall's
 * copy is the client's own catalog keyed by `code`. A presentation responder
 * (`presentation/middleware/planLimitRefusal.ts`) turns the result into the 402.
 */
import type { PlanLimitAction, PlanLimitRefusalInput, PlanTier } from '@builderforce/spend-contract';

/** Upgrade is offered everywhere a higher plan helps; Teams has nowhere higher to go. */
const upgradeFor = (plan: PlanTier): PlanLimitAction[] => (plan === 'teams' ? [] : ['upgrade']);

/** A paid model, blocked at zero credits. Auto still works. */
export function aiCreditsExhausted(plan: PlanTier, facts: { used?: number; limit?: number } = {}): PlanLimitRefusalInput {
  return {
    code: 'ai_credits_exhausted',
    plan,
    unit: 'credits',
    ...(facts.used !== undefined ? { used: facts.used } : {}),
    ...(facts.limit !== undefined ? { limit: facts.limit } : {}),
    actions: ['buy_credits', ...upgradeFor(plan)],
  };
}

/** A Free-plan BYO call whose one-credit service fee cannot be paid. */
export function byoFeeUnfunded(plan: PlanTier): PlanLimitRefusalInput {
  return { code: 'byo_fee_unfunded', plan, unit: 'credits', actions: ['buy_credits', ...upgradeFor(plan)] };
}

/** A shell run blocked: the allowance is used and credits are at zero. */
export function containerMinutesExhausted(plan: PlanTier, facts: { used: number; limit: number }): PlanLimitRefusalInput {
  return {
    code: 'container_minutes_exhausted',
    plan,
    used: facts.used,
    limit: facts.limit,
    unit: 'minutes',
    actions: ['buy_credits', ...upgradeFor(plan)],
  };
}

/** Auto's rolling window is used up. */
export function autoWindowExhausted(plan: PlanTier, facts: { used?: number; limit?: number; resetsAt: string }): PlanLimitRefusalInput {
  return {
    code: 'auto_window_exhausted',
    plan,
    unit: 'requests',
    ...(facts.used !== undefined ? { used: facts.used } : {}),
    ...(facts.limit !== undefined ? { limit: facts.limit } : {}),
    resetsAt: facts.resetsAt,
    actions: [...upgradeFor(plan), 'buy_credits'],
  };
}

/** An API-key call whose `api_usd` balance cannot cover the call's hold. The door is a top-up, not an upgrade. */
export function apiBalanceExhausted(plan: PlanTier, facts: { balanceCents: number; requiredCents: number }): PlanLimitRefusalInput {
  return {
    code: 'api_balance_exhausted',
    plan,
    unit: 'usd_cents',
    used: facts.requiredCents,
    limit: facts.balanceCents,
    actions: ['top_up_api'],
  };
}

/** An API key's owner-set monthly budget is reached; it frees when the month turns or the owner raises it. */
export function apiKeyBudgetExceeded(plan: PlanTier, facts: { spentCents: number; budgetCents: number; resetsAt: string }): PlanLimitRefusalInput {
  return {
    code: 'api_key_budget_exceeded',
    plan,
    unit: 'usd_cents',
    used: facts.spentCents,
    limit: facts.budgetCents,
    resetsAt: facts.resetsAt,
    actions: [],
  };
}

/** A feature or resource count the plan does not include (replaces the ad-hoc "Upgrade to Pro" strings). */
export function planFeatureUnavailable(plan: PlanTier, facts: { used?: number; limit?: number } = {}): PlanLimitRefusalInput {
  return {
    code: 'plan_feature_unavailable',
    plan,
    ...(facts.used !== undefined ? { used: facts.used } : {}),
    ...(facts.limit !== undefined ? { limit: facts.limit } : {}),
    actions: upgradeFor(plan),
  };
}

/** The daily token burst guard (or an AgentHost's own daily cap) is spent. */
export function dailyTokenLimitReached(plan: PlanTier, facts: { used: number; limit: number; resetsAt: string }): PlanLimitRefusalInput {
  return { code: 'daily_token_limit_reached', plan, unit: 'tokens', used: facts.used, limit: facts.limit, resetsAt: facts.resetsAt, actions: upgradeFor(plan) };
}

/** A seat's owner-set monthly spend cap is reached. */
export function seatSpendCapReached(plan: PlanTier, facts: { usedUsdCents: number; limitUsdCents: number; resetsAt: string }): PlanLimitRefusalInput {
  return { code: 'seat_spend_cap_reached', plan, unit: 'usd_cents', used: facts.usedUsdCents, limit: facts.limitUsdCents, resetsAt: facts.resetsAt, actions: [] };
}
