/**
 * Auto means the free vendor tiers only. `autoOnly` (the credit policy's route) pins the pool
 * to them whatever the plan or the comped premium override says.
 */
import { describe, expect, it } from 'vitest';
import { FREE_MODEL_POOL, FREE_VENDOR_CALL_TIMEOUT_MS, PRO_MODEL_POOL, PREMIUM_PRIORITY_POOL } from './modelPool';
import { codingModelsForPlan, modelPoolForPlan, resolveRouting } from './proxyPlanRouting';
import { creditPolicy } from '../credits/creditPolicy';

describe('resolveRouting — autoOnly', () => {
  it('regression: Free never overflows to paid models — the Free pool is the free pool, and autoOnly keeps it there', () => {
    expect(resolveRouting('free', false).modelPool).toBe(FREE_MODEL_POOL);
    expect(resolveRouting('free', false, { autoOnly: true }).modelPool).toBe(FREE_MODEL_POOL);
    // A comped override on a Free tenant with no credits is Auto, never the funded premium pool.
    expect(resolveRouting('free', true, { autoOnly: true }).modelPool).toBe(FREE_MODEL_POOL);
  });

  it('a paid plan with no credits (autoOnly) is routed to the free tiers with the free fail-fast timeout', () => {
    for (const plan of ['pro', 'teams'] as const) {
      expect(resolveRouting(plan, false, { autoOnly: true })).toMatchObject({
        modelPool: FREE_MODEL_POOL, vendorCallTimeoutMs: FREE_VENDOR_CALL_TIMEOUT_MS,
      });
    }
  });

  it('a funded paid plan keeps its pool, and a funded premium override its premium pool', () => {
    expect(resolveRouting('pro', false).modelPool).toBe(PRO_MODEL_POOL);
    expect(resolveRouting('pro', false, { autoOnly: false }).modelPool).toBe(PRO_MODEL_POOL);
    expect(resolveRouting('free', true).modelPool).toBe(PREMIUM_PRIORITY_POOL);
  });

  it('keeps the product name of the plan (a paid tenant at zero credits is still a Pro product)', () => {
    expect(resolveRouting('pro', false, { autoOnly: true }).productName).toBe('builderforceLLMPro');
    expect(resolveRouting('free', false, { autoOnly: true }).productName).toBe('builderforceLLM');
  });

  it('threads through the pool and coding-model projections', () => {
    expect(modelPoolForPlan('pro', false, { autoOnly: true })).toBe(FREE_MODEL_POOL);
    const funded = new Set(codingModelsForPlan('pro', false));
    const auto = codingModelsForPlan('pro', false, { autoOnly: true });
    const freeCoders = new Set(codingModelsForPlan('free', false));
    expect(auto.every((m) => freeCoders.has(m))).toBe(true);
    expect(auto.every((m) => funded.has(m))).toBe(true);
  });

  it('the credit policy is what sets it: Free and a zero-credit paid plan are Auto-only and overflow-closed', () => {
    for (const policy of [creditPolicy({ plan: 'free', balance: 500, unmetered: false }), creditPolicy({ plan: 'pro', balance: 0, unmetered: false })]) {
      expect(policy).toMatchObject({ autoOnly: true, disablePaidOverflow: true });
    }
    expect(creditPolicy({ plan: 'pro', balance: 5, unmetered: false })).toMatchObject({ autoOnly: false, disablePaidOverflow: false });
  });
});
