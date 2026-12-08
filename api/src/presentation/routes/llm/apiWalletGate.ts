/**
 * THE API-WALLET GATE of the shared pre-dispatch pipeline (`preDispatchGates`) — what an API
 * key's prepaid `api_usd` balance and its monthly budget let THIS call do, decided before anything
 * is dispatched. It runs INSTEAD of the credit gates for a `bfk_*` API key (a hand-made key): the
 * wallet, not the plan's credits, funds an API call, so a Free account with a funded balance may
 * pin a paid model and a plan's entitlement gates do not apply.
 *
 * In order: the router fields (`model: "builderforce/auto"`, `baseline`) and the public `strict`
 * flag are normalised; the call's maximum (prompt plus `max_tokens` at list price, plus the fees)
 * is sized; the key's monthly budget is checked (402 `api_key_budget_exceeded`); the maximum is
 * held on the wallet (402 `api_balance_exhausted`); the request is counted for its volume tier.
 * The hold is placed last, once nothing else can refuse the call, so a refusal never leaks one.
 * The usage-row debit settles it (`apiWallet/apiUsageDebit.ts`); a call with no row releases it.
 *
 * The reads are injected ({@link ApiGateDeps}) so the rules are testable without a wallet.
 */
import type { Context } from 'hono';
import { computeCostMillicents, type PlanTier } from '@builderforce/spend-contract';
import { resolveAppBaseUrl, type HonoEnv } from '../../../env';
import { reportCaughtError } from '../../../application/observability/caughtErrorReporter';
import { requestDb } from '../../../application/shared/dbHandle';
import { hasUnlimitedUsageOverride } from '../../../domain/tenant/limitResolver';
import type { CreditPolicy } from '../../../application/credits/creditPolicy';
import { apiBalanceExhausted, apiKeyBudgetExceeded } from '../../../application/credits/creditRefusals';
import { placeApiHold, releaseApiHold } from '../../../application/apiWallet/apiLedger';
import {
  countApiRequest, nextMonthResetIso, peekNextRequestNumber, readKeySpentCents,
} from '../../../application/apiWallet/apiCounters';
import type { ApiCallRecord } from '../../../application/apiWallet/apiCallPricing';
import type { WalletHoldResult } from '../../../application/kernel/walletSettlement';
import { apiHoldCents } from '../../../application/pricing/apiCharge';
import { pricingOfCall, type CallPricing } from '../../../application/llm/callPricing';
import { estimateRequestTokens, type ChatCompletionRequest } from '../../../application/llm/LlmProxyService';
import { resolveStrictPin } from '../../../application/llm/modelPoolRequestFlags';
import { applyRouterRequest, platformDefaultBaseline, resolveBaselineModel } from '../../../application/llm/routerProduct';
import { vendorForModel } from '../../../application/llm/vendors';
import { isFreeModelId } from '@builderforce/model-catalog';
import { checkSlidingWindow, type RateLimitVerdict } from '../../../application/ratelimit/slidingWindow';
import { freeModelBucketKey } from '../../../application/ratelimit/tenantBuckets';
import { freeModelKeyRpm } from '../../../application/pricing/apiPriceCard';
import { rateLimitedResponse } from '../../middleware/rateLimitResponse';
import { planLimitRefusalResponse } from '../../middleware/planLimitRefusal';
import type { TenantAccess } from './access';

/** Output tokens a hold assumes for a call that states no `max_tokens`. */
const DEFAULT_HOLD_MAX_TOKENS = 4_096;

/** The wallet, the counters and the price book, as the gate reads them. */
export interface ApiGateDeps {
  placeHold(input: { tenantId: number; cents: number }): Promise<WalletHoldResult>;
  releaseHold(tenantId: number, holdId: string): Promise<boolean>;
  peekRequestNumber(tenantId: number): Promise<number>;
  countRequest(tenantId: number): Promise<number>;
  keySpentCents(keyId: string): Promise<number>;
  pricing(model: string, usage: { promptTokens: number }): Promise<CallPricing | undefined>;
  /** Count one free-model call against the key's default-rate bucket; null when the limiter is unavailable (fails open). */
  freeModelWindow(keyId: string, rpm: number): Promise<RateLimitVerdict | null>;
}

