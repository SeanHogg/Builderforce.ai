import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ balance: vi.fn() }));
vi.mock('../../credits/creditLedger', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../credits/creditLedger')>()),
  aiCreditsWallet: { balance: h.balance },
}));
vi.mock(import('../../observability/caughtErrorReporter'), async (original) => ({
  ...await original(),
  reportCaughtError: () => undefined,
}));
vi.mock('../../../infrastructure/database/connection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../infrastructure/database/connection')>()),
  buildDatabase: () => ({}),
}));

import {
  CODING_BACKSTOP_MODELS,
  CODING_PREMIUM_FALLBACK_MODELS,
  llmProxyForPlan,
  type ProxyEnv,
} from '../../llm/LlmProxyService';
import { cloudRunCreditRouting, refreshRunCreditRouting } from './runCreditRouting';
import type { CloudRouting } from './routing';

describe('cloudRunCreditRouting', () => {
  it('regression: a Free run is closed to the operator-funded paid coders', () => {
    expect(cloudRunCreditRouting({ effectivePlan: 'free', paidModelsAllowed: false })).toEqual({ autoOnly: true, disablePaidOverflow: true });
  });

  it('a paid run with credits keeps the paid fallback', () => {
    expect(cloudRunCreditRouting({ effectivePlan: 'pro', paidModelsAllowed: true })).toEqual({ autoOnly: false, disablePaidOverflow: false });
  });

  it('regression: a paid run at zero credits is closed too', () => {
    expect(cloudRunCreditRouting({ effectivePlan: 'teams', paidModelsAllowed: false })).toEqual({ autoOnly: true, disablePaidOverflow: true });
  });

  it('regression: a routing without the field is read as closed, whatever the plan', () => {
    expect(cloudRunCreditRouting({ effectivePlan: 'free' })).toEqual({ autoOnly: true, disablePaidOverflow: true });
    expect(cloudRunCreditRouting({ effectivePlan: 'pro' })).toEqual({ autoOnly: true, disablePaidOverflow: true });
  });
});

describe('refreshRunCreditRouting', () => {
  const admitted: CloudRouting = {
    effectivePlan: 'pro', premiumOverride: false, premiumEntitled: true, isSuperadmin: false,
    paidModelsAllowed: true, limitsExempt: false, tenantUsageOverride: null,
  };

  beforeEach(() => { h.balance.mockReset(); });

  it('regression: credits drained mid-run — the next tick closes the paid overflow', async () => {
    h.balance.mockResolvedValue(0);
    const next = await refreshRunCreditRouting({} as never, 7, admitted);
    expect(next).toMatchObject({ paidModelsAllowed: false, premiumEntitled: false, effectivePlan: 'pro' });
    expect(cloudRunCreditRouting(next)).toEqual({ autoOnly: true, disablePaidOverflow: true });
    expect(h.balance).toHaveBeenCalledWith(expect.anything(), expect.anything(), 7);
  });

  it('a funded tick keeps the admitted route', async () => {
    h.balance.mockResolvedValue(40);
    expect(await refreshRunCreditRouting({} as never, 7, admitted)).toMatchObject({ paidModelsAllowed: true, premiumEntitled: true });
  });

  it('a Free run reads no wallet on its tick', async () => {
    const next = await refreshRunCreditRouting({} as never, 7, { ...admitted, effectivePlan: 'free', paidModelsAllowed: false });
    expect(next.paidModelsAllowed).toBe(false);
    expect(h.balance).not.toHaveBeenCalled();
  });

  it('regression: a drained-then-topped-up run regains premium on the next tick', async () => {
    h.balance.mockResolvedValueOnce(0).mockResolvedValueOnce(40);
    const drained = await refreshRunCreditRouting({} as never, 7, admitted);
    expect(drained).toMatchObject({ premiumEntitled: false, admittedPremiumEntitled: true });
    // `drained` is what the tail persists as the next tick's resume.routing.
    const toppedUp = await refreshRunCreditRouting({} as never, 7, drained);
    expect(toppedUp).toMatchObject({ paidModelsAllowed: true, premiumEntitled: true, admittedPremiumEntitled: true });
  });

  it('regression: a transient wallet read failure does not strip premium for later ticks', async () => {
    h.balance.mockRejectedValueOnce(new Error('wallet down')).mockResolvedValueOnce(40);
    const blip = await refreshRunCreditRouting({} as never, 7, admitted);
    expect(blip).toMatchObject({ paidModelsAllowed: false, premiumEntitled: false, admittedPremiumEntitled: true });
    expect(await refreshRunCreditRouting({} as never, 7, blip)).toMatchObject({ premiumEntitled: true });
  });

  it('an admission-time entitlement of false is never widened by credits', async () => {
    h.balance.mockResolvedValue(40);
    const next = await refreshRunCreditRouting({} as never, 7, { ...admitted, admittedPremiumEntitled: false, premiumEntitled: false });
    expect(next).toMatchObject({ paidModelsAllowed: true, premiumEntitled: false });
  });

  it('regression: a resumed run persisted without limitsExempt keeps its exemption', async () => {
    const { limitsExempt: _absent, ...legacy } = admitted;
    const derive = vi.fn(async () => true);
    const next = await refreshRunCreditRouting({} as never, 7, legacy as CloudRouting, derive);
    expect(derive).toHaveBeenCalledTimes(1);
    expect(next).toMatchObject({ limitsExempt: true, paidModelsAllowed: true });
    expect(h.balance).not.toHaveBeenCalled();
    // Carried on: the next tick does not derive again.
    await refreshRunCreditRouting({} as never, 7, next, derive);
    expect(derive).toHaveBeenCalledTimes(1);
  });

  it('a carried limitsExempt is used as given — nothing is re-derived', async () => {
    h.balance.mockResolvedValue(40);
    const derive = vi.fn(async () => true);
    await refreshRunCreditRouting({} as never, 7, admitted, derive);
    expect(derive).not.toHaveBeenCalled();
  });

  it('an exempt submitter carried on the routing stays unmetered', async () => {
    const next = await refreshRunCreditRouting({} as never, 7, { ...admitted, limitsExempt: true });
    expect(next.paidModelsAllowed).toBe(true);
    expect(h.balance).not.toHaveBeenCalled();
  });
});

