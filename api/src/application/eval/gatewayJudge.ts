/**
 * The ONE place an LLM-as-judge is wired to the metered gateway. Both the on-demand
 * eval surface (/api/eval) and the Gig-Marketplace proposal evaluator import this so
 * a judge call is billed/capped exactly like any other completion — no out-of-band
 * model access, no duplicated wiring.
 *
 * Routed by the tenant's credit policy (`tenantCreditRouting`): a tenant that cannot fund
 * a paid model (Free, or no credits) is judged on the free tiers only, never on our money.
 */
import { llmProxyForPlan, readProxyChoice } from '../llm/LlmProxyService';
import { tenantCreditRouting, type TenantRoutingPlan } from '../credits/tenantCreditPolicy';
import type { CreditRoutingFlags } from '../credits/creditPolicy';
import type { EvalJudge } from './semanticEval';
import type { Env } from '../../env';

/** Build an LLM-as-judge bound to the tenant (its id + the plan snapshot the caller resolved)
 *  and the metered gateway. A judge failure returns '' so {@link evaluateResponse} degrades
 *  to the lexical backend. A caller that already resolved the tenant's credit flags for this
 *  batch (the benchmark sweep) passes them; otherwise each verdict resolves them itself. */
export function gatewayJudge(env: Env, tenant: TenantRoutingPlan, resolved?: CreditRoutingFlags): EvalJudge {
  return async (prompt: string): Promise<string> => {
    const credit = resolved ?? await tenantCreditRouting(env, tenant);
    const service = llmProxyForPlan(env, tenant.effectivePlan, tenant.premiumOverride, credit);
    const result = await service.complete({
      // temperature 0 → deterministic, repeatable verdicts.
      messages: [{ role: 'user', content: prompt }],
      temperature: 0,
      max_tokens: 200,
    } as never);
    return (await readProxyChoice(result)).content;
  };
}
