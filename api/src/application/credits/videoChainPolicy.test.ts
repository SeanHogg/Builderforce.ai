import { describe, expect, it } from 'vitest';
import { resolveVideoChain } from './videoChainPolicy';
import { creditPolicy } from './creditPolicy';
import { videoModelChainForPlan } from '../llm/videoVendors/registry';
import { planLimitRefusal } from '../../presentation/middleware/planLimitRefusal';

const PAID_ONLY = videoModelChainForPlan(true).find((m) => !videoModelChainForPlan(false).includes(m)) as string;
const paidAccess = { effectivePlan: 'pro' as const, premiumOverride: false };
const freeAccess = { effectivePlan: 'free' as const, premiumOverride: false };
const policy = (plan: 'free' | 'pro', balance: number) => creditPolicy({ plan, balance, unmetered: false });

describe('resolveVideoChain', () => {
  it('a paid plan with credits walks the quality chain and bills the paid product', () => {
    const decision = resolveVideoChain(policy('pro', 10), paidAccess, undefined);
    expect(decision).toMatchObject({ refusal: null, paid: true });
    expect(decision.chain).toEqual(videoModelChainForPlan(true));
  });

  it('regression: a paid plan at zero credits is served the free chain only', () => {
    const decision = resolveVideoChain(policy('pro', 0), paidAccess, undefined);
    expect(decision).toMatchObject({ refusal: null, paid: false });
    expect(decision.chain).toEqual(videoModelChainForPlan(false));
  });

  it('Free is the free chain, and a named paid model does not lift it', () => {
    const decision = resolveVideoChain(policy('free', 0), freeAccess, undefined);
    expect(decision.chain).toEqual(videoModelChainForPlan(false));
  });

  it('a hint inside the chain is walked first', () => {
    const free = videoModelChainForPlan(false);
    const hint = free[free.length - 1]!;
    expect(resolveVideoChain(policy('free', 0), freeAccess, hint).chain[0]).toBe(hint);
  });

  it('regression: refusals are 402 not 429 (a pinned paid-only model with no credits)', async () => {
    expect(PAID_ONLY).toBeTruthy();
    const { refusal } = resolveVideoChain(policy('pro', 0), paidAccess, PAID_ONLY);
    expect(refusal).toMatchObject({ code: 'ai_credits_exhausted', plan: 'pro' });
    const response = planLimitRefusal({ json: (body: unknown, status: number) => new Response(JSON.stringify(body), { status }) } as never, refusal!);
    expect(response.status).toBe(402);
    expect(await response.json()).toMatchObject({ code: 'ai_credits_exhausted', error: 'ai_credits_exhausted' });
  });

  it('the same pin with credits is not refused', () => {
    expect(resolveVideoChain(policy('pro', 50), paidAccess, PAID_ONLY).refusal).toBeNull();
  });
});
