import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Context } from 'hono';
import type { HonoEnv } from '../../../env';
import type { ChatCompletionRequest } from '../../../application/llm/LlmProxyService';
import type { TenantAccess } from './access';

const reported: Array<{ error: unknown; ctx: { operation: string } }> = [];
vi.mock('../../../application/observability/caughtErrorReporter', () => ({
  reportCaughtError: (error: unknown, ctx: { operation: string }) => { reported.push({ error, ctx }); },
}));

import {
  gateCredits,
  holdCreditsForCall,
  releaseHoldInBackground,
  type CreditGateDeps,
} from './creditGate';
import { pinsPaidModel } from '../../../application/credits/paidPin';

const PAID_PIN = 'anthropic/claude-sonnet-5.5';
const access = (over: Partial<TenantAccess> = {}) => ({
  tenantId: 7, effectivePlan: 'pro', isSuperadmin: false, limitsExempt: false, tenantUsageOverride: null, ...over,
}) as unknown as TenantAccess;
const request = (over: Partial<{ pinnedModel: string; premiumSelected: boolean; byoVendors: ReadonlySet<string> }> = {}) =>
  ({ pinnedModel: '', premiumSelected: false, byoVendors: new Set<string>(), ...over });

function deps(over: Partial<CreditGateDeps> = {}, balance = 0): CreditGateDeps {
  return {
    balance: vi.fn(async () => balance),
    admitAuto: vi.fn(async () => ({ allowed: true, used: 1, limit: 100 })),
    pricing: vi.fn(async () => ({ prompt: 3e-6, completion: 15e-6 })),
    placeHold: vi.fn(async () => ({ ok: true as const, holdId: 'hold-1', held: 1 })),
    releaseHold: vi.fn(async () => true),
    ...over,
  };
}

const bodyJson = async (res: Response) => (await res.json()) as Record<string, unknown>;

beforeEach(() => { reported.length = 0; });

describe('pinsPaidModel', () => {
  it('a premium selection and a routable non-free-tier id are paid pins', () => {
    expect(pinsPaidModel('x', { premiumSelected: true, pinnedByoModel: false })).toBe(true);
    expect(pinsPaidModel(PAID_PIN, { premiumSelected: false, pinnedByoModel: false })).toBe(true);
  });

  it('no pin, an unroutable hint ("auto") and a BYO pin are not paid pins', () => {
    expect(pinsPaidModel('', { premiumSelected: false, pinnedByoModel: false })).toBe(false);
    expect(pinsPaidModel('auto', { premiumSelected: false, pinnedByoModel: false })).toBe(false);
    expect(pinsPaidModel(PAID_PIN, { premiumSelected: true, pinnedByoModel: true })).toBe(false);
  });
});

