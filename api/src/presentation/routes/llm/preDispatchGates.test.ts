import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Context } from 'hono';
import type { HonoEnv } from '../../../env';
import type { ChatCompletionRequest } from '../../../application/llm/LlmProxyService';
import { getLimits } from '../../../domain/tenant/PlanLimits';
import { toTenantPlan } from '../../../application/tenant/featureEntitlements';
import type { TenantAccess } from './access';

const order: string[] = [];
const mocks = vi.hoisted(() => ({
  strict: vi.fn(),
  premium: vi.fn(),
  replay: vi.fn(),
  caps: vi.fn(),
}));

vi.mock('./chatCompletionGates', () => ({
  gateStrictPin: (...a: unknown[]) => { order.push('strict'); return mocks.strict(...a); },
  gatePremiumSelection: async (...a: unknown[]) => { order.push('premium'); return mocks.premium(...a); },
  replayIdempotentRequest: async (...a: unknown[]) => { order.push('replay'); return mocks.replay(...a); },
}));
vi.mock('./gatewayGuards', () => ({
  enforceTokenCaps: async (...a: unknown[]) => { order.push('caps'); return mocks.caps(...a); },
}));
// The credit gate has its own suite (`creditGate.test.ts`, `preDispatchGates.credit.test.ts`).
vi.mock('./creditGate', () => ({
  creditGateDeps: () => ({}),
  gateCredits: async () => ({
    policy: { plan: 'free', balance: 0, unmetered: false, paidModelsAllowed: false, autoOnly: true, disablePaidOverflow: true },
    pinnedByoModel: false, pinnedPaidModel: false,
  }),
  holdCreditsForCall: async () => ({ creditHoldId: null }),
}));

import { clampMaxTokens, readIdempotencyKey, runPreDispatchGates, storeIdempotentResponse, type PreDispatchPassed } from './preDispatchGates';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const ctx = (headers: Record<string, string> = {}) => ({
  env: {},
  req: { method: 'POST', path: '/llm/v1/messages', header: (n: string) => headers[n.toLowerCase()] },
  json: (b: unknown, s?: number) => json(b, s),
}) as unknown as Context<HonoEnv>;
const access = (over: Partial<TenantAccess> = {}) => ({
  tenantId: 1, effectivePlan: 'free', premiumOverride: false, isSuperadmin: false, limitsExempt: false, tenantUsageOverride: null, ...over,
}) as unknown as TenantAccess;
const FREE_CEILING = getLimits(toTenantPlan('free')).maxTokensPerRequest;
const run = (c: Context<HonoEnv>, a: TenantAccess, body: ChatCompletionRequest, idempotencyKey: string | null = null) =>
  runPreDispatchGates(c, a, body, { byoVendors: new Set(), idempotencyKey });

beforeEach(() => {
  order.length = 0;
  mocks.strict.mockReset().mockReturnValue(null);
  mocks.premium.mockReset().mockResolvedValue({ premiumSelected: false, pinnedModel: 'm' });
  mocks.replay.mockReset().mockResolvedValue(null);
  mocks.caps.mockReset().mockResolvedValue({ dailyUsed: 0 });
});

describe('runPreDispatchGates', () => {
  it('runs strict pin, premium, caps, replay in the one order, then clamps', async () => {
    const body = { model: 'm', messages: [], max_tokens: FREE_CEILING + 1000 } as ChatCompletionRequest;
    const res = await run(ctx(), access(), body, 'key-1');
    expect('blocked' in res).toBe(false);
    expect(order).toEqual(['strict', 'premium', 'caps', 'replay']);
    expect(body.max_tokens).toBe(FREE_CEILING);
  });

  it('a strict-pin refusal stops everything after it', async () => {
    const refusal = json({ code: 'strict_pin_not_allowed' }, 402);
    mocks.strict.mockReturnValue(refusal);
    const res = await run(ctx(), access(), { model: 'm', messages: [] } as ChatCompletionRequest);
    expect(res).toEqual({ blocked: refusal });
    expect(order).toEqual(['strict']);
  });

  it('a premium-gate refusal stops before the caps', async () => {
    const blocked = json({ code: 'premium_model_requires_card' }, 402);
    mocks.premium.mockResolvedValue({ blocked });
    expect(await run(ctx(), access(), { model: 'm', messages: [] } as ChatCompletionRequest)).toEqual({ blocked });
    expect(order).toEqual(['strict', 'premium']);
  });

  it('a token-cap refusal stops before the replay guard', async () => {
    const blocked = json({ code: 'daily_token_limit_reached' }, 402);
    mocks.caps.mockResolvedValue({ blocked });
    expect(await run(ctx(), access(), { model: 'm', messages: [] } as ChatCompletionRequest, 'k')).toEqual({ blocked });
    expect(order).toEqual(['strict', 'premium', 'caps']);
  });

  it('returns the idempotent replay / 409 as the refusal and does not clamp', async () => {
    const replayed = json({ code: 'idempotent_replay' }, 409);
    mocks.replay.mockResolvedValue(replayed);
    const body = { model: 'm', messages: [], max_tokens: FREE_CEILING + 1 } as ChatCompletionRequest;
    expect(await run(ctx(), access(), body, 'k')).toEqual({ blocked: replayed });
    expect(body.max_tokens).toBe(FREE_CEILING + 1);
  });

  it('skips the replay guard when the request carries no Idempotency-Key', async () => {
    await run(ctx(), access(), { model: 'm', messages: [] } as ChatCompletionRequest);
    expect(order).not.toContain('replay');
  });

  it('hands the handler the premium verdict, the cap usage and the idempotency store', async () => {
    mocks.premium.mockResolvedValue({ premiumSelected: true, pinnedModel: 'openai/o1-pro' });
    const res = await run(ctx(), access(), { model: 'openai/o1-pro', messages: [] } as ChatCompletionRequest);
    expect(res).toMatchObject({ premiumSelected: true, pinnedModel: 'openai/o1-pro', caps: { dailyUsed: 0 } });
    expect((res as { idempotencyFingerprint: string }).idempotencyFingerprint).toContain('/llm/v1/messages');
  });
});

