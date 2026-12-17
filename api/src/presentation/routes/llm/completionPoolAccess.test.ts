/**
 * DEFER-G030: an unmetered caller (the plan usage-limit exemption) on a Free workspace
 * passed the credit gate but was routed on the Free pool, so a pinned paid model was
 * demoted behind the free coders. The pool access now follows the credit policy.
 */
import { describe, expect, it } from 'vitest';
import { completionPoolAccess, entitledPremiumOverride, poolProduct, servedProduct } from './completionPoolAccess';
import { isApiBilled } from './apiWalletGate';
import { evaluateFrontierAccess, evaluatePremiumModelAccess } from '../../../domain/tenant/planFeatures';
import { TenantPlan } from '../../../domain/shared/types';
import { isUnmeteredAccess } from '../../../domain/tenant/limitResolver';
import { creditPolicy } from '../../../application/credits/creditPolicy';
import { resolveRouting } from '../../../application/llm/proxyPlanRouting';
import { resolveProxyConfig } from '../../../application/llm/proxyConfig';
import { fundedFloorHintDemoted } from '../../../application/llm/requestFit';
import { FREE_MODEL_POOL, PREMIUM_PRIORITY_POOL, PRO_MODEL_POOL } from '../../../application/llm/modelPool';

const PIN = 'claude-haiku-5-5';

/** The route's derivation, end to end: access → policy → pool access → routing → proxy config. */
function routeFor(access: { effectivePlan: 'free' | 'pro' | 'teams'; premiumOverride: boolean; limitsExempt: boolean; tenantUsageOverride: number | null }, balance = 0, apiBilled = false) {
  const unmetered = isUnmeteredAccess(access);
  const policy = creditPolicy({ plan: access.effectivePlan, balance, unmetered });
  const poolAccess = completionPoolAccess(access, { apiBilled, unmetered: policy.unmetered });
  const routing = resolveRouting(poolAccess.effectivePlan, poolAccess.premiumOverride, { autoOnly: policy.autoOnly });
  const { llmProduct, isPro } = poolProduct(poolAccess);
  const config = resolveProxyConfig({} as never, { productName: routing.productName, modelPool: routing.modelPool });
  return { policy, poolAccess, routing, llmProduct, isPro, config };
}

describe('completionPoolAccess', () => {
  it('regression: an exempt caller on a Free plan pinning claude-haiku-5-5 gets the funded pool and the pin leads', () => {
    const r = routeFor({ effectivePlan: 'free', premiumOverride: false, limitsExempt: true, tenantUsageOverride: null });
    expect(r.policy).toMatchObject({ unmetered: true, paidModelsAllowed: true, autoOnly: false });
    expect(r.poolAccess.premiumOverride).toBe(true);
    expect(r.routing.modelPool).toBe(PREMIUM_PRIORITY_POOL);
    // product, the route's isPro and the proxy's isPro (what proxySeed reads) all agree.
    expect(r.llmProduct).toBe('builderforceLLMPro');
    expect(r.routing.productName).toBe('builderforceLLMPro');
    expect(r.isPro).toBe(true);
    expect(r.config.isPro).toBe(true);
    // The paid pin is no longer pushed behind the free pool.
    expect(fundedFloorHintDemoted(PIN, r.config.isPro)).toBe(false);
  });

  it('regression: an unlimited-usage override on Free also gets the funded pool', () => {
    const r = routeFor({ effectivePlan: 'free', premiumOverride: false, limitsExempt: false, tenantUsageOverride: -1 });
    expect(r.routing.modelPool).toBe(PREMIUM_PRIORITY_POOL);
    expect(r.config.isPro).toBe(true);
  });

  it('regression: a non-exempt Free caller is unchanged — the free pool, the Free product, not Pro', () => {
    const access = { effectivePlan: 'free' as const, premiumOverride: false, limitsExempt: false, tenantUsageOverride: null };
    const r = routeFor(access);
    expect(r.poolAccess).toBe(access);
    expect(r.routing.modelPool).toBe(FREE_MODEL_POOL);
    expect(r.llmProduct).toBe('builderforceLLM');
    expect(r.isPro).toBe(false);
    expect(r.config.isPro).toBe(false);
  });

  it('regression: a funded paid plan, metered, keeps its own pool and access', () => {
    const access = { effectivePlan: 'pro' as const, premiumOverride: false, limitsExempt: false, tenantUsageOverride: null };
    const r = routeFor(access, 40);
    expect(r.poolAccess).toBe(access);
    expect(r.routing.modelPool).toBe(PRO_MODEL_POOL);
    expect(r.isPro).toBe(true);
  });

  it('an API-wallet call is served from the funded pool, as before', () => {
    const access = { effectivePlan: 'free' as const, premiumOverride: false };
    expect(completionPoolAccess(access, { apiBilled: true, unmetered: false })).toEqual({ ...access, premiumOverride: true });
  });

  it('regression: /v1/models lists an API-wallet key the funded pool its chat calls are routed on', () => {
    const apiKeyAccess = { effectivePlan: 'free' as const, premiumOverride: false, limitsExempt: false, tenantUsageOverride: null, apiKey: { id: 'k' } };
    const listed = completionPoolAccess(apiKeyAccess, { apiBilled: isApiBilled(apiKeyAccess as never), unmetered: isUnmeteredAccess(apiKeyAccess) });
    expect(resolveRouting(listed.effectivePlan, listed.premiumOverride).modelPool).toBe(PREMIUM_PRIORITY_POOL);
    // A key that is not API-billed (no wallet policy) keeps its plan pool.
    const plain = { ...apiKeyAccess, apiKey: null };
    expect(completionPoolAccess(plain, { apiBilled: isApiBilled(plain as never), unmetered: false })).toBe(plain);
  });

  it('never mutates the caller access', () => {
    const access = { effectivePlan: 'free' as const, premiumOverride: false };
    completionPoolAccess(access, { apiBilled: false, unmetered: true });
    expect(access.premiumOverride).toBe(false);
  });
});

