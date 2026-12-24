import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CODING_BACKSTOP_MODELS,
  CODING_PREMIUM_FALLBACK_MODELS,
  llmProxyForPlan,
  type ProxyEnv,
} from '../../llm/LlmProxyService';
import { cloudRunCreditRouting } from './runCreditRouting';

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

  it('a run resumed from state without the field falls back to its plan: Free closed, paid unchanged', () => {
    expect(cloudRunCreditRouting({ effectivePlan: 'free' })).toEqual({ autoOnly: true, disablePaidOverflow: true });
    expect(cloudRunCreditRouting({ effectivePlan: 'pro' })).toEqual({ autoOnly: false, disablePaidOverflow: false });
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