/** The production wiring of {@link ApiGateDeps} for one request. */
export function apiGateDeps(c: Context<HonoEnv>): ApiGateDeps {
  return {
    placeHold: (input) => placeApiHold(requestDb(c), c.env, input),
    releaseHold: (tenantId, holdId) => releaseApiHold(requestDb(c), c.env, tenantId, holdId),
    peekRequestNumber: (tenantId) => peekNextRequestNumber(c.env, tenantId),
    countRequest: (tenantId) => countApiRequest(c.env, tenantId),
    keySpentCents: (keyId) => readKeySpentCents(c.env, keyId),
    pricing: (model, usage) => pricingOfCall(c.env, model, usage, 'apiWalletGate.pricing'),
    freeModelWindow: (keyId, rpm) => checkSlidingWindow(c.env, freeModelBucketKey(keyId), rpm),
  };
}

/** Is this call funded by the API wallet? A hand-made `bfk_*` key whose caller is metered. */
export function isApiBilled(access: TenantAccess): boolean {
  if (!access.apiKey) return false;
  return !(access.limitsExempt || hasUnlimitedUsageOverride(access));
}

/** What the API gate settled for a request. */
export interface ApiGatePassed {
  apiCall: ApiCallRecord;
  /** The route policy: a funded call may use paid models and the funded overflow backstop. */
  policy: CreditPolicy;
  pinnedModel: string;
}

/** An API-funded call is never Auto-only: the wallet it just held pays for whichever model serves. */
export function apiRoutePolicy(plan: PlanTier): CreditPolicy {
  return { plan, balance: 0, unmetered: false, paidModelsAllowed: true, autoOnly: false, disablePaidOverflow: false };
}

const refusal = (c: Context<HonoEnv>, status: 400 | 503, code: string, error: string): Response =>
  c.json({ error, code }, status);

