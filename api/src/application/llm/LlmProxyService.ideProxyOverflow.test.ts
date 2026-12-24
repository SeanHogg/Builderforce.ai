import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  GUARANTEED_BACKSTOP_MODEL,
  PREMIUM_FALLBACK_MODELS,
  ideProxy,
  type ProxyEnv,
} from './LlmProxyService';

const OPENROUTER_ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';

/** Saturated free pool; the funded backstop on the Pro key answers if it is reached. */
function installSaturatedPoolFetch(): string[] {
  const seen: string[] = [];
  const fn = vi.fn(async (input: string | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();
    if (url !== OPENROUTER_ENDPOINT) throw new Error(`unmocked fetch: ${url}`);
    const model = (JSON.parse(String(init?.body ?? '{}')) as { model?: string }).model ?? '';
    const authKey = String((init?.headers as Record<string, string> | undefined)?.['Authorization'] ?? '').replace(/^Bearer\s+/, '');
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

describe('ideProxy paid overflow', () => {
  it('regression: by default a saturated free pool never reaches the funded backstop or the premium fallback', async () => {
    const seen = installSaturatedPoolFetch();
    const result = await ideProxy(env).complete({ messages: [{ role: 'user', content: 'hi' }] });
    expect(result.response.status).toBe(429);
    expect(result.outcome).toBe('cascade_exhausted');
    expect(seen.includes(GUARANTEED_BACKSTOP_MODEL)).toBe(false);
    expect(seen.some((m) => PREMIUM_FALLBACK_MODELS.includes(m))).toBe(false);
  });

  it('an explicit, named operator opt-in may fall back onto the funded backstop', async () => {
    installSaturatedPoolFetch();
    const result = await ideProxy(env, { operatorFundedOverflow: { reason: 'test: operator-internal call' } })
      .complete({ messages: [{ role: 'user', content: 'hi' }] });
    expect(result.response.status).toBe(200);
    expect(result.resolvedModel).toBe(GUARANTEED_BACKSTOP_MODEL);
  });
});
