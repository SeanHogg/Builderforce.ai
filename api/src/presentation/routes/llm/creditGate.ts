/**
 * THE CREDIT GATE of the shared pre-dispatch pipeline (`preDispatchGates`) — what the tenant's
 * AI-credit balance lets THIS call do, decided before anything is dispatched.
 *
 * Two steps, because a hold must be the LAST thing placed (a later refusal would leak it):
 *
 *  1. {@link gateCredits} resolves the {@link CreditPolicy} (balance, plan, unmetered) and
 *     answers the 402 for a request this tenant cannot fund — a pinned paid model at zero
 *     credits (`ai_credits_exhausted`), a Free-plan BYO call with no credit for its fee
 *     (`byo_fee_unfunded`) or Auto's request window used up (`auto_window_exhausted`).
 *     An unpinned call is never refused here: the policy only decides its ROUTE (Auto, free
 *     vendor tiers, once credits are gone — always on Free).
 *  2. {@link holdCreditsForCall} sets the call's maximum aside for a paid-allowed,
 *     metered, non-BYO call; the usage-row debit settles it, a failed call releases it.
 *
 * The reads are injected ({@link CreditGateDeps}) so the rules are testable without a wallet.
 */
import type { Context } from 'hono';
import type { PlanTier } from '@builderforce/spend-contract';
import type { HonoEnv } from '../../../env';
import { reportCaughtError } from '../../../application/observability/caughtErrorReporter';
import { requestDb } from '../../../application/shared/dbHandle';
import { hasUnlimitedUsageOverride } from '../../../domain/tenant/limitResolver';
import { resolveTenantLimits } from '../../../domain/tenant/tenantLimits';
import { creditBalance, placeCreditHold, releaseCreditHold, type CreditHoldResult } from '../../../application/credits/creditLedger';
import { creditPolicy, gateAiCredits, holdCreditsFor, type CreditPolicy } from '../../../application/credits/creditPolicy';
import { autoWindow, type AutoWindowVerdict } from '../../../application/credits/autoWindowPort';
import { aiCreditsExhausted, autoWindowExhausted } from '../../../application/credits/creditRefusals';
import { byoServiceFee } from '../../../application/pricing/apiPriceCard';
import { pricingOfCall, type CallPricing } from '../../../application/llm/callPricing';
import { estimateRequestTokens, type ChatCompletionRequest } from '../../../application/llm/LlmProxyService';
import { isRoutableModel, tierForModel, vendorForModel } from '../../../application/llm/vendors';
import { planLimitRefusalResponse } from '../../middleware/planLimitRefusal';
import type { TenantAccess } from './access';

/** Output tokens a hold assumes for a call that states no `max_tokens` and a plan with no ceiling. */
const DEFAULT_HOLD_MAX_TOKENS = 4_096;

/** The wallet, the Auto window and the price book, as the gate reads them. */
export interface CreditGateDeps {
  balance(tenantId: number): Promise<number>;
  admitAuto(tenantId: number, plan: PlanTier): Promise<AutoWindowVerdict>;
  pricing(model: string, usage: { promptTokens: number }): Promise<CallPricing | undefined>;
  placeHold(input: { tenantId: number; credits: number }): Promise<CreditHoldResult>;
  releaseHold(tenantId: number, holdId: string): Promise<boolean>;
}

/** The production wiring of {@link CreditGateDeps} for one request. */
export function creditGateDeps(c: Context<HonoEnv>): CreditGateDeps {
  return {
    balance: (tenantId) => creditBalance(requestDb(c), c.env, tenantId),
    admitAuto: (tenantId, plan) => autoWindow.admit(c.env, tenantId, plan),
    pricing: (model, usage) => pricingOfCall(c.env, model, usage, 'creditGate.pricing'),
    placeHold: (input) => placeCreditHold(requestDb(c), c.env, input),
    releaseHold: (tenantId, holdId) => releaseCreditHold(requestDb(c), c.env, tenantId, holdId),
  };
}

/** What the credit gate settled for a request. */
export interface CreditGatePassed {
  policy: CreditPolicy;
  /** The caller pinned a model served by the tenant's own provider account. */
  pinnedByoModel: boolean;
  /** The caller pinned an operator-funded paid model. */
  pinnedPaidModel: boolean;
}

/** A request pins an operator-funded paid model: a premium selection, or a routable non-free-tier id. */
export function pinsPaidModel(pinnedModel: string, facts: { premiumSelected: boolean; pinnedByoModel: boolean }): boolean {
  if (facts.pinnedByoModel) return false;
  if (facts.premiumSelected) return true;
  return pinnedModel !== '' && isRoutableModel(pinnedModel) && tierForModel(pinnedModel) !== 'FREE';
}