describe('gateCredits', () => {
  it('forces a funded, exempt tenant through free quota without a credit hold', async () => {
    const d = deps({}, 100);
    const account = access({ limitsExempt: true });
    const gate = await gateCredits(account, { ...request(), freeOnly: true }, d);
    if ('blocked' in gate) throw new Error('unexpected refusal');
    expect(gate.policy).toMatchObject({ autoOnly: true, disablePaidOverflow: true, paidModelsAllowed: false, unmetered: false });
    expect(d.balance).not.toHaveBeenCalled();
    expect(d.admitAuto).toHaveBeenCalledWith(7, 'pro');
    const hold = await holdCreditsForCall(account, { messages: [] }, { ...gate, pinnedModel: '' }, d);
    expect(hold).toEqual({ creditHoldId: null });
    expect(d.placeHold).not.toHaveBeenCalled();
  });

  it('fails closed on free-only requests when quota is unavailable or unbound', async () => {
    for (const admitAuto of [async () => { throw new Error('offline'); }, async () => ({ allowed: true, used: 0, limit: 0 })]) {
      const gate = await gateCredits(access(), { ...request(), freeOnly: true }, deps({ admitAuto }));
      expect(gate).toMatchObject({ blocked: { status: 503 } });
    }
  });

  it('regression: zero balance blocks a pinned paid model with 402 ai_credits_exhausted', async () => {
    const res = await gateCredits(access(), request({ pinnedModel: PAID_PIN }), deps({}, 0));
    expect('blocked' in res).toBe(true);
    const blocked = (res as { blocked: Response }).blocked;
    expect(blocked.status).toBe(402);
    expect(await bodyJson(blocked)).toMatchObject({ code: 'ai_credits_exhausted', error: 'ai_credits_exhausted', plan: 'pro', unit: 'credits' });
  });

  it('regression: zero balance still routes an unpinned call — as Auto (free tiers only, no paid overflow)', async () => {
    const res = await gateCredits(access(), request(), deps({}, 0));
    expect('blocked' in res).toBe(false);
    expect((res as { policy: unknown }).policy).toMatchObject({ autoOnly: true, disablePaidOverflow: true, paidModelsAllowed: false });
  });

  it('with credits a paid plan may pin a paid model and routes beyond Auto', async () => {
    const res = await gateCredits(access(), request({ pinnedModel: PAID_PIN }), deps({}, 25));
    expect(res).toMatchObject({ policy: { autoOnly: false, disablePaidOverflow: false, paidModelsAllowed: true }, pinnedPaidModel: true });
  });

  it('regression: Free never gets a paid route, whatever the balance (no overflow to paid models)', async () => {
    const res = await gateCredits(access({ effectivePlan: 'free' } as never), request(), deps({}, 10_000));
    expect(res).toMatchObject({ policy: { autoOnly: true, disablePaidOverflow: true } });
    const pinned = await gateCredits(access({ effectivePlan: 'free' } as never), request({ pinnedModel: PAID_PIN }), deps({}, 10_000));
    expect((pinned as { blocked: Response }).blocked.status).toBe(402);
  });

  it('a usage-limits-exempt caller / unlimited override is unmetered: never gated, no balance read', async () => {
    const d = deps({}, 0);
    const res = await gateCredits(access({ limitsExempt: true }), request({ pinnedModel: PAID_PIN }), d);
    expect(res).toMatchObject({ policy: { unmetered: true, paidModelsAllowed: true, autoOnly: false } });
    expect(d.balance).not.toHaveBeenCalled();
    const override = await gateCredits(access({ tenantUsageOverride: -1 } as never), request({ pinnedModel: PAID_PIN }), deps({}, 0));
    expect('blocked' in override).toBe(false);
  });

  it('regression: a Free-plan BYO call with no credit for the fee is the 402 byo_fee_unfunded', async () => {
    const res = await gateCredits(
      access({ effectivePlan: 'free' } as never),
      request({ pinnedModel: 'direct/openai/gpt-5', byoVendors: new Set(['openai']) }),
      deps({}, 0),
    );
    const blocked = (res as { blocked: Response }).blocked;
    expect(blocked.status).toBe(402);
    expect(await bodyJson(blocked)).toMatchObject({ code: 'byo_fee_unfunded' });
  });

  it('a paid plan pays no BYO fee, and a funded Free BYO call passes', async () => {
    const pro = await gateCredits(access(), request({ pinnedModel: 'direct/openai/gpt-5', byoVendors: new Set(['openai']) }), deps({}, 0));
    expect('blocked' in pro).toBe(false);
    const funded = await gateCredits(access({ effectivePlan: 'free' } as never), request({ pinnedModel: 'direct/openai/gpt-5', byoVendors: new Set(['openai']) }), deps({}, 5));
    expect('blocked' in funded).toBe(false);
  });

  it('regression: Auto with its window used up is the 402 auto_window_exhausted with the reset time', async () => {
    const d = deps({ admitAuto: vi.fn(async () => ({ allowed: false, used: 100, limit: 100, resetsAt: '2026-12-06T17:00:00.000Z' })) }, 0);
    const res = await gateCredits(access({ effectivePlan: 'free' } as never), request(), d);
    const blocked = (res as { blocked: Response }).blocked;
    expect(blocked.status).toBe(402);
    expect(await bodyJson(blocked)).toMatchObject({ code: 'auto_window_exhausted', unit: 'requests', used: 100, limit: 100, resetsAt: '2026-12-06T17:00:00.000Z' });
  });

  it('consults the Auto window only for a call that can be served by Auto', async () => {
    const funded = deps({}, 25);
    await gateCredits(access(), request(), funded);
    expect(funded.admitAuto).not.toHaveBeenCalled();
    const auto = deps({}, 0);
    await gateCredits(access(), request(), auto);
    expect(auto.admitAuto).toHaveBeenCalledWith(7, 'pro');
    const byo = deps({}, 0);
    await gateCredits(access(), request({ pinnedModel: 'direct/openai/gpt-5', byoVendors: new Set(['openai']) }), byo);
    expect(byo.admitAuto).not.toHaveBeenCalled();
  });

  it('an unreadable wallet fails open for a paid plan and is reported', async () => {
    const boom = new Error('wallet down');
    const res = await gateCredits(access(), request({ pinnedModel: PAID_PIN }), deps({ balance: vi.fn(async () => { throw boom; }) }));
    expect('blocked' in res).toBe(false);
    expect(reported).toEqual([{ error: boom, ctx: expect.objectContaining({ operation: 'gateCredits.balance' }) }]);
  });

  it('an Auto window outage admits the call and is reported', async () => {
    const boom = new Error('do down');
    const res = await gateCredits(access(), request(), deps({ admitAuto: vi.fn(async () => { throw boom; }) }, 0));
    expect('blocked' in res).toBe(false);
    expect(reported.map((r) => r.ctx.operation)).toEqual(['gateCredits.autoWindow']);
  });
});

