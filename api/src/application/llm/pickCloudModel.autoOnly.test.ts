import { describe, expect, it } from 'vitest';
import { codingModelsForPlan, pickCloudModel } from './LlmProxyService';
import { codingFallbackSurface } from './codingFallbackSurface';
import { cloudTierLadder } from '../runtime/costLoop/cloudTierLadder';
import { creditPolicy } from '../credits/creditPolicy';
import { cloudRunCreditRouting } from '../runtime/cloudAgent/runCreditRouting';

const FREE_CODERS = new Set(codingModelsForPlan('free'));
const NO_BYO = new Set<string>();

describe('model picking honours the credit policy (autoOnly)', () => {
  it('a paid plan WITH credits still reaches its premium coders (fixture sanity)', () => {
    const pool = codingModelsForPlan('pro');
    expect(pool.some((m) => !FREE_CODERS.has(m))).toBe(true);
    expect(pickCloudModel(undefined, 'pro', false, { autoOnly: false }).model).toBe(pickCloudModel(undefined, 'pro', false).model);
  });

  it('regression: a paid plan at zero balance never picks a premium coder', () => {
    const { autoOnly } = creditPolicy({ plan: 'pro', balance: 0, unmetered: false });
    expect(autoOnly).toBe(true);
    for (const plan of ['pro', 'teams'] as const) {
      const pick = pickCloudModel(undefined, plan, false, { autoOnly });
      expect(pick.strict).toBe(false);
      expect(FREE_CODERS.has(pick.model)).toBe(true);
      for (const m of pick.ranked ?? []) expect(FREE_CODERS.has(m)).toBe(true);
    }
  });

  it('regression: a comped (premiumOverride) tenant at zero balance never picks a premium coder', () => {
    const pick = pickCloudModel(undefined, 'free', true, { autoOnly: true });
    expect(FREE_CODERS.has(pick.model)).toBe(true);
  });

  it('regression: the fallback surface and the tier ladder stay on the free coders at zero balance', () => {
    const credit = cloudRunCreditRouting({ effectivePlan: 'pro', paidModelsAllowed: false });
    for (const m of codingFallbackSurface(NO_BYO, 'pro', false, credit).codingModels ?? []) expect(FREE_CODERS.has(m)).toBe(true);
    for (const m of cloudTierLadder(NO_BYO, 'pro', true, false, credit).candidates) expect(FREE_CODERS.has(m)).toBe(true);
  });

  it('a funded paid run keeps its premium coders on the surface and the ladder', () => {
    const credit = cloudRunCreditRouting({ effectivePlan: 'pro', paidModelsAllowed: true });
    expect((codingFallbackSurface(NO_BYO, 'pro', false, credit).codingModels ?? []).some((m) => !FREE_CODERS.has(m))).toBe(true);
    expect(cloudTierLadder(NO_BYO, 'pro', false, false, credit).candidates.some((m) => !FREE_CODERS.has(m))).toBe(true);
  });
});
