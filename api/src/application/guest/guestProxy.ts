/**
 * The proxy an anonymous guest's turn is served by: the FREE plan pool, routed by the
 * guest credit policy — a guest is never paid-allowed, so a saturated free pool surfaces
 * its own failure instead of overflowing onto the operator-funded premium fallback or the
 * guaranteed backstop. Non-paying traffic never reaches a model we pay for.
 */
import { llmProxyForPlan, type LlmProxyService, type ProxyEnv } from '../llm/LlmProxyService';
import { creditRoutingFlags, guestCreditPolicy } from '../credits/creditPolicy';

export function guestProxy(env: ProxyEnv): LlmProxyService {
  return llmProxyForPlan(env, 'free', false, creditRoutingFlags(guestCreditPolicy()));
}
