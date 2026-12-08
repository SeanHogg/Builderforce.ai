import { describe, expect, it, vi } from 'vitest';
import type { Context } from 'hono';
import type { HonoEnv } from '../../../env';
import type { ChatCompletionRequest } from '../../../application/llm/LlmProxyService';
import { apiRoutePolicy, gateApiWallet, isApiBilled, releaseApiHoldInBackground, type ApiGateDeps } from './apiWalletGate';
import type { TenantAccess } from './access';

const c = {
  json: (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }),
  req: { query: () => undefined },
  env: { APP_URL: 'https://app.example.com/,https://other.example.com' },
} as unknown as Context<HonoEnv>;

const access = (over: Record<string, unknown> = {}): TenantAccess => ({
  tenantId: 9, effectivePlan: 'free', isSuperadmin: false, limitsExempt: false, tenantUsageOverride: null,
  apiKey: { keyId: 'k1', defaultBaseline: null, monthlyBudgetCents: null, rpm: null },
  ...over,
}) as unknown as TenantAccess;

const deps = (over: Partial<ApiGateDeps> = {}): ApiGateDeps => ({
  placeHold: vi.fn().mockResolvedValue({ ok: true, holdId: 'hold-1', held: 12 }),
  releaseHold: vi.fn().mockResolvedValue(true),
  peekRequestNumber: vi.fn().mockResolvedValue(1),
  countRequest: vi.fn().mockResolvedValue(1),
  keySpentCents: vi.fn().mockResolvedValue(0),
  // $0.0000010 per prompt token, $0.0000010 per output token: 1,000 tokens each => 0.2 cents
  pricing: vi.fn().mockResolvedValue({ prompt: 0.000001, completion: 0.000001 }),
  freeModelWindow: vi.fn().mockResolvedValue({ allowed: true, current: 1, limit: 60, resetAt: new Date().toISOString(), retryAfterSeconds: 1 }),
  ...over,
});

const body = (over: Record<string, unknown> = {}): ChatCompletionRequest =>
  ({ messages: [{ role: 'user', content: 'hi' }], max_tokens: 1000, ...over }) as ChatCompletionRequest;

const refusalOf = async (res: Response) => ({ status: res.status, json: await res.json() as Record<string, unknown> });

describe('isApiBilled', () => {
  it('is true only for a metered API key; in-app credentials and exempt callers stay on credits', () => {
    expect(isApiBilled(access())).toBe(true);
    expect(isApiBilled(access({ apiKey: null }))).toBe(false);
    expect(isApiBilled(access({ apiKey: undefined }))).toBe(false);
    expect(isApiBilled(access({ limitsExempt: true }))).toBe(false);
    // Superadmin AUTHORITY alone (limits enforced by the admin) is metered like anyone.
    expect(isApiBilled(access({ isSuperadmin: true }))).toBe(true);
  });
});

