import { TenantPlan } from '../shared/types';
import { PLAN_LIMITS, type PlanLimits } from './planLimitTable';
import { resolveTenantLimits } from './tenantLimits';
import { capabilityForFeature } from './capabilityFeatures';

/**
 * Plan-feature entitlement — the single, pure evaluator every paid-plan gate uses.
 *
 * A "feature" is one of the BOOLEAN flags on {@link PlanLimits} (approvalWorkflows,
 * psychometricPersona, …). This module answers exactly one question — "is this
 * caller entitled to `feature`?" — and it always answers it the same way, in this
 * order:
 *
 *   1. superadmin        → yes (platform operators never hit a plan wall)
 *   2. premiumOverride   → yes (comped / beta grant on the tenant) — PLAN features only;
 *                          a marketplace capability is installed, never comped
 *   3. plan grants it    → yes
 *   4. capability held   → yes (the tenant holds a live licence for a capability
 *                          listing that grants it — `CAPABILITY_FEATURES`)
 *   5. otherwise         → no, and it reports WHICH plan (or capability) unlocks it
 *
 * Pure + dependency-light (PlanLimits + the enum only) so the route gate, the
 * attach-decision helpers, and unit tests share ONE implementation and can never
 * drift. The DB-touching / context-aware wrapper lives in
 * `presentation/middleware/featureGate.ts`.
 */

/** The subset of {@link PlanLimits} keys that are boolean feature flags. */
export type PlanFeature = {
  [K in keyof PlanLimits]: PlanLimits[K] extends boolean ? K : never;
}[keyof PlanLimits];

/**
 * Human-facing label per feature — the ONE place the gate copy lives. Phrased as a
 * plain noun phrase so `featureGateBody` can slot it into the upgrade sentence
 * ("... to unlock <label>.") without pluralization gymnastics.
 */
export const PLAN_FEATURE_LABEL: Record<PlanFeature, string> = {
  approvalWorkflows: 'approval workflows',
  fleetMesh: 'fleet mesh',
  fullTelemetry: 'full telemetry & audit trail',
  customAgentRoles: 'custom agent roles',
  psychometricPersona: 'psychometric personas',
  teamApprovalInbox: 'the team approval inbox',
  seatCostControls: 'per-seat cost controls',
  voiceCloning: 'voice cloning',
  advancedInsights: 'advanced insights (forecasting & exec lenses)',
  evermindTraining: 'training your own model',
  livePreview: 'live preview on a real device',
  removeBranding: 'removing the Builderforce badge from your published sites',
  serverVideoRender: 'rendering movies on the server',
  sessionReplay: 'Insights (session replay, heatmaps and live visitors)',
  scheduledRuns: 'scheduled sessions that run in the cloud',
};

/**
 * CANVAS CAPABILITY → the plan feature that unlocks it.
 *
 * ── THE GATE THIS MAKES REAL ─────────────────────────────────────────────────────
 * `creationObjectRegistry` stamps a `capability` onto the object kinds that need an
 * entitlement, and `availableCreationObjects(capabilities)` filters the palette by it —
 * except the palette never called it. Verified by grep across frontend, api and packages:
 * the only caller was its own unit test. So the whole chain was inert, and a card marked
 * as needing an entitlement was placeable by anybody.
 *
 * This map is the missing half. It is deliberately SHORT: five of the six capabilities the
 * registry declared (`integrations`, `agents`, `models`, `voice`, `video`) named a product
 * AREA rather than an entitlement — which is what the palette `group` already says — so
 * they were removed rather than assigned a plan feature nobody had decided on. Adding one
 * back is adding a line here and a line there, and it now means something.
 */
export const CANVAS_CAPABILITY_FEATURES: Readonly<Record<string, PlanFeature>> = {
  evermind: 'evermindTraining',
};

/** Plans in ascending order of entitlement. */
const PLAN_ORDER: readonly TenantPlan[] = [TenantPlan.FREE, TenantPlan.PRO, TenantPlan.TEAMS];

/**
 * The lowest plan whose limits include `feature`. Derived from PLAN_LIMITS so the
 * "required plan" a gate advertises can never drift from what the plan actually
 * grants — add the flag to PRO and this returns PRO automatically.
 */
