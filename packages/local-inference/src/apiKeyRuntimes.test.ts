import { describe, expect, it, vi } from 'vitest';
import {
  API_KEY_RUNTIMES,
  GATEWAY_COMPLETIONS_PATH,
  clientPinOf,
  hostedCatalogId,
  isApiKeyRuntimeId,
  localApiBase,
  localChatCompletionsUrl,
  localFirstPlan,
  localModelsUrl,
  localRuntime,
  probeLocalRuntimes,
  rewriteToLocalUrl,
  runsOnDevice,
  type FetchLike,
} from './index.js';

/**
 * The `key-*` rows: a provider's own OpenAI-compatible API called with the person's key, which a host stores on
 * the machine and never sends to BuilderForce. They are DATA, so the pins below hold the data's promises.
 */

const KEY_IDS = ['key-openai', 'key-anthropic', 'key-xai', 'key-openrouter', 'key-moonshot', 'key-gemini', 'key-deepseek', 'key-groq'];

describe('API-key runtime rows', () => {
  it('lists every key runtime, each host-called over HTTP, probed, tool-capable and never automatic', () => {
    expect(API_KEY_RUNTIMES.map((r) => r.id)).toEqual(KEY_IDS);
    for (const runtime of API_KEY_RUNTIMES) {
      expect(runtime).toMatchObject({ onDevice: false, reach: 'http', catalog: 'probe', tools: 'all', apiKey: true });
      expect(runtime.automaticRank).toBe(Number.POSITIVE_INFINITY);
      expect(runtime.defaultBaseUrl).toMatch(/^https:\/\//);
      expect(runtime.label).toMatch(/\(your key\)$/);
    }
  });

  it('never claims a gateway vendor, so a gateway ref is never diverted to someone\'s key', () => {
    for (const runtime of API_KEY_RUNTIMES) {
      expect(runtime.gatewayVendor).toBeUndefined();
      expect(runtime.accountProvider).toBeUndefined();
    }
    expect(clientPinOf('direct/openai/gpt-5')).toBeNull();
  });

  it('resolves a key pin to its runtime, off the device and unpriced (the provider bills the key)', () => {
    expect(clientPinOf('local/key-openai/gpt-5')).toEqual({ provider: 'key-openai', model: 'gpt-5' });
    expect(runsOnDevice('local/key-openai/gpt-5')).toBe(false);
    expect(hostedCatalogId('local/key-openai/gpt-5')).toBeUndefined();
  });

  it('tells a key runtime id from every other id', () => {
    for (const id of KEY_IDS) expect(isApiKeyRuntimeId(id)).toBe(true);
    for (const id of ['kimi-code', 'ollama', 'bfi', 'openai', '', undefined]) expect(isApiKeyRuntimeId(id)).toBe(false);
  });

  it('is never planned by local-first, even when probed reachable', () => {
    const endpoint = { baseUrl: localRuntime('key-openai').defaultBaseUrl!, token: 'sk-test' };
    const plan = localFirstPlan({
      probes: [{ provider: 'key-openai', endpoint, reachable: true, models: [{ ref: 'local/key-openai/gpt-5', provider: 'key-openai', model: 'gpt-5', tools: true }] }],
      workload: { agentic: false, inputTokens: 10, outputTokens: 10 },
      cloud: null,
    });
    expect(plan).toEqual([]);
  });
});

describe('OpenAI-compatible URLs of the key runtimes', () => {
  const base = (id: string) => localRuntime(id as never).defaultBaseUrl!;

  it('puts every route under /v1 for a root base, and straight off a versioned base (Gemini)', () => {
    expect(localModelsUrl(base('key-openai'))).toBe('https://api.openai.com/v1/models');
    expect(localChatCompletionsUrl(base('key-anthropic'))).toBe('https://api.anthropic.com/v1/chat/completions');
    expect(localModelsUrl(base('key-openrouter'))).toBe('https://openrouter.ai/api/v1/models');
    expect(localChatCompletionsUrl(base('key-groq'))).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect(localApiBase(base('key-gemini'))).toBe('https://generativelanguage.googleapis.com/v1beta/openai');
    expect(localModelsUrl(base('key-gemini'))).toBe('https://generativelanguage.googleapis.com/v1beta/openai/models');
    expect(localChatCompletionsUrl(base('key-gemini'))).toBe('https://generativelanguage.googleapis.com/v1beta/openai/chat/completions');
  });

  it('rewrites the shared streamer\'s gateway path onto the same routes', () => {
    expect(rewriteToLocalUrl(`https://generativelanguage.googleapis.com/v1beta/openai${GATEWAY_COMPLETIONS_PATH}`))
      .toBe('https://generativelanguage.googleapis.com/v1beta/openai/chat/completions');
    expect(rewriteToLocalUrl(`https://api.x.ai${GATEWAY_COMPLETIONS_PATH}`)).toBe('https://api.x.ai/v1/chat/completions');
  });

  it('regression: a local runtime root keeps its /v1 routes', () => {
    expect(localChatCompletionsUrl('http://127.0.0.1:11434')).toBe('http://127.0.0.1:11434/v1/chat/completions');
    expect(rewriteToLocalUrl(`http://127.0.0.1:1919${GATEWAY_COMPLETIONS_PATH}`)).toBe('http://127.0.0.1:1919/v1/chat/completions');
  });
});

describe('probing a key runtime', () => {
  const okModels = () => new Response(JSON.stringify({ data: [{ id: 'gpt-5' }] }), { status: 200 });

  it('sends the endpoint token as the bearer', async () => {
    const fetchImpl = vi.fn<FetchLike>(async () => okModels());
    const [probe] = await probeLocalRuntimes(fetchImpl, { 'key-openai': { baseUrl: base(), token: 'sk-token' } });
    expect(fetchImpl.mock.calls[0]![0]).toBe('https://api.openai.com/v1/models');
    expect((fetchImpl.mock.calls[0]![1]!.headers as Record<string, string>).authorization).toBe('Bearer sk-token');
    expect(probe!.models).toEqual([{ ref: 'local/key-openai/gpt-5', provider: 'key-openai', model: 'gpt-5', tools: true }]);
  });

  it('resolves a per-request credential once, and never copies the key into the probe result', async () => {
    const fetchImpl = vi.fn<FetchLike>(async () => okModels());
    const credential = vi.fn(async () => 'sk-from-keychain');
    const configured = { baseUrl: base(), credential };
    const [probe] = await probeLocalRuntimes(fetchImpl, { 'key-openai': configured });
    expect(credential).toHaveBeenCalledTimes(1);
    expect((fetchImpl.mock.calls[0]![1]!.headers as Record<string, string>).authorization).toBe('Bearer sk-from-keychain');
    expect(probe!.endpoint).toBe(configured);
    expect(probe!.endpoint.token).toBeUndefined();
  });

  it('probes with no bearer when the credential has none (the provider then answers unreachable)', async () => {
    const fetchImpl = vi.fn<FetchLike>(async () => new Response('{}', { status: 401 }));
    const [probe] = await probeLocalRuntimes(fetchImpl, { 'key-openai': { baseUrl: base(), credential: async () => null } });
    expect((fetchImpl.mock.calls[0]![1]!.headers as Record<string, string>).authorization).toBeUndefined();
    expect(probe!.reachable).toBe(false);
  });

  function base(): string {
    return localRuntime('key-openai').defaultBaseUrl!;
  }
});
