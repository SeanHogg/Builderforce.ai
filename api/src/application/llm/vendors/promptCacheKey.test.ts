import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildOpenAIChatBody,
  callerPromptCacheKey,
  promptCacheKeyEntry,
  withoutPromptCacheKey,
  type VendorCallParams,
  type VendorModule,
} from './types';
import { createOpenAICompatibleVendor } from './openaiCompatible';
import { openAICompatibleModules } from './openaiCompatibleVendors';
import { googleAiModule } from './googleai';
import { nvidiaModule } from './nvidia';
import { cerebrasModule } from './cerebras';
import { openRouterModule } from './openrouter';
import { MODULES } from './registry/modules';
import { buildResponsesBody } from './responsesApi';
import { codexRequestBody } from './openaiCodex';

// ---------------------------------------------------------------------------
// `prompt_cache_key` is opt-in per vendor. Every Brain client sends it; Google's
// OpenAI-compatible endpoint 400s it (`Unknown name "prompt_cache_key"`), which failed
// every Canvas Brain turn that reached googleai/gemini-2.5-flash(-lite) on 2026-12-22.
// ---------------------------------------------------------------------------

const KEY = 'brain:7';

const params = (over: Partial<VendorCallParams> = {}): VendorCallParams => ({
  apiKey: 'test-only',
  model: 'm-1',
  messages: [{ role: 'user', content: 'hello' }],
  extraBody: Object.freeze({ prompt_cache_key: KEY, response_format: { type: 'json_object' } }),
  ...over,
});

/** Capture every request body the module sends; the upstream answers a plain 400. */
function captureBodies(): Record<string, unknown>[] {
  const bodies: Record<string, unknown>[] = [];
  vi.stubGlobal('fetch', vi.fn(async (_url: unknown, init: RequestInit) => {
    bodies.push(JSON.parse(String(init.body)) as Record<string, unknown>);
    return new Response('mock rejection', { status: 400 });
  }));
  return bodies;
}

async function sentBody(mod: VendorModule, method: 'call' | 'callStream', p: VendorCallParams = params()): Promise<Record<string, unknown>> {
  const bodies = captureBodies();
  await expect(mod[method]!(p)).rejects.toThrow();
  expect(bodies.length).toBeGreaterThan(0);
  return bodies[0]!;
}

afterEach(() => vi.unstubAllGlobals());

describe('promptCacheKey helpers', () => {
  it('callerPromptCacheKey reads a non-empty string key only', () => {
    expect(callerPromptCacheKey({ prompt_cache_key: KEY })).toBe(KEY);
    expect(callerPromptCacheKey({ prompt_cache_key: '' })).toBeUndefined();
    expect(callerPromptCacheKey({ prompt_cache_key: 42 })).toBeUndefined();
    expect(callerPromptCacheKey(undefined)).toBeUndefined();
  });

  it('promptCacheKeyEntry emits the caller key only when the vendor accepts it', () => {
    expect(promptCacheKeyEntry({ prompt_cache_key: KEY }, true)).toEqual({ prompt_cache_key: KEY });
    expect(promptCacheKeyEntry({ prompt_cache_key: KEY }, false)).toEqual({});
    expect(promptCacheKeyEntry(undefined, true)).toEqual({});
  });

  it('withoutPromptCacheKey removes only that field, without mutating, and keeps the reference when absent', () => {
    const extra = Object.freeze({ prompt_cache_key: KEY, response_format: { type: 'json_object' } });
    expect(withoutPromptCacheKey(extra)).toEqual({ response_format: { type: 'json_object' } });
    expect(extra).toHaveProperty('prompt_cache_key', KEY);
    const plain = { a: 1 };
    expect(withoutPromptCacheKey(plain)).toBe(plain);
    expect(withoutPromptCacheKey(undefined)).toBeUndefined();
  });
});