describe('holdCreditsForCall', () => {
  const body = { model: PAID_PIN, messages: [{ role: 'user', content: 'hello there' }], max_tokens: 1_000 } as ChatCompletionRequest;
  const passed = (over: Record<string, unknown> = {}) => ({
    policy: { plan: 'pro', balance: 25, unmetered: false, paidModelsAllowed: true, autoOnly: false, disablePaidOverflow: false },
    pinnedByoModel: false, pinnedPaidModel: true, pinnedModel: PAID_PIN, ...over,
  }) as never;

  it('sizes a pinned paid call from the model price, the estimated prompt and max_tokens', async () => {
    const d = deps();
    const res = await holdCreditsForCall(access(), body, passed(), d);
    expect(res).toEqual({ creditHoldId: 'hold-1' });
    expect(d.pricing).toHaveBeenCalledWith(PAID_PIN, expect.objectContaining({ promptTokens: expect.any(Number) }));
    const placed = (d.placeHold as ReturnType<typeof vi.fn>).mock.calls[0]![0] as { tenantId: number; credits: number };
    expect(placed.tenantId).toBe(7);
    // 1,000 output tokens at the stated list rate is well above the one-credit floor.
    expect(placed.credits).toBeGreaterThan(1);
  });

  it('an unpinned paid-plan call (the router chooses the model) holds the one-credit minimum', async () => {
    const d = deps();
    await holdCreditsForCall(access(), body, passed({ pinnedPaidModel: false }), d);
    expect(d.pricing).not.toHaveBeenCalled();
    expect(d.placeHold).toHaveBeenCalledWith({ tenantId: 7, credits: 1 });
  });

  it('Auto, BYO-pinned and unmetered calls hold nothing', async () => {
    const d = deps();
    const auto = { plan: 'pro', balance: 0, unmetered: false, paidModelsAllowed: false, autoOnly: true, disablePaidOverflow: true };
    expect(await holdCreditsForCall(access(), body, passed({ policy: auto }), d)).toEqual({ creditHoldId: null });
    expect(await holdCreditsForCall(access(), body, passed({ pinnedByoModel: true }), d)).toEqual({ creditHoldId: null });
    const unmetered = { ...auto, unmetered: true, paidModelsAllowed: true, autoOnly: false };
    expect(await holdCreditsForCall(access(), body, passed({ policy: unmetered }), d)).toEqual({ creditHoldId: null });
    expect(d.placeHold).not.toHaveBeenCalled();
  });

  it('a balance that cannot cover the maximum is the 402 ai_credits_exhausted', async () => {
    const d = deps({ placeHold: vi.fn(async () => ({ ok: false as const, balance: 3, required: 90 })) });
    const res = await holdCreditsForCall(access(), body, passed(), d);
    const blocked = (res as { blocked: Response }).blocked;
    expect(blocked.status).toBe(402);
    expect(await bodyJson(blocked)).toMatchObject({ code: 'ai_credits_exhausted', limit: 3 });
  });

  it('a wallet that cannot be written runs the call without a hold and reports it', async () => {
    const boom = new Error('ledger down');
    const d = deps({ placeHold: vi.fn(async () => { throw boom; }) });
    expect(await holdCreditsForCall(access(), body, passed(), d)).toEqual({ creditHoldId: null });
    expect(reported[0]).toMatchObject({ error: boom, ctx: { operation: 'holdCreditsForCall' } });
  });
});

describe('releaseHoldInBackground', () => {
  const ctxWith = (waits: Promise<unknown>[]) =>
    ({ executionCtx: { waitUntil: (p: Promise<unknown>) => waits.push(p) } }) as unknown as Context<HonoEnv>;

  it('regression: a failed call gives its hold back, off the response path', async () => {
    const waits: Promise<unknown>[] = [];
    const d = deps();
    releaseHoldInBackground(ctxWith(waits), 7, 'hold-1', d);
    await Promise.all(waits);
    expect(d.releaseHold).toHaveBeenCalledWith(7, 'hold-1');
  });

  it('is a no-op without a hold, and reports (never throws) a failed release', async () => {
    const waits: Promise<unknown>[] = [];
    const none = deps();
    releaseHoldInBackground(ctxWith(waits), 7, null, none);
    expect(none.releaseHold).not.toHaveBeenCalled();

    const boom = new Error('release failed');
    releaseHoldInBackground(ctxWith(waits), 7, 'hold-2', deps({ releaseHold: vi.fn(async () => { throw boom; }) }));
    await Promise.all(waits);
    expect(reported[0]).toMatchObject({ error: boom, ctx: { operation: 'releaseHoldInBackground' } });
  });
});