/** Step 1: the policy, and the 402 for a request the tenant cannot fund. */
export async function gateCredits(
  access: TenantAccess,
  request: {
    pinnedModel: string;
    premiumSelected: boolean;
    byoVendors: ReadonlySet<string>;
    /** False for a call Auto's request window does not govern (an embedding). Default true. */
    consultAutoWindow?: boolean;
  },
  deps: CreditGateDeps,
): Promise<{ blocked: Response } | CreditGatePassed> {
  const plan = access.effectivePlan as PlanTier;
  const unmetered = access.isSuperadmin || hasUnlimitedUsageOverride(access);
  const pinnedByoModel = request.pinnedModel !== '' && request.byoVendors.has(vendorForModel(request.pinnedModel));
  const pinnedPaidModel = pinsPaidModel(request.pinnedModel, { premiumSelected: request.premiumSelected, pinnedByoModel });

  let balance = 0;
  if (!unmetered) {
    try {
      balance = await deps.balance(access.tenantId);
    } catch (error) { /* wallet unreadable: fail OPEN for a paid plan — the usage-row debit still settles it */
      reportCaughtError(error, { source: 'presentation/routes/llm/creditGate.ts', operation: 'gateCredits.balance', context: { tenantId: access.tenantId } });
      balance = Number.MAX_SAFE_INTEGER;
    }
  }
  const policy = creditPolicy({ plan, balance, unmetered });
  const gated = { policy, pinnedByoModel, pinnedPaidModel };

  const refusal = gateAiCredits(policy, { pinnedPaidModel, pinnedByoModel }, byoServiceFee(plan));
  if (refusal) return { blocked: planLimitRefusalResponse(refusal) };

  // Auto is bounded by a rolling request window, not by credits: ask the port.
  if (request.consultAutoWindow !== false && policy.autoOnly && !policy.unmetered && !pinnedByoModel) {
    try {
      const verdict = await deps.admitAuto(access.tenantId, plan);
      if (!verdict.allowed) {
        return {
          blocked: planLimitRefusalResponse(autoWindowExhausted(plan, {
            used: verdict.used,
            limit: verdict.limit,
            resetsAt: verdict.resetsAt ?? new Date().toISOString(),
          })),
        };
      }
    } catch (error) { /* the window is advisory protection of the free tiers: an outage admits the call */
      reportCaughtError(error, { source: 'presentation/routes/llm/creditGate.ts', operation: 'gateCredits.autoWindow', context: { tenantId: access.tenantId } });
    }
  }
  return gated;
}

/**
 * Step 2: set the call's maximum aside. Only a paid-allowed, metered call that is not pinned
 * to the tenant's own account holds credits; Auto (free tiers) and BYO hold nothing. The
 * prompt is estimated, the output is the (already plan-clamped) `max_tokens`, priced at the
 * pinned model's list rate — an unpinned call, whose model the router chooses, holds the
 * one-credit minimum. Returns the hold id (null when none was needed), or the 402 when
 * the balance cannot cover the maximum.
 */
export async function holdCreditsForCall(
  access: TenantAccess,
  body: ChatCompletionRequest,
  gate: CreditGatePassed & { pinnedModel: string },
  deps: CreditGateDeps,
): Promise<{ blocked: Response } | { creditHoldId: string | null }> {
  const { policy } = gate;
  if (policy.unmetered || !policy.paidModelsAllowed || gate.pinnedByoModel) return { creditHoldId: null };

  const promptTokens = estimateRequestTokens(body.messages, (body as { tools?: unknown }).tools);
  const ceiling = resolveTenantLimits(access).maxTokensPerRequest;
  const statedMax = (body as { max_tokens?: unknown }).max_tokens;
  const maxTokens = typeof statedMax === 'number' && statedMax > 0 ? statedMax : ceiling > 0 ? ceiling : DEFAULT_HOLD_MAX_TOKENS;
  const pricing = gate.pinnedPaidModel ? await deps.pricing(gate.pinnedModel, { promptTokens }) : undefined;
  const credits = holdCreditsFor({ promptTokens, maxTokens, pricing });

  try {
    const placed = await deps.placeHold({ tenantId: access.tenantId, credits });
    if (placed.ok) return { creditHoldId: placed.holdId };
    return { blocked: planLimitRefusalResponse(aiCreditsExhausted(policy.plan, { used: 0, limit: placed.balance })) };
  } catch (error) { /* wallet unwritable: run without a hold; the usage-row debit settles it directly */
    reportCaughtError(error, { source: 'presentation/routes/llm/creditGate.ts', operation: 'holdCreditsForCall', context: { tenantId: access.tenantId } });
    return { creditHoldId: null };
  }
}

/**
 * Give a hold back after a call that wrote no usage row (a failed or thrown dispatch, an
 * undispatched answer). Off the response path; a failure is reported — the hold then lapses
 * on its own TTL. A null hold is a no-op.
 */
export function releaseHoldInBackground(
  c: Context<HonoEnv>,
  tenantId: number,
  holdId: string | null | undefined,
  deps: CreditGateDeps = creditGateDeps(c),
): void {
  if (!holdId) return;
  const released = deps.releaseHold(tenantId, holdId).then(() => undefined).catch((error) => {
    reportCaughtError(error, { source: 'presentation/routes/llm/creditGate.ts', operation: 'releaseHoldInBackground', context: { tenantId } });
  });
  try { c.executionCtx.waitUntil(released); } catch (error) { /* no execution context: the promise still runs and already reports its own failure */
    reportCaughtError(error, { source: 'presentation/routes/llm/creditGate.ts', operation: 'releaseHoldInBackground.waitUntil', context: { tenantId } });
  }
}
