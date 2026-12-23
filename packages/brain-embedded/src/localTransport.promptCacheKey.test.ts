/**
 * `prompt_cache_key` on a runtime reached DIRECTLY (`wire: 'openai'`) is opt-in per runtime,
 * read from the local runtime registry — the same rule the gateway applies per vendor. A
 * strict OpenAI-compatible server 400s an unknown field, so the default is not to send it.
 */
import { describe, expect, it } from 'vitest';
import { LOCAL_RUNTIMES, localRuntime } from '@seanhogg/builderforce-local-inference';
import { localTransport } from './localTransport';
import { streamChatRequestBody } from './streamChatRequestBody';
import type { BrainTransport, StreamChatOptions } from './streamChatCompletion';

const messages = [{ role: 'user' as const, content: 'hi' }];
const bodyFor = (transport: BrainTransport) =>
  streamChatRequestBody({ transport, messages, prompt_cache_key: 'brain:9' } as StreamChatOptions).body;

describe('prompt_cache_key on the local-runtime wire', () => {
  it('regression: the gateway wire still always carries the key (gateway applies its own vendor rule)', () => {
    expect(bodyFor({ baseUrl: 'https://gw.test', getToken: () => null })).toHaveProperty('prompt_cache_key', 'brain:9');
  });

  it('regression: a runtime reached directly that does not opt in is not sent the key', () => {
    expect(bodyFor({ baseUrl: 'http://127.0.0.1:11434/v1', getToken: () => null, wire: 'openai' })).not.toHaveProperty('prompt_cache_key');
    const unnamed = localTransport({ baseUrl: 'http://127.0.0.1:1919/v1' });
    expect(unnamed.acceptsPromptCacheKey).toBeUndefined();
    expect(bodyFor(unnamed)).not.toHaveProperty('prompt_cache_key');
  });

  it('regression: Kimi Code (registry opt-in) is still sent the key', () => {
    const kimi = localTransport({ baseUrl: 'https://api.kimi.com/coding/v1', token: 't' }, undefined, { runtime: 'kimi-code' });
    expect(kimi.acceptsPromptCacheKey).toBe(true);
    expect(bodyFor(kimi)).toHaveProperty('prompt_cache_key', 'brain:9');
  });

  it('only Kimi Code opts in across the registry', () => {
    expect(LOCAL_RUNTIMES.filter((r) => r.acceptsPromptCacheKey).map((r) => r.id)).toEqual(['kimi-code']);
    expect(localRuntime('kimi-code').acceptsPromptCacheKey).toBe(true);
  });
});