export function requiredPlanForFeature(feature: PlanFeature): TenantPlan {
  for (const plan of PLAN_ORDER) {
    if (PLAN_LIMITS[plan][feature]) return plan;
  }
  // Not granted on any plan → treat as the top tier (defensive; shouldn't happen).
  return TenantPlan.TEAMS;
}

interface FeatureEntitlementInput {
  feature: PlanFeature;
  /** The tenant's effective (trial/billing-resolved) plan. */
  effectivePlan: TenantPlan;
  /** `tenants.limits_effective_from`, so a grandfathered subscriber is judged on its own table. */
  limitsEffectiveFrom?: string | null;
  /** Comped / beta premium override on the tenant. */
  premiumOverride: boolean;
  /** The CALLER is a platform superadmin — always bypasses the gate. */
  isSuperadmin: boolean;
  /**
   * Features the tenant holds through capability licences (`heldCapabilityFeatures`).
   * Optional: a caller that never asks about a capability feature need not load them.
   */
  heldFeatures?: readonly PlanFeature[];
}

type EntitlementReason = 'superadmin' | 'premium_override' | 'plan' | 'capability' | 'not_entitled';

export interface FeatureEntitlement {
  entitled: boolean;
  /** Why the verdict landed the way it did (drives telemetry + copy). */
  reason: EntitlementReason;
  feature: PlanFeature;
  label: string;
  currentPlan: TenantPlan;
  /** The lowest plan that unlocks `feature` — what to advertise on a miss. */
  requiredPlan: TenantPlan;
  /** The capability listing (slug) that unlocks `feature`, or null for a plan feature. */
  capability: string | null;
}

// ---------------------------------------------------------------------------
// Frontier / premium-model access — a SEPARATE axis from the boolean PlanFeature
// flags above. "Can this tenant use a FRONTIER model?" (teach/distil from a top
// model, pick a premium model, run an agent on Opus/GPT/Gemini) is unlocked by an
// EXTRA dimension the plan-feature gate has no concept of: a CONNECTED BYO frontier
// account. When the tenant brings their own key/subscription, THEIR tokens fund the
// frontier call, so the paid-plan wall is irrelevant — and a superadmin never hits a
// wall. One evaluator so every frontier gate (teach/distil, premium model pick,
// "run on a top model") answers this identically.
// ---------------------------------------------------------------------------

type FrontierAccessReason = 'superadmin' | 'premium_override' | 'byo_connected' | 'paid_plan' | 'not_entitled';

interface FrontierAccessInput {
  /** The tenant's effective (trial/billing-resolved) plan. */
  effectivePlan: TenantPlan;
  /** Comped / beta premium override on the tenant. */
  premiumOverride: boolean;
  /** The CALLER is a platform superadmin — always bypasses the gate. */
  isSuperadmin: boolean;
  /**
   * The tenant has connected ≥1 BYO frontier account/key — an Anthropic subscription
   * (OAuth) OR a BYO api-key for anthropic/openai/google. Their OWN tokens fund the
   * frontier call, so the paid-plan wall does not apply.
   */
  hasConnectedByoFrontier: boolean;
}

export interface FrontierAccess {
  entitled: boolean;
  reason: FrontierAccessReason;
}

/**
 * THE frontier-access evaluator. Pure. Unlocked (in priority order) by: superadmin →
 * premium override → a connected BYO frontier account (own tokens) → a paid plan.
 * Otherwise not entitled (free plan with no connected account).
 */
export function evaluateFrontierAccess(input: FrontierAccessInput): FrontierAccess {
  if (input.isSuperadmin) return { entitled: true, reason: 'superadmin' };
  if (input.premiumOverride) return { entitled: true, reason: 'premium_override' };
  if (input.hasConnectedByoFrontier) return { entitled: true, reason: 'byo_connected' };
  if (input.effectivePlan !== TenantPlan.FREE) return { entitled: true, reason: 'paid_plan' };
  return { entitled: false, reason: 'not_entitled' };
}