describe('clampMaxTokens', () => {
  it('clamps down to the plan ceiling and leaves an in-range value alone', () => {
    const over = { max_tokens: FREE_CEILING * 2 };
    clampMaxTokens(access(), over);
    expect(over.max_tokens).toBe(FREE_CEILING);
    const within = { max_tokens: 10 };
    clampMaxTokens(access(), within);
    expect(within.max_tokens).toBe(10);
  });

  it('exempts usage-limits-exempt callers and unlimited daily-limit overrides', () => {
    const a = { max_tokens: FREE_CEILING * 2 };
    clampMaxTokens(access({ limitsExempt: true }), a);
    expect(a.max_tokens).toBe(FREE_CEILING * 2);
    // A superadmin whose limits the admin ENFORCES is clamped like anyone.
    const enforced = { max_tokens: FREE_CEILING * 2 };
    clampMaxTokens(access({ isSuperadmin: true, limitsExempt: false }), enforced);
    expect(enforced.max_tokens).toBe(FREE_CEILING);
    const b = { max_tokens: FREE_CEILING * 2 };
    clampMaxTokens(access({ tenantUsageOverride: -1 }), b);
    expect(b.max_tokens).toBe(FREE_CEILING * 2);
  });
});

describe('storeIdempotentResponse', () => {
  const gatesWith = (put: ReturnType<typeof vi.fn>) =>
    ({ idempotencyStore: { get: async () => null, put }, idempotencyFingerprint: 'fp' }) as unknown as PreDispatchPassed;
  const withWait = (waits: Promise<unknown>[]) =>
    ({ ...ctx(), executionCtx: { waitUntil: (p: Promise<unknown>) => waits.push(p) } }) as unknown as Context<HonoEnv>;

  it('regression: stores a successful body under the key + fingerprint so a retry replays it', async () => {
    const put = vi.fn().mockResolvedValue(undefined);
    const waits: Promise<unknown>[] = [];
    storeIdempotentResponse(withWait(waits), access(), gatesWith(put), 'k', 200, '{"ok":1}');
    await Promise.all(waits);
    expect(put).toHaveBeenCalledWith(1, 'k', { fingerprint: 'fp', status: 200, body: '{"ok":1}', contentType: 'application/json' });
  });

  it('stores nothing without a key or for a non-storable status', () => {
    const put = vi.fn();
    storeIdempotentResponse(withWait([]), access(), gatesWith(put), null, 200, '{}');
    storeIdempotentResponse(withWait([]), access(), gatesWith(put), 'k', 502, '{}');
    expect(put).not.toHaveBeenCalled();
  });
});

describe('readIdempotencyKey', () => {
  it('returns the key, null when absent, and a 400 refusal when malformed', async () => {
    expect(readIdempotencyKey(ctx({ 'idempotency-key': 'abc-123' }))).toEqual({ idempotencyKey: 'abc-123' });
    expect(readIdempotencyKey(ctx())).toEqual({ idempotencyKey: null });
    const bad = readIdempotencyKey(ctx({ 'idempotency-key': 'has space' }));
    expect('blocked' in bad).toBe(true);
    const res = (bad as { blocked: Response }).blocked;
    expect(res.status).toBe(400);
    expect(((await res.json()) as { code: string }).code).toBe('idempotency_key_invalid');
  });
});
