import { describe, expect, it } from 'vitest';
import { creditPolicy, gateAiCredits, holdCreditsFor } from './creditPolicy';

describe('creditPolicy', () => {
  it('a paid plan with credits may route to paid models', () => {
    const policy = creditPolicy({ plan: 'pro', balance: 10, unmetered: false });
    expect(policy).toMatchObject({ paidModelsAllowed: true, autoOnly: false, disablePaidOverflow: false });
  });

  it('regression: Free never overflows to paid models, whatever its balance', () => {
    const policy = creditPolicy({ plan: 'free', balance: 5_000, unmetered: false });
    expect(policy).toMatchObject({ paidModelsAllowed: false, autoOnly: true, disablePaidOverflow: true });
  });

  it('a paid plan at zero credits routes to Auto only and closes the paid backstop', () => {
    const policy = creditPolicy({ plan: 'teams', balance: 0, unmetered: false });
    expect(policy).toMatchObject({ paidModelsAllowed: false, autoOnly: true, disablePaidOverflow: true });
  });

  it('an unmetered account (superadmin) is never restricted', () => {
    expect(creditPolicy({ plan: 'free', balance: 0, unmetered: true })).toMatchObject({ paidModelsAllowed: true, autoOnly: false });
  });
});

describe('gateAiCredits', () => {
  const zero = creditPolicy({ plan: 'pro', balance: 0, unmetered: false });
  const funded = creditPolicy({ plan: 'pro', balance: 40, unmetered: false });

  it('zero balance blocks a pinned paid model with ai_credits_exhausted but not an unpinned (Auto) call', () => {
    expect(gateAiCredits(zero, { pinnedPaidModel: true, pinnedByoModel: false }, 0)).toMatchObject({
      code: 'ai_credits_exhausted', plan: 'pro', actions: expect.arrayContaining(['buy_credits']),
    });
    expect(gateAiCredits(zero, { pinnedPaidModel: false, pinnedByoModel: false }, 0)).toBeNull();
  });

  it('a funded paid plan may pin a paid model', () => {
    expect(gateAiCredits(funded, { pinnedPaidModel: true, pinnedByoModel: false }, 0)).toBeNull();
  });

  it('Free BYO needs the one-credit fee: refused at zero, allowed with credits', () => {
    const broke = creditPolicy({ plan: 'free', balance: 0, unmetered: false });
    const packed = creditPolicy({ plan: 'free', balance: 3, unmetered: false });
    expect(gateAiCredits(broke, { pinnedPaidModel: false, pinnedByoModel: true }, 1)).toMatchObject({ code: 'byo_fee_unfunded' });
    expect(gateAiCredits(packed, { pinnedPaidModel: false, pinnedByoModel: true }, 1)).toBeNull();
  });

  it('paid BYO has no fee, so a zero balance never blocks it', () => {
    expect(gateAiCredits(zero, { pinnedPaidModel: false, pinnedByoModel: true }, 0)).toBeNull();
  });

  it('an unmetered account is never refused', () => {
    const op = creditPolicy({ plan: 'free', balance: 0, unmetered: true });
    expect(gateAiCredits(op, { pinnedPaidModel: true, pinnedByoModel: false }, 1)).toBeNull();
  });
});

describe('holdCreditsFor', () => {
  it('prices the prompt plus the full max_tokens output, rounded up', () => {
    // 1000 prompt at 1e-6 + 2000 completion at 2e-6 = $0.005 -> 500 millicents -> ceil(500/300) = 2 credits
    expect(holdCreditsFor({ promptTokens: 1_000, maxTokens: 2_000, pricing: { prompt: 1e-6, completion: 2e-6 } })).toBe(2);
  });

  it('holds at least one credit, including when the model has no price', () => {
    expect(holdCreditsFor({ promptTokens: 10, maxTokens: 10, pricing: undefined })).toBe(1);
  });
});