// ---------------------------------------------------------------------------
// Premium-MODEL access — a THIRD axis, distinct from both the boolean PlanFeature
// flags AND frontier access. "May this tenant SELECT any paid OpenRouter model
// (billed at OpenRouter cost + a flat 1¢/request)?" is unlocked by a VALIDATED
// card on file, independently of the tenant's subscription plan —
// a card we ran an explicit validation (SetupIntent / $0 auth) against — so the
// per-request metered spend has a funding instrument behind it. A superadmin or a
// comped premium override bypasses (operators/betas never hit the wall). BYO does
// NOT unlock premium selection: BYO routes on the tenant's OWN key (frontier
// access covers that); premium routes on OUR metered OpenRouter key, so it needs a
// validated card regardless of any connected provider. One evaluator so the picker,
// the gateway gate, and the /v1/models flag can never drift.
// ---------------------------------------------------------------------------

type PremiumModelReason =
  | 'superadmin'
  | 'premium_override'
  | 'paid_card'
  | 'card_required';

interface PremiumModelAccessInput {
  /** The tenant's effective (trial/billing-resolved) plan. */
  effectivePlan: TenantPlan;
  /** Comped / beta premium override on the tenant. */
  premiumOverride: boolean;
  /** The CALLER is a platform superadmin — always bypasses the gate. */
  isSuperadmin: boolean;
  /** A card has been through the explicit validation flow (card_validated_at set). */
  cardValidated: boolean;
}

export interface PremiumModelAccess {
  entitled: boolean;
  reason: PremiumModelReason;
  /** What the tenant must do to unlock, when not entitled. */
  unlock?: 'validate_card';
}

/**
 * THE premium-model-access evaluator. Pure. Unlocked (in priority order) by:
 * superadmin → premium override → validated card. Plan tier is intentionally not
 * part of this decision: a Free tenant may add billing details and a card without
 * buying a subscription, then pay only for metered OpenRouter usage.
 */
export function evaluatePremiumModelAccess(input: PremiumModelAccessInput): PremiumModelAccess {
  if (input.isSuperadmin) return { entitled: true, reason: 'superadmin' };
  if (input.premiumOverride) return { entitled: true, reason: 'premium_override' };
  if (!input.cardValidated) return { entitled: false, reason: 'card_required', unlock: 'validate_card' };
  return { entitled: true, reason: 'paid_card' };
}

/**
 * The standardized premium-model **402** body.
 *
 * Lives here (pure domain) rather than in the route middleware because BOTH the gateway
 * (`llmRoutes`, which cannot import the middleware back without a cycle) and `featureGate.requirePremiumModelAccess` must answer with the
 * identical envelope.
 */
export function premiumModelGateBody(access: PremiumModelAccess) {
  return {
    error: 'Premium models (any paid OpenRouter model, billed at OpenRouter cost + 1¢ per request) require billing details and a validated card on file. Add them on the Pricing page; no plan upgrade is required.',
    code: 'premium_model_not_allowed' as const,
    feature: 'premiumModels' as const,
    reason: access.reason,
    unlock: access.unlock,
    requiredPlan: TenantPlan.FREE,
    upgrade: false,
  };
}

/** THE evaluator. Pure — same inputs always yield the same verdict. */
export function evaluateFeatureEntitlement(input: FeatureEntitlementInput): FeatureEntitlement {
  const capability = capabilityForFeature(input.feature);
  const base = {
    feature: input.feature,
    label: PLAN_FEATURE_LABEL[input.feature],
    currentPlan: input.effectivePlan,
    requiredPlan: requiredPlanForFeature(input.feature),
    capability,
  };
  if (input.isSuperadmin) return { ...base, entitled: true, reason: 'superadmin' };
  if (input.premiumOverride && capability === null) return { ...base, entitled: true, reason: 'premium_override' };
  if (resolveTenantLimits(input)[input.feature]) return { ...base, entitled: true, reason: 'plan' };
  if (input.heldFeatures?.includes(input.feature)) return { ...base, entitled: true, reason: 'capability' };
  return { ...base, entitled: false, reason: 'not_entitled' };
}
