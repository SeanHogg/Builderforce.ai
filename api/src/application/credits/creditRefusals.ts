/**
 * The plan-limit refusals of the credit and allowance gates, as DATA.
 *
 * Each builder answers one `PlanLimitCode` with the facts the client's wall interpolates
 * (used, limit, unit, reset) and the doors it should offer. No prose lives here: the wall's
 * copy is the client's own catalog keyed by `code`. A presentation responder
 * (`presentation/middleware/planLimitRefusal.ts`) turns the result into the 402.
 */
import { API_TOP_UP_PATH, type PlanLimitAction, type PlanLimitRefusalInput, type PlanTier } from '@builderforce/spend-contract';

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

/**
 * An API-key call whose `api_usd` balance cannot cover the call's hold. The door is a top-up, not an upgrade.
 * `appBaseUrl` (from `resolveAppBaseUrl`) makes the door a link a non-browser client can print: `topUpUrl`.
 */
export function apiBalanceExhausted(plan: PlanTier, facts: { balanceCents: number; requiredCents: number; appBaseUrl: string }): PlanLimitRefusalInput {
  return {
    code: 'api_balance_exhausted',
    plan,
    unit: 'usd_cents',
    used: facts.requiredCents,
    limit: facts.balanceCents,
    actions: ['top_up_api'],
    topUpUrl: `${facts.appBaseUrl}${API_TOP_UP_PATH}`,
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

/** A feature or resource count the plan does not include (replaces the ad-hoc upgrade-pitch strings). */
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

/** The workspace's monthly error-event allowance is used: new error ingest stops until the month turns. */
export function errorEventsCapReached(plan: PlanTier, facts: { used: number; limit: number; resetsAt: string }): PlanLimitRefusalInput {
  return { code: 'error_events_cap_reached', plan, unit: 'events', used: facts.used, limit: facts.limit, resetsAt: facts.resetsAt, actions: upgradeFor(plan) };
}

/** The workspace's monthly outbound-fetch allowance (the Brain's `/fetch-url`) is used. */
export function outboundFetchesCapReached(plan: PlanTier, facts: { used: number; limit: number; resetsAt: string }): PlanLimitRefusalInput {
  return { code: 'outbound_fetches_cap_reached', plan, unit: 'requests', used: facts.used, limit: facts.limit, resetsAt: facts.resetsAt, actions: upgradeFor(plan) };
}

/** The workspace's monthly feedback-submission allowance is used: new submissions stop until the month turns. */
export function feedbackSubmissionsCapReached(plan: PlanTier, facts: { used: number; limit: number; resetsAt: string }): PlanLimitRefusalInput {
  return { code: 'feedback_submissions_cap_reached', plan, unit: 'requests', used: facts.used, limit: facts.limit, resetsAt: facts.resetsAt, actions: upgradeFor(plan) };
}

/** A live canvas already holds the plan's realtime editors; the caller reopens it view-only. */
export function realtimeEditorLimitReached(plan: PlanTier, facts: { used: number; limit: number }): PlanLimitRefusalInput {
  return { code: 'realtime_editor_limit_reached', plan, unit: 'editors', used: facts.used, limit: facts.limit, actions: upgradeFor(plan) };
}