describe('gateApiWallet', () => {
  it('holds the call maximum and returns the hold, the volume ordinal and a funded route', async () => {
    const d = deps();
    const out = await gateApiWallet(c, access(), body({ model: 'openai/gpt-4.1' }), { byoVendors: new Set() }, d);
    if ('blocked' in out) throw new Error('unexpected refusal');
    expect(d.placeHold).toHaveBeenCalledWith({ tenantId: 9, cents: expect.any(Number) });
    expect(out.apiCall).toMatchObject({ keyId: 'k1', holdId: 'hold-1', requestNumber: 1, baselineModel: null });
    expect(out.policy).toEqual(apiRoutePolicy('free'));
    expect(out.policy.autoOnly).toBe(false);
  });

  it('regression: a zero balance is refused with 402 api_balance_exhausted and a top-up action', async () => {
    const d = deps({ placeHold: vi.fn().mockResolvedValue({ ok: false, balance: 0, required: 12 }) });
    const out = await gateApiWallet(c, access(), body({ model: 'openai/gpt-4.1' }), { byoVendors: new Set() }, d);
    if (!('blocked' in out)) throw new Error('expected a refusal');
    const { status, json } = await refusalOf(out.blocked);
    expect(status).toBe(402);
    expect(json).toMatchObject({ code: 'api_balance_exhausted', error: 'api_balance_exhausted', actions: ['top_up_api'] });
    // regression: a non-browser client gets the door as a link, on the canonical app origin.
    expect(json.topUpUrl).toBe('https://app.example.com/settings/api-keys');
    expect(d.countRequest).not.toHaveBeenCalled();
  });

  it('regression: a key over its monthly budget is refused with 402 api_key_budget_exceeded before any hold', async () => {
    const d = deps({ keySpentCents: vi.fn().mockResolvedValue(1_000) });
    const a = access({ apiKey: { keyId: 'k1', defaultBaseline: null, monthlyBudgetCents: 1_000, rpm: null } });
    const out = await gateApiWallet(c, a, body({ model: 'openai/gpt-4.1' }), { byoVendors: new Set() }, d);
    if (!('blocked' in out)) throw new Error('expected a refusal');
    const { status, json } = await refusalOf(out.blocked);
    expect(status).toBe(402);
    expect(json).toMatchObject({ code: 'api_key_budget_exceeded', used: 1_000, limit: 1_000 });
    expect(json.resetsAt).toEqual(expect.any(String));
    expect(d.placeHold).not.toHaveBeenCalled();
  });

  it('builderforce/auto: the model is dropped so the router chooses, and the baseline is resolved', async () => {
    const d = deps();
    const b = body({ model: 'builderforce/auto', baseline: 'anthropic/claude-opus-5.5' });
    const out = await gateApiWallet(c, access(), b, { byoVendors: new Set() }, d);
    if ('blocked' in out) throw new Error('unexpected refusal');
    expect((b as Record<string, unknown>).model).toBeUndefined();
    expect((b as Record<string, unknown>).baseline).toBeUndefined();
    expect(out.apiCall.baselineModel).toBe('anthropic/claude-opus-5.5');
  });

  it('the key default baseline applies when the request names none', async () => {
    const a = access({ apiKey: { keyId: 'k1', defaultBaseline: 'openai/gpt-4.1', monthlyBudgetCents: null, rpm: null } });
    const out = await gateApiWallet(c, a, body({ model: 'builderforce/auto' }), { byoVendors: new Set() }, deps());
    if ('blocked' in out) throw new Error('unexpected refusal');
    expect(out.apiCall.baselineModel).toBe('openai/gpt-4.1');
  });

  it('a malformed baseline is a 400, an unpriced requested baseline is a 400', async () => {
    const bad = await gateApiWallet(c, access(), body({ model: 'builderforce/auto', baseline: 'not a model' }), { byoVendors: new Set() }, deps());
    if (!('blocked' in bad)) throw new Error('expected a refusal');
    expect((await refusalOf(bad.blocked)).json).toMatchObject({ code: 'baseline_invalid' });

    const d = deps({ pricing: vi.fn().mockResolvedValue(undefined) });
    const unpriced = await gateApiWallet(c, access(), body({ model: 'builderforce/auto', baseline: 'x/unknown' }), { byoVendors: new Set() }, d);
    if (!('blocked' in unpriced)) throw new Error('expected a refusal');
    expect((await refusalOf(unpriced.blocked)).json).toMatchObject({ code: 'baseline_unpriced' });
  });

  it('strict pins exactly the named model, with no plan entitlement (the wallet pays)', async () => {
    const b = body({ model: 'openai/gpt-4.1', strict: true });
    const out = await gateApiWallet(c, access(), b, { byoVendors: new Set() }, deps());
    if ('blocked' in out) throw new Error('unexpected refusal');
    expect(b.modelStrict).toBe(true);
  });

  it('regression: an unreadable wallet fails closed with 503, never an unfunded call', async () => {
    const d = deps({ placeHold: vi.fn().mockRejectedValue(new Error('ledger down')) });
    const out = await gateApiWallet(c, access(), body({ model: 'openai/gpt-4.1' }), { byoVendors: new Set() }, d);
    if (!('blocked' in out)) throw new Error('expected a refusal');
    expect((await refusalOf(out.blocked)).status).toBe(503);
  });
});

describe('gateApiWallet — free-model default key rate', () => {
  const header = vi.fn();
  const cc = { ...c, header } as unknown as Context<HonoEnv>;

  it('regression: a free model on a key with no rpm is counted against the published default', async () => {
    const d = deps();
    await gateApiWallet(c, access(), body({ model: 'x/y:free' }), { byoVendors: new Set() }, d);
    expect(d.freeModelWindow).toHaveBeenCalledWith('k1', 60);
  });

  it('regression: past the default the call is a 429 and no hold is placed', async () => {
    const verdict = { allowed: false, current: 61, limit: 60, resetAt: new Date().toISOString(), retryAfterSeconds: 7 };
    const d = deps({ freeModelWindow: vi.fn().mockResolvedValue(verdict) });
    const out = await gateApiWallet(cc, access(), body({ model: 'x/y:free' }), { byoVendors: new Set() }, d);
    if (!('blocked' in out)) throw new Error('expected a refusal');
    expect(out.blocked.status).toBe(429);
    expect(d.placeHold).not.toHaveBeenCalled();
  });

  it('a key with its own rpm (the middleware enforces it) and a paid model skip the default bucket', async () => {
    const d = deps();
    const own = access({ apiKey: { keyId: 'k1', defaultBaseline: null, monthlyBudgetCents: null, rpm: 30 } });
    await gateApiWallet(c, own, body({ model: 'x/y:free' }), { byoVendors: new Set() }, d);
    await gateApiWallet(c, access(), body({ model: 'openai/gpt-4.1' }), { byoVendors: new Set() }, d);
    expect(d.freeModelWindow).not.toHaveBeenCalled();
  });
});

describe('releaseApiHoldInBackground', () => {
  it('releases a hold off the response path; a null hold is a no-op', async () => {
    const d = deps();
    const ctx = { executionCtx: { waitUntil: vi.fn() } } as unknown as Context<HonoEnv>;
    releaseApiHoldInBackground(ctx, 9, 'hold-1', d);
    releaseApiHoldInBackground(ctx, 9, null, d);
    expect(d.releaseHold).toHaveBeenCalledTimes(1);
    expect(d.releaseHold).toHaveBeenCalledWith(9, 'hold-1');
  });
});