describe('buildOpenAIChatBody prompt_cache_key', () => {
  it('regression: drops the key by default (a strict vendor never receives it)', () => {
    const body = buildOpenAIChatBody(params());
    expect(body).not.toHaveProperty('prompt_cache_key');
    expect(body.response_format).toEqual({ type: 'json_object' });
  });

  it('regression: an opted-in vendor whose transformExtra clobbers or drops the key still sends the caller key', () => {
    const clobber = buildOpenAIChatBody(params(), {
      acceptsPromptCacheKey: true,
      transformExtra: (extra) => ({ ...extra, prompt_cache_key: 'clobbered' }),
    });
    expect(clobber.prompt_cache_key).toBe(KEY);
    const drop = buildOpenAIChatBody(params(), { acceptsPromptCacheKey: true, transformExtra: () => ({}) });
    expect(drop.prompt_cache_key).toBe(KEY);
  });

  it('regression: a vendor that does not opt in cannot re-add the key through transformExtra', () => {
    const body = buildOpenAIChatBody(params(), { transformExtra: (extra) => ({ ...extra, prompt_cache_key: 'x' }) });
    expect(body).not.toHaveProperty('prompt_cache_key');
  });
});

describe('vendor modules', () => {
  it.each(['call', 'callStream'] as const)('regression: googleai %s never sends prompt_cache_key', async (method) => {
    const body = await sentBody(googleAiModule, method, params({ model: 'gemini-2.5-flash-lite' }));
    expect(body).not.toHaveProperty('prompt_cache_key');
    expect(body.response_format).toEqual({ type: 'json_object' });
  });

  it.each(['call', 'callStream'] as const)('regression: openrouter %s still carries the caller key', async (method) => {
    const body = await sentBody(openRouterModule, method, params({ model: 'nvidia/nemotron-3-ultra-550b-a55b:free' }));
    expect(body.prompt_cache_key).toBe(KEY);
  });

  it('regression: a factory vendor with transformExtra that opts in keeps the caller key on the wire', async () => {
    const mod = createOpenAICompatibleVendor({
      id: 'groq',
      baseUrl: 'https://example.invalid/v1/chat/completions',
      apiKeyEnv: 'GROQ_API_KEY',
      acceptsPromptCacheKey: true,
      transformExtra: (extra) => ({ ...extra, prompt_cache_key: 'clobbered' }),
    });
    expect(mod.acceptsPromptCacheKey).toBe(true);
    expect((await sentBody(mod, 'call')).prompt_cache_key).toBe(KEY);
  });

  it('a factory vendor that declares nothing drops the key and declares nothing', async () => {
    const mod = createOpenAICompatibleVendor({ id: 'groq', baseUrl: 'https://example.invalid/v1/chat/completions', apiKeyEnv: 'GROQ_API_KEY' });
    expect(mod.acceptsPromptCacheKey).toBeUndefined();
    expect(await sentBody(mod, 'call')).not.toHaveProperty('prompt_cache_key');
  });

  // Every OpenAI-chat-shaped module built on the shared body builder: what goes on the
  // wire must match what the module declares, and an undeclared module must drop it.
  const chatModules: VendorModule[] = [...openAICompatibleModules, googleAiModule, nvidiaModule, cerebrasModule, openRouterModule];
  it.each(chatModules.map((m) => [m.id, m] as const))('%s sends prompt_cache_key exactly when it declares it', async (_id, mod) => {
    const body = await sentBody(mod, 'call', params({ model: mod.catalog[0]?.id ?? 'm-1' }));
    expect('prompt_cache_key' in body).toBe(mod.acceptsPromptCacheKey === true);
  });
});

describe('registry declarations', () => {
  it('every module declares acceptsPromptCacheKey as a boolean or leaves it absent (= drop)', () => {
    for (const mod of MODULES) {
      expect([undefined, true, false]).toContain(mod.acceptsPromptCacheKey);
    }
  });

  it('only the reviewed vendors opt in', () => {
    const optedIn = MODULES.filter((m) => m.acceptsPromptCacheKey === true).map((m) => m.id).sort();
    expect(optedIn).toEqual(['kimi-code', 'openai', 'openai-codex', 'openrouter', 'xai-oauth']);
  });

  it('the strict vendors from the 2026-12-22 Canvas failure do not opt in', () => {
    for (const mod of [googleAiModule, nvidiaModule, cerebrasModule]) {
      expect(mod.acceptsPromptCacheKey).not.toBe(true);
    }
  });
});

describe('Responses body prompt_cache_key', () => {
  it('drops the key unless the vendor declares it', () => {
    expect(buildResponsesBody(params())).not.toHaveProperty('prompt_cache_key');
    expect(buildResponsesBody(params(), { acceptsPromptCacheKey: true }).prompt_cache_key).toBe(KEY);
  });

  it('regression: the Codex request body still carries the caller key', () => {
    expect(codexRequestBody(params({ model: 'gpt-5.6-sol' })).prompt_cache_key).toBe(KEY);
  });
});