describe('entitledPremiumOverride — what /v1/models and the premium gate let a caller pick', () => {
  const free = { effectivePlan: 'free' as const, premiumOverride: false, limitsExempt: false, tenantUsageOverride: null };

  it('regression: an exempt Free user is shown frontier access and premium selection without a card', () => {
    const override = entitledPremiumOverride({ ...free, limitsExempt: true });
    expect(override).toBe(true);
    expect(evaluateFrontierAccess({ effectivePlan: TenantPlan.FREE, premiumOverride: override, isSuperadmin: false, hasConnectedByoFrontier: false }).entitled).toBe(true);
    expect(evaluatePremiumModelAccess({ effectivePlan: TenantPlan.FREE, premiumOverride: override, isSuperadmin: false, cardValidated: false }).entitled).toBe(true);
  });

  it('regression: a metered Free user is unchanged — no frontier access, premium needs a card', () => {
    const override = entitledPremiumOverride(free);
    expect(override).toBe(false);
    expect(evaluateFrontierAccess({ effectivePlan: TenantPlan.FREE, premiumOverride: override, isSuperadmin: false, hasConnectedByoFrontier: false }).entitled).toBe(false);
    expect(evaluatePremiumModelAccess({ effectivePlan: TenantPlan.FREE, premiumOverride: override, isSuperadmin: false, cardValidated: false }))
      .toMatchObject({ entitled: false, reason: 'card_required' });
  });

  it('the tenant\'s own premium grant and the unlimited override still count', () => {
    expect(entitledPremiumOverride({ ...free, premiumOverride: true })).toBe(true);
    expect(entitledPremiumOverride({ ...free, tenantUsageOverride: -1 })).toBe(true);
  });
});

describe('servedProduct — the label an answer is recorded under', () => {
  const access = { effectivePlan: 'free' as const, premiumOverride: false };
  const pool = completionPoolAccess(access, { apiBilled: false, unmetered: true });

  it('regression: a turn our funded pool served carries the pool product', () => {
    expect(servedProduct(access, pool, false)).toBe('builderforceLLMPro');
  });

  it('regression: a turn the tenant\'s OWN account served (BYO) keeps the plan product', () => {
    expect(servedProduct(access, pool, true)).toBe('builderforceLLM');
  });

  it('regression: an API-billed, non-exempt Free caller is labelled Pro for a pool answer and keeps the plan product for a BYO answer', () => {
    const metered = { effectivePlan: 'free' as const, premiumOverride: false, limitsExempt: false, tenantUsageOverride: null };
    const apiPool = completionPoolAccess(metered, { apiBilled: true, unmetered: isUnmeteredAccess(metered) });
    expect(servedProduct(metered, apiPool, false)).toBe('builderforceLLMPro');
    expect(servedProduct(metered, apiPool, true)).toBe('builderforceLLM');
  });

  it('a metered caller is the plan product either way', () => {
    expect(servedProduct(access, access, false)).toBe('builderforceLLM');
    expect(servedProduct(access, access, true)).toBe('builderforceLLM');
  });
});