/** Run the API gate over `body` (MUTATED: router fields stripped, `modelStrict` set). */
export async function gateApiWallet(
  c: Context<HonoEnv>,
  access: TenantAccess,
  body: ChatCompletionRequest,
  facts: { byoVendors: ReadonlySet<string> },
  deps: ApiGateDeps,
): Promise<{ blocked: Response } | ApiGatePassed> {
  const policy = access.apiKey!;
  const plan = access.effectivePlan as PlanTier;
  const bodyAny = body as Record<string, unknown>;

  const router = applyRouterRequest(bodyAny);
  if ('invalidBaseline' in router) {
    return { blocked: refusal(c, 400, 'baseline_invalid', 'baseline must be a vendor/model id such as anthropic/claude-sonnet-5.5') };
  }
  // The public `strict` flag pins exactly the named model; no plan entitlement applies — the wallet pays.
  if (!router.routerRequested && resolveStrictPin(bodyAny, c.req.query('strict') === 'true')) body.modelStrict = true;

  const pinnedModel = typeof bodyAny.model === 'string' ? bodyAny.model.trim() : '';
  const byoFunded = pinnedModel !== '' && facts.byoVendors.has(vendorForModel(pinnedModel));
  // A free model costs the wallet next to nothing, so its guard is the per-key rate: a key with no
  // `rpm` of its own is held to the published default (the explicit `rpm` is the middleware's).
  if (pinnedModel && !byoFunded && policy.rpm === null && isFreeModelId(pinnedModel)) {
    const verdict = await deps.freeModelWindow(policy.keyId, freeModelKeyRpm(policy.rpm));
    if (verdict && !verdict.allowed) return { blocked: rateLimitedResponse(c, verdict) };
  }
  const promptTokens = estimateRequestTokens(body.messages, (body as { tools?: unknown }).tools);
  const statedMax = (body as { max_tokens?: unknown }).max_tokens;
  const maxTokens = typeof statedMax === 'number' && statedMax > 0 ? statedMax : DEFAULT_HOLD_MAX_TOKENS;

  const baselineModel = router.routerRequested
    ? resolveBaselineModel({ requested: router.requestedBaseline, keyDefault: policy.defaultBaseline, role: bodyAny.role })
    : null;
  if (baselineModel && router.requestedBaseline && !(await deps.pricing(baselineModel, { promptTokens }))) {
    return { blocked: refusal(c, 400, 'baseline_unpriced', `baseline '${baselineModel}' has no known price`) };
  }

  // Size the hold on the pinned model's list price; a router or unpinned call is capped at its baseline.
  const holdModel = pinnedModel || baselineModel || platformDefaultBaseline(bodyAny.role);
  const holdPricing = await deps.pricing(holdModel, { promptTokens });
  const maxCostMillicents = computeCostMillicents(holdPricing, {
    promptTokens, completionTokens: maxTokens, totalTokens: promptTokens + maxTokens,
  });
  const cents = apiHoldCents({
    plan,
    requestNumber: await deps.peekRequestNumber(access.tenantId),
    maxCostMillicents,
    byoFunded,
    routerRequested: router.routerRequested,
  });

  if (policy.monthlyBudgetCents !== null) {
    const spent = await deps.keySpentCents(policy.keyId);
    if (spent + cents > policy.monthlyBudgetCents) {
      return { blocked: planLimitRefusalResponse(apiKeyBudgetExceeded(plan, {
        spentCents: spent, budgetCents: policy.monthlyBudgetCents, resetsAt: nextMonthResetIso(),
      })) };
    }
  }

  let holdId: string | null = null;
  if (cents > 0) {
    try {
      const placed = await deps.placeHold({ tenantId: access.tenantId, cents });
      if (!placed.ok) {
        return { blocked: planLimitRefusalResponse(apiBalanceExhausted(plan, { balanceCents: placed.balance, requiredCents: placed.required, appBaseUrl: resolveAppBaseUrl(c.env) })) };
      }
      holdId = placed.holdId;
    } catch (error) { /* a prepaid wallet fails CLOSED: an unreadable balance cannot vouch for the spend */
      reportCaughtError(error, { source: 'presentation/routes/llm/apiWalletGate.ts', operation: 'gateApiWallet.hold', context: { tenantId: access.tenantId } });
      return { blocked: refusal(c, 503, 'api_wallet_unavailable', 'The API balance is temporarily unavailable. Retry shortly.') };
    }
  }

  const requestNumber = await deps.countRequest(access.tenantId);
  return {
    apiCall: { keyId: policy.keyId, requestNumber, holdId, baselineModel },
    policy: apiRoutePolicy(plan),
    pinnedModel,
  };
}

/**
 * Give an API hold back after a call that wrote no usage row (a thrown dispatch, an undispatched
 * answer). Off the response path; a failure is reported — the hold then lapses on its TTL.
 */
export function releaseApiHoldInBackground(
  c: Context<HonoEnv>,
  tenantId: number,
  holdId: string | null | undefined,
  deps: ApiGateDeps = apiGateDeps(c),
): void {
  if (!holdId) return;
  const released = deps.releaseHold(tenantId, holdId).then(() => undefined).catch((error) => {
    reportCaughtError(error, { source: 'presentation/routes/llm/apiWalletGate.ts', operation: 'releaseApiHoldInBackground', context: { tenantId } });
  });
  try { c.executionCtx.waitUntil(released); } catch (error) { /* no execution context: the promise still runs and already reports its own failure */
    reportCaughtError(error, { source: 'presentation/routes/llm/apiWalletGate.ts', operation: 'releaseApiHoldInBackground.waitUntil', context: { tenantId } });
  }
}
