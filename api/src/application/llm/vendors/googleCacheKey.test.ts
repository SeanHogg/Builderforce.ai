import { afterEach, expect, it, vi } from 'vitest';
import { googleAiModule } from './googleai';
import { buildOpenAIChatBody } from './types/execute';

afterEach(() => vi.unstubAllGlobals());

it.each(['call', 'callStream'] as const)('omits the unsupported key only on Google AI %s', async (method) => {
  const params = {
    apiKey: 'test-only', model: 'gemini-2.5-flash-lite',
    messages: [{ role: 'user' as const, content: 'hello' }],
    extraBody: Object.freeze({ prompt_cache_key: 'brain:42', response_format: { type: 'json_object' } }),
  };
  const requests: Record<string, unknown>[] = [];
  vi.stubGlobal('fetch', vi.fn(async (_url: unknown, init: RequestInit) => {
    requests.push(JSON.parse(String(init.body)));
    return new Response('mock rejection', { status: 400 });
  }));
  await expect(googleAiModule[method]!(params)).rejects.toThrow();
  expect(requests).toHaveLength(1);
  expect(requests[0]).not.toHaveProperty('prompt_cache_key');
  expect(requests[0]).toMatchObject({ response_format: { type: 'json_object' }, messages: params.messages });
  // The key is opt-in per vendor: the shared builder drops it unless the vendor declares it.
  expect(buildOpenAIChatBody(params)).not.toHaveProperty('prompt_cache_key');
  expect(buildOpenAIChatBody(params, { acceptsPromptCacheKey: true })).toHaveProperty('prompt_cache_key', 'brain:42');
});