// The proxy a cloud run builds (cloudRunHost: codingOnly + CODING_BACKSTOP_MODELS + these flags), on a saturated free pool.
const OPENROUTER_ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';
const PAID_CODERS = new Set([...CODING_BACKSTOP_MODELS, ...CODING_PREMIUM_FALLBACK_MODELS].filter((m) => !m.endsWith(':free')));

/** Every free model 429s; any paid coder answers on the credited key. Returns the dispatched models. */
function installSaturatedFreePool(): string[] {
  const seen: string[] = [];
  const fn = vi.fn(async (input: string | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();
    if (url !== OPENROUTER_ENDPOINT) throw new Error(`unmocked fetch: ${url}`);
    const model = (JSON.parse(String(init?.body ?? '{}')) as { model?: string }).model ?? '';
    seen.push(model);
    if (PAID_CODERS.has(model)) {
      return new Response(JSON.stringify({
        choices: [{ message: { role: 'assistant', content: 'patch' } }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return new Response(JSON.stringify({ error: { message: 'rate limited' } }), { status: 429, headers: { 'content-type': 'application/json' } });
  });
  (globalThis as { fetch: typeof fetch }).fetch = fn as unknown as typeof fetch;
  return seen;
}

const originalFetch = globalThis.fetch;
afterEach(() => { (globalThis as { fetch: typeof fetch }).fetch = originalFetch; });

const env: ProxyEnv = { OPENROUTER_API_KEY: 'or-free', OPENROUTER_API_KEY_PRO: 'or-pro' };
const runProxy = (routing: Parameters<typeof cloudRunCreditRouting>[0]) => llmProxyForPlan(env, routing.effectivePlan, false, {
  backstopModels: CODING_BACKSTOP_MODELS, codingOnly: true, ...cloudRunCreditRouting(routing),
});

describe('a cloud run proxy built with the credit routing', () => {
  it('regression: a Free run whose free coders are saturated never dispatches a paid coder', async () => {
    const seen = installSaturatedFreePool();
    const result = await runProxy({ effectivePlan: 'free', paidModelsAllowed: false }).complete({ messages: [{ role: 'user', content: 'fix the bug' }] });
    expect(result.response.status).not.toBe(200);
    expect(seen.some((m) => PAID_CODERS.has(m))).toBe(false);
  });

  it('a Free run built WITHOUT the flags (the old wiring) did fall through onto a paid coder', async () => {
    const seen = installSaturatedFreePool();
    const result = await llmProxyForPlan(env, 'free', false, { backstopModels: CODING_BACKSTOP_MODELS, codingOnly: true })
      .complete({ messages: [{ role: 'user', content: 'fix the bug' }] });
    expect(result.response.status).toBe(200);
    expect(seen.some((m) => PAID_CODERS.has(m))).toBe(true);
  });
});
