/**
 * The access a completion's MODEL POOL is chosen from — built ONE way for
 * `/v1/chat/completions` and `/v1/messages`, so the product name, the Pro key path
 * (`isPro`) and the pool the proxy routes on always agree.
 *
 * Two callers are served from the funded (premium) pool whatever the account's plan:
 * a call the `api_usd` wallet funds, and an UNMETERED caller (`CreditPolicy.unmetered`:
 * the plan usage-limit exemption or an unlimited-usage override). Both ride the same
 * mechanism a superadmin premium grant does — `premiumOverride: true`. Everyone else
 * keeps their own access untouched.
 */
import { isPaidPlan } from '@builderforce/spend-contract';
import { productNameForPlan } from '../../../application/llm/LlmProxyService';
import type { ProductName } from '../../../application/llm/proxyTypes';
import type { EffectivePlan } from '../../../domain/tenant/effectivePlan';
import { isUnmeteredAccess } from '../../../domain/tenant/limitResolver';

/** The access fields the pool is chosen from. */
export interface PoolAccessFields {
  effectivePlan: EffectivePlan;
  premiumOverride: boolean;
}

/** The access to route this call's pool from: `premiumOverride` forced on for an API-wallet or unmetered call. */
export function completionPoolAccess<A extends PoolAccessFields>(
  access: A,
  funding: { apiBilled: boolean; unmetered: boolean },
): A {
  return funding.apiBilled || funding.unmetered ? { ...access, premiumOverride: true } : access;
}

/**
 * The premium override an ENTITLEMENT check reads (frontier access, premium-model
 * selection, the platform-funded teacher list): the tenant's own grant, or an unmetered
 * caller (`isUnmeteredAccess`) — the plan usage-limit exemption means no plan walls. An
 * API-wallet call is deliberately NOT here: it changes which pool funds the call, not
 * what the caller is entitled to pick.
 */
export function entitledPremiumOverride(
  access: { premiumOverride: boolean } & Parameters<typeof isUnmeteredAccess>[0],
): boolean {
  return access.premiumOverride || isUnmeteredAccess(access);
}

/** The product name and Pro-key flag of a pool access — read together so they never disagree. */
export function poolProduct(poolAccess: PoolAccessFields): { llmProduct: ProductName; isPro: boolean } {
  return {
    llmProduct: productNameForPlan(poolAccess.effectivePlan, poolAccess.premiumOverride),
    isPro: poolAccess.premiumOverride || isPaidPlan(poolAccess.effectivePlan),
  };
}

/**
 * The product label an ANSWER is recorded under (usage row, trace, headers). A turn our
 * pool served carries the pool's product; a turn the tenant's OWN account served (BYO)
 * keeps the plan's product — the funded pool never touched it.
 */
export function servedProduct(access: PoolAccessFields, poolAccess: PoolAccessFields, byoFunded: boolean): ProductName {
  return poolProduct(byoFunded ? access : poolAccess).llmProduct;
}
