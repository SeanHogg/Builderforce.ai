/**
 * The `x-builderforce-*` headers an API-key call answers with: which model the router chose,
 * what the baseline would have cost, what routing saved, and the charge lines debited.
 *
 * The figures come from `priceApiCall` — the SAME function the usage-row debit prices with — so
 * the headers report exactly what the ledger is debited. Money is in USD (five decimals) for the
 * router figures and in whole `api_usd` cents for the charge.
 */
import type { PlanTier } from '@builderforce/spend-contract';
import { computeCostMillicents } from '@builderforce/spend-contract';
import type { Env } from '../../../env';
import type { LlmUsage } from '../../../application/llm/proxyTypes';
import { EMPTY_USAGE } from '../../../application/llm/proxyTypes';
import { pricingOfCall } from '../../../application/llm/callPricing';
import { billedCostMillicents } from '../../../application/llm/usageCostSource';
import { ROUTER_HEADERS } from '../../../application/llm/routerProduct';
import { MILLICENTS_PER_USD } from '../../../application/pricing/apiPriceCard';
import { apiOutcomeOfStatus, priceApiCall, type ApiCallRecord } from '../../../application/apiWallet/apiCallPricing';

const usd = (millicents: number): string => (millicents / MILLICENTS_PER_USD).toFixed(5);

/** What is known before a stream closes: the routed model, and the baseline it is measured against. */
export function apiRouterHeaders(apiCall: Pick<ApiCallRecord, 'baselineModel'>, resolvedModel: string): Record<string, string> {
  if (!apiCall.baselineModel) return {};
  return {
    [ROUTER_HEADERS.routedModel]: resolvedModel,
    [ROUTER_HEADERS.baselineModel]: apiCall.baselineModel,
  };
}

/** The headers of a settled non-streaming answer: router figures plus the charge lines. */
export async function apiAnswerHeaders(
  env: Env,
  input: {
    plan: string;
    result: {
      resolvedModel: string;
      usage?: LlmUsage | null;
      byoFunded?: boolean;
      response: { ok: boolean; status: number };
    };
    apiCall: ApiCallRecord;
  },
): Promise<Record<string, string>> {
  const { result, apiCall } = input;
  const outcome = apiOutcomeOfStatus(result.response.status);
  if (outcome !== 'ok') return {};
  const usage = result.usage ?? EMPTY_USAGE;
  const byo = result.byoFunded === true;
  // The cost the usage row will record: the vendor's billed figure, else the catalog estimate.
  const cost = byo ? 0 : billedCostMillicents(usage, false)
    ?? computeCostMillicents(await pricingOfCall(env, result.resolvedModel, usage, 'apiAnswerHeaders.pricing'), usage);
  const priced = await priceApiCall(env, {
    plan: input.plan as PlanTier,
    model: result.resolvedModel,
    usage,
    byoFunded: byo,
    freeRoute: false,
    costUsdMillicents: cost,
    call: { requestNumber: apiCall.requestNumber, baselineModel: apiCall.baselineModel, outcome },
  });

  const headers: Record<string, string> = {
    ...apiRouterHeaders(apiCall, result.resolvedModel),
    [ROUTER_HEADERS.charged]: String(priced.cents),
    [ROUTER_HEADERS.chargeLines]: priced.lines.map((line) => `${line.reason}=${line.amountMinor}`).join(';'),
  };
  if (priced.router) {
    headers[ROUTER_HEADERS.baselineCost] = usd(priced.router.baselineCostMillicents);
    headers[ROUTER_HEADERS.saved] = usd(priced.router.savedMillicents);
  }
  return headers;
}
