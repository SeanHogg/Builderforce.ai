import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  GUARANTEED_BACKSTOP_MODEL,
  PREMIUM_FALLBACK_MODELS,
  type ProxyEnv,
} from '../llm/LlmProxyService';
import { creditRoutingFlags, guestCreditPolicy } from '../credits/creditPolicy';
import type { Env } from '../../env';
import { FREE_MODEL_POOL } from '../llm/modelPool';
import { freeCompletionProxy } from '../llm/gatewayCompletionProxy';
import { guestProxy } from './guestProxy';

const OPENROUTER_ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';

/** Saturated free pool; the funded backstop on the Pro key would answer if it were reached. */
function installSaturatedPoolFetch(): string[] {
  const seen: string[] = [];
  const fn = vi.fn(async (input: string | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();
    if (url !== OPENROUTER_ENDPOINT) throw new Error(`unmocked fetch: ${url}`);
    const body = JSON.parse(String(init?.body ?? '{}')) as { model?: string };
    const authKey = String((init?.headers as Record<string, string> | undefined)?.['Authorization'] ?? '').replace(/^Bearer\s+/, '');
    const model = body.model ?? '';
    seen.push(model);
    if (model === GUARANTEED_BACKSTOP_MODEL && authKey === 'or-pro') {
      return new Response(JSON.stringify({
        choices: [{ message: { role: 'assistant', content: 'paid answer' } }],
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

describe('freeCompletionProxy', () => {
  it.each([false, true])('exhausts only catalog FREE models, including streaming=%s', async (stream) => {
    const seen = installSaturatedPoolFetch();
    const body = { messages: [{ role: 'user' as const, content: 'Explain working with an API' }], stream };
    const result = await freeCompletionProxy(env as Env, body).complete(body);
    expect(result.response.ok).toBe(false);
    expect(result.paidOverflow).not.toBe(true);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((id) => FREE_MODEL_POOL.includes(id) && id.endsWith(':free'))).toBe(true);
  });
});

describe('guestProxy', () => {
  it('regression: a guest is never paid-allowed — the policy closes Auto and the paid overflow', () => {
    expect(guestCreditPolicy()).toMatchObject({ paidModelsAllowed: false, autoOnly: true, disablePaidOverflow: true });
    expect(creditRoutingFlags(guestCreditPolicy())).toEqual({ autoOnly: true, disablePaidOverflow: true });
  });

  it('regression: a guest turn on a saturated free pool never reaches the funded backstop or the premium fallback', async () => {
    const seen = installSaturatedPoolFetch();
    const result = await guestProxy(env).complete({ messages: [{ role: 'user', content: 'hi' }] });
    expect(result.response.status).toBe(429);
    expect(result.outcome).toBe('cascade_exhausted');
    expect(result.paidOverflow).not.toBe(true);
    expect(seen.includes(GUARANTEED_BACKSTOP_MODEL)).toBe(false);
    expect(seen.some((m) => PREMIUM_FALLBACK_MODELS.includes(m))).toBe(false);
  });
});
