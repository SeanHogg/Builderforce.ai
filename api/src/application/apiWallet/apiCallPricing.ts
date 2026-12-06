/**
 * PRICING ONE ANSWERED API CALL — the charge lines the usage-row debit writes and the response
 * headers report, computed by the SAME function so what is shown is what is debited.
 *
 * A router call is measured against its baseline here: the baseline model is priced from the
 * catalog on the call's ACTUAL input tokens and the routed model's output tokens (no cache tier:
 * the baseline would not have had the routed model's prompt cache), and the routed model is priced
 * at what we were billed — or, on the tenant's own key where we paid nothing, at list price, so the
 * savings the router earned its share of are real either way. A baseline the catalog cannot price
 * is no baseline: the call is charged as plain pass-through rather than against a zero ceiling.
 */
import { computeCostMillicents } from '@builderforce/spend-contract';
import type { PlanTier } from '@builderforce/spend-contract';
import type { Env } from '../../env';
import type { LlmUsage } from '../llm/proxyTypes';
import { pricingOfCall } from '../llm/callPricing';
import { chargeFor, apiUsdOf, type ChargeLine } from '../pricing/chargeFor';
import { routerSavedMillicents, type ApiCallFacts } from '../pricing/apiCharge';

/** How the call ended, as the gateway saw it. `failed` (vendor 5xx, our error, timeout) charges nothing. */
export type ApiCallOutcome = 'ok' | 'caller_error' | 'failed';

/** What the gate learned about the call before dispatch, carried on to its usage row. */
export interface ApiCallRecord {
  keyId: string;
  /** The tenant's 1-based request ordinal this month (the volume tier). */
  requestNumber: number;
  /** The `api_usd` hold placed before the call; null when nothing could be charged. */
  holdId: string | null;
  /** Set when the caller asked for `builderforce/auto`: the model savings are measured against. */
  baselineModel: string | null;
  outcome?: ApiCallOutcome;
}

/** Statuses that mean the CALLER's request was wrong (not the vendor, not us): charged the request fee. */
const CALLER_ERROR_STATUSES: ReadonlySet<number> = new Set([400, 404, 413, 422]);

/** The outcome of a call from the HTTP status it answered with. A vendor 5xx, our own error or a timeout is `failed`. */
export function apiOutcomeOfStatus(status: number): ApiCallOutcome {
  if (status >= 200 && status < 300) return 'ok';
  return CALLER_ERROR_STATUSES.has(status) ? 'caller_error' : 'failed';
}

export interface PricedApiCall {
  lines: ChargeLine[];
  /** Whole `api_usd` cents the call is charged. */
  cents: number;
  router: null | {
    baselineModel: string;
    baselineCostMillicents: number;
    routedCostMillicents: number;
    savedMillicents: number;
  };
}

const NOTHING: PricedApiCall = Object.freeze({ lines: [], cents: 0, router: null }) as PricedApiCall;

export async function priceApiCall(
  env: Env,
  input: {
    plan: PlanTier;
    model: string;
    usage: LlmUsage;
    byoFunded: boolean;
    freeRoute: boolean;
    /** The cost recorded on the usage row (billed when the vendor reported it; 0 on the tenant's own key). */
    costUsdMillicents: number;
    call: Pick<ApiCallRecord, 'requestNumber' | 'baselineModel' | 'outcome'>;
  },
): Promise<PricedApiCall> {
  if (input.call.outcome === 'failed') return NOTHING;
  const callerError = input.call.outcome === 'caller_error';

  let router: ApiCallFacts['router'];
  let routerView: PricedApiCall['router'] = null;
  if (!callerError && input.call.baselineModel) {
    const baselinePricing = await pricingOfCall(env, input.call.baselineModel, input.usage, 'priceApiCall.baseline');
    if (baselinePricing) {
      const baselineCost = computeCostMillicents(baselinePricing, {
        promptTokens: input.usage.promptTokens,
        completionTokens: input.usage.completionTokens,
        totalTokens: input.usage.promptTokens + input.usage.completionTokens,
      });
      const routedCost = input.byoFunded
        ? computeCostMillicents(await pricingOfCall(env, input.model, input.usage, 'priceApiCall.routed'), input.usage)
        : input.costUsdMillicents;
      router = { baselineCostMillicents: baselineCost, routedCostMillicents: routedCost };
      routerView = {
        baselineModel: input.call.baselineModel,
        baselineCostMillicents: baselineCost,
        routedCostMillicents: routedCost,
        savedMillicents: routerSavedMillicents(router),
      };
    }
  }

  const lines = chargeFor({
    kind: 'model',
    surface: 'api',
    vendorCostMillicents: input.costUsdMillicents,
    byoFunded: input.byoFunded,
    freeRoute: input.freeRoute,
    api: { requestNumber: input.call.requestNumber, ...(router ? { router } : {}), ...(callerError ? { callerError: true } : {}) },
  }, { plan: input.plan });
  return { lines, cents: apiUsdOf(lines), router: routerView };
}
