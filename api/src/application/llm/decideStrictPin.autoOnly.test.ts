import { describe, expect, it } from 'vitest';
import { codingModelsForPlan, pickCloudModel } from './LlmProxyService';
import { decideStrictPin } from './decideStrictPin';
import { pinsPaidModel } from '../credits/paidPin';

const FREE_CODERS = new Set(codingModelsForPlan('free'));
/** An in-pool PAID coder a Pro plan reaches without a premium selection. */
const PAID_CODER = codingModelsForPlan('pro').find((m) => !FREE_CODERS.has(m) && pinsPaidModel(m, { premiumSelected: false, pinnedByoModel: false }))!;
const FREE_CODER = [...FREE_CODERS][0]!;

const tenant = (over: Partial<Parameters<typeof decideStrictPin>[1]['tenant']> = {}) => ({
  effectivePlan: 'pro' as const, premiumOverride: false, premiumEntitled: false, isSuperadmin: false,
  byoVendors: [] as string[], registeredModels: [] as string[], ...over,
});

describe('decideStrictPin honours the credit policy', () => {
  it('fixture: a funded paid plan hard-pins its in-pool paid coder', () => {
    expect(PAID_CODER).toBeDefined();
    expect(decideStrictPin(PAID_CODER, { tenant: tenant(), evermind: {} })).toBe(PAID_CODER);
  });

  it('regression: a paid plan at zero credits (autoOnly) does not hard-pin an in-pool paid coder', () => {
    expect(decideStrictPin(PAID_CODER, { tenant: tenant({ autoOnly: true }), evermind: {} })).toBeUndefined();
    const pick = pickCloudModel(PAID_CODER, 'pro', false, { autoOnly: true });
    expect(pick.strict).toBe(false);
    expect(FREE_CODERS.has(pick.model)).toBe(true);
  });

  it('regression: a comped tenant at zero credits does not hard-pin it either', () => {
    expect(decideStrictPin(PAID_CODER, { tenant: tenant({ effectivePlan: 'free', premiumOverride: true, autoOnly: true }), evermind: {} })).toBeUndefined();
  });

  it('a FREE-tier pin is still honoured under autoOnly — only paid pins are refused', () => {
    expect(pinsPaidModel(FREE_CODER, { premiumSelected: false, pinnedByoModel: false })).toBe(false);
    expect(decideStrictPin(FREE_CODER, { tenant: tenant({ autoOnly: true }), evermind: {} })).toBe(FREE_CODER);
  });
});
