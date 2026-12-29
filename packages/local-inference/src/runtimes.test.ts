import { describe, expect, it, vi } from 'vitest';
import {
  BFI_ENGINE_BASE_URL,
  BROWSER_ENGINE_BASE_URL,
  GATEWAY_COMPLETIONS_PATH,
  HOST_FALLBACK_RUNTIMES,
  HTTP_LOCAL_RUNTIMES,
  LOCAL_MODEL_PREFIX,
  LOCAL_RUNTIMES,
  LOCAL_RUNTIME_IDS,
  createLocalRuntimeProber,
  formatLocalModelRef,
  isLocalModelRef,
  localChatCompletionsUrl,
  localModelsUrl,
  matchLocalChatEndpoint,
  normalizeLocalBaseUrl,
  normalizeLocalRuntimeId,
  canonicalLocalModelRef,
  parseBfiDiscovery,
  parseLocalModelRef,
  probeLocalRuntimes,
  rewriteToLocalUrl,
  WEBLLM_ENGINE_BASE_URL,
  type FetchLike,
} from './index.js';

/**
 * The registry, ref grammar, URL fence and probe. Two things are load-bearing and
 * invisible at a call site, so they are pinned here: the ref grammar must survive an
 * Ollama id containing both `:` and `/`, and the probe must read every failure as "no
 * models" — a developer running one runtime of three is the normal case.
 */

const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status });

describe('registry', () => {
  it('lists every runtime once, on-device engines first', () => {
    expect(LOCAL_RUNTIME_IDS).toEqual([
      'bfi-serve', 'ollama', 'llamacpp', 'unsloth', 'freetoken', 'bfi', 'webllm', 'browser', 'kimi-code',
      'key-openai', 'key-anthropic', 'key-xai', 'key-openrouter', 'key-moonshot', 'key-gemini', 'key-deepseek', 'key-groq',
    ]);
    expect(LOCAL_RUNTIMES.filter((r) => r.onDevice).map((r) => r.id)).toEqual([
      'bfi-serve',
      'ollama',
      'llamacpp',
      'unsloth',
      'freetoken',
      'bfi',
      'webllm',
      'browser',
    ]);
  });

  it('ranks our engines first and a third-party server last for automatic local-first', () => {
    const ranked = LOCAL_RUNTIMES.filter((r) => r.onDevice).sort((a, b) => a.automaticRank - b.automaticRank);
    expect(ranked.map((r) => r.id)).toEqual(['bfi', 'bfi-serve', 'webllm', 'browser', 'ollama', 'llamacpp', 'unsloth', 'freetoken']);
  });

  it('lets only bfi fall back to the host (its wasm has a CPU backend), and only as a fallback', () => {
    expect(HOST_FALLBACK_RUNTIMES.map((r) => r.id)).toEqual(['bfi']);
    for (const r of HOST_FALLBACK_RUNTIMES) expect(r.reach).toBe('page');
  });

  it('marks the in-page engines as reached by the page, never over HTTP', () => {
    expect(LOCAL_RUNTIMES.filter((r) => r.reach === 'page').map((r) => r.id)).toEqual(['bfi', 'webllm', 'browser']);
    expect(HTTP_LOCAL_RUNTIMES.map((r) => r.id)).toEqual([
      'bfi-serve', 'ollama', 'llamacpp', 'unsloth', 'freetoken', 'kimi-code',
      'key-openai', 'key-anthropic', 'key-xai', 'key-openrouter', 'key-moonshot', 'key-gemini', 'key-deepseek', 'key-groq',
    ]);
    expect(LOCAL_RUNTIMES.find((r) => r.id === 'browser')).toMatchObject({
      defaultBaseUrl: BROWSER_ENGINE_BASE_URL,
      tools: 'unknown',
    });
    expect(LOCAL_RUNTIMES.find((r) => r.id === 'bfi')).toMatchObject({
      defaultBaseUrl: BFI_ENGINE_BASE_URL,
      catalog: 'declared',
      tools: 'all',
    });
    expect(LOCAL_RUNTIMES.find((r) => r.id === 'webllm')).toMatchObject({
      defaultBaseUrl: WEBLLM_ENGINE_BASE_URL,
      catalog: 'declared',
      tools: 'unknown',
    });
  });

  it('names runtimes with brand tokens', () => {
    expect(Object.fromEntries(LOCAL_RUNTIMES.map((r) => [r.id, r.label]))).toEqual({
      'bfi-serve': 'BFI Server (BuilderForce Desktop)',
      ollama: 'Ollama',
      llamacpp: 'llama.cpp',
      unsloth: 'Unsloth',
      freetoken: 'FreeToken',
      bfi: 'BuilderForce Inference (BFI)',
      webllm: 'WebLLM',
      browser: 'Built-in model',
      'kimi-code': 'Kimi Code',
      'key-openai': 'OpenAI (your key)',
      'key-anthropic': 'Anthropic (your key)',
      'key-xai': 'xAI (your key)',
      'key-openrouter': 'OpenRouter (your key)',
      'key-moonshot': 'Moonshot AI (your key)',
      'key-gemini': 'Google Gemini (your key)',
      'key-deepseek': 'DeepSeek (your key)',
      'key-groq': 'Groq (your key)',
    });
  });
});

describe('normalizeLocalRuntimeId', () => {
  it('passes a current id through, maps the retired `synapse` onto `bfi-serve`, and refuses the rest', () => {
    for (const id of LOCAL_RUNTIME_IDS) expect(normalizeLocalRuntimeId(id)).toBe(id);
    expect(normalizeLocalRuntimeId('synapse')).toBe('bfi-serve');
    expect(normalizeLocalRuntimeId('lmstudio')).toBeUndefined();
    expect(normalizeLocalRuntimeId('')).toBeUndefined();
    expect(normalizeLocalRuntimeId('toString')).toBeUndefined();
  });
});

describe('local model refs', () => {
  it('round-trips plain, Synapse and Ollama ids', () => {
    expect(parseLocalModelRef(formatLocalModelRef('freetoken', 'gpt-oss-20b'))).toEqual({
      provider: 'freetoken',
      model: 'gpt-oss-20b',
    });
    expect(formatLocalModelRef('bfi-serve', 'qwen3-8b')).toBe('local/bfi-serve/qwen3-8b');
    expect(parseLocalModelRef(formatLocalModelRef('ollama', 'hf.co/user/repo:q4_K_M'))).toEqual({
      provider: 'ollama',
      model: 'hf.co/user/repo:q4_K_M',
    });
  });

  /**
   * A Hugging Face GGUF pulled through Ollama carries the publisher's org and repo, so
   * the model segment holds TWO `/` before the tag: `hf.co/JetBrains/<repo>:Q4_K_M`.
   * `ref.ts` splits on the first two separators only, so everything after the runtime is
   * the model — but that is exactly the kind of rule that breaks silently the first time
   * someone routes a real repo id through it, so it is pinned here by that exact id.
   */
  it('round-trips a namespaced Hugging Face GGUF id served by Ollama', () => {
    const hfId = 'hf.co/JetBrains/Mellum2.1-12B-A2.5B-Thinking-GGUF:Q4_K_M';
    expect(formatLocalModelRef('ollama', hfId)).toBe(`local/ollama/${hfId}`);
    expect(parseLocalModelRef(`local/ollama/${hfId}`)).toEqual({ provider: 'ollama', model: hfId });
    // A local ref, so the router must price it at zero rather than check a plan for it.
    expect(isLocalModelRef(`local/ollama/${hfId}`)).toBe(true);
  });

  it('reads the retired `local/synapse/…` spelling as `bfi-serve`, and canonicalizes it', () => {
    expect(parseLocalModelRef('local/synapse/qwen3-8b')).toEqual({ provider: 'bfi-serve', model: 'qwen3-8b' });
    expect(parseLocalModelRef('local/bfi-serve/qwen3-8b')).toEqual({ provider: 'bfi-serve', model: 'qwen3-8b' });
    expect(isLocalModelRef('local/synapse/qwen3-8b')).toBe(true);
    expect(canonicalLocalModelRef('local/synapse/qwen3-8b')).toBe('local/bfi-serve/qwen3-8b');
    expect(canonicalLocalModelRef('local/ollama/x')).toBe('local/ollama/x');
    expect(canonicalLocalModelRef('anthropic/claude-sonnet-4')).toBe('anthropic/claude-sonnet-4');
    expect(canonicalLocalModelRef(undefined)).toBeUndefined();
  });

  it('rejects anything that is not a local ref', () => {
    for (const ref of [
      undefined,
      '',
      'claude-sonnet-4',
      'direct/ollama-local/default',
      'project_evermind:12',
      'local/',
      'local/ollama',
      'local/ollama/',
      'local/lmstudio/foo',
    ]) {
      expect(parseLocalModelRef(ref)).toBeNull();
      expect(isLocalModelRef(ref)).toBe(false);
    }
    expect(formatLocalModelRef('ollama', 'x').startsWith(LOCAL_MODEL_PREFIX)).toBe(true);
  });
});

describe('endpoint URLs', () => {
  it('accepts the bare origin and the /v1 form identically', () => {
    for (const raw of ['http://127.0.0.1:1919', 'http://127.0.0.1:1919/', 'http://127.0.0.1:1919/v1/', '  http://127.0.0.1:1919/v1  ']) {
      expect(normalizeLocalBaseUrl(raw)).toBe('http://127.0.0.1:1919');
    }
    expect(localChatCompletionsUrl('http://127.0.0.1:1919/v1')).toBe('http://127.0.0.1:1919/v1/chat/completions');
    expect(localModelsUrl('http://127.0.0.1:11434/')).toBe('http://127.0.0.1:11434/v1/models');
  });

  it("rewrites only the shared streamer's gateway path", () => {
    expect(rewriteToLocalUrl(`http://127.0.0.1:1919${GATEWAY_COMPLETIONS_PATH}`)).toBe('http://127.0.0.1:1919/v1/chat/completions');
    expect(rewriteToLocalUrl('http://127.0.0.1:1919/v1/models')).toBe('http://127.0.0.1:1919/v1/models');
  });

  it('fences a proxy to exactly the configured chat routes, with their credential', () => {
    const endpoints = {
      ollama: { baseUrl: 'http://127.0.0.1:11434' },
      'bfi-serve': { baseUrl: 'http://127.0.0.1:11435/v1', token: 'bfi-key' },
      freetoken: { baseUrl: '' },
    };
    expect(matchLocalChatEndpoint(endpoints, 'http://127.0.0.1:11435/v1/chat/completions')).toEqual({
      provider: 'bfi-serve',
      endpoint: { baseUrl: 'http://127.0.0.1:11435/v1', token: 'bfi-key' },
    });
    for (const url of [
      'http://127.0.0.1:11434/v1/models',
      'http://127.0.0.1:11434/api/pull',
      'http://localhost:11434/v1/chat/completions',
      'http://169.254.169.254/v1/chat/completions',
      '/v1/chat/completions',
    ]) {
      expect(matchLocalChatEndpoint(endpoints, url), url).toBeNull();
    }
  });

  it('never fences a proxy to the in-page engine — it has no server', () => {
    const endpoints = { browser: { baseUrl: BROWSER_ENGINE_BASE_URL } };
    expect(matchLocalChatEndpoint(endpoints, `${BROWSER_ENGINE_BASE_URL}/v1/chat/completions`)).toBeNull();
  });
});

describe('bfi discovery', () => {
  it('reads the loopback port and the api key bfi serve announced', () => {
    expect(parseBfiDiscovery({ port: 11435, pid: 1, version: '0.1.0', token: 'k' })).toEqual({
      baseUrl: 'http://127.0.0.1:11435',
      token: 'k',
    });
    expect(parseBfiDiscovery({ port: 11434, pid: 1, version: '0.1.0', token: '' })).toEqual({
      baseUrl: 'http://127.0.0.1:11434',
    });
  });

  it('rejects a file that names no usable port', () => {
    for (const raw of [null, 'x', {}, { port: '11434' }, { port: 0 }, { port: 70_000 }, { port: 1.5 }]) {
      expect(parseBfiDiscovery(raw)).toBeNull();
    }
  });
});

describe('probeLocalRuntimes', () => {
  it('maps /v1/models to refs, sends the bearer, and skips blank endpoints', async () => {
    const fetchImpl = vi.fn<FetchLike>(async (url, init) => {
      expect(url).toBe('http://127.0.0.1:11435/v1/models');
      expect(init?.headers).toEqual(expect.objectContaining({ authorization: 'Bearer desk' }));
      expect(init?.redirect).toBe('error');
      return json({ data: [{ id: 'qwen3-8b', owned_by: 'bfi' }, { id: 42 }] });
    });
    const probes = await probeLocalRuntimes(fetchImpl, {
      'bfi-serve': { baseUrl: 'http://127.0.0.1:11435/v1', token: 'desk' },
      ollama: { baseUrl: '' },
      'kimi-code': { baseUrl: 'https://api.kimi.com/coding/v1' },
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(probes).toEqual([
      {
        provider: 'bfi-serve',
        endpoint: { baseUrl: 'http://127.0.0.1:11435/v1', token: 'desk' },
        reachable: true,
        // bfi grammar-constrains tools for every model it serves.
        models: [{ ref: 'local/bfi-serve/qwen3-8b', provider: 'bfi-serve', model: 'qwen3-8b', tools: true }],
      },
    ]);
  });

  it('never probes the in-page engine over HTTP, even with an endpoint', async () => {
    const fetchImpl = vi.fn<FetchLike>(async () => json({ data: [{ id: 'gemini-nano' }] }));
    const probes = await probeLocalRuntimes(fetchImpl, { browser: { baseUrl: BROWSER_ENGINE_BASE_URL } });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(probes).toEqual([]);
  });

  it('reads a dead, failing or malformed runtime as unreachable, never throwing', async () => {
    const fetchImpl = vi.fn<FetchLike>(async (url) => {
      if (url.includes('11434')) throw new TypeError('fetch failed');
      if (url.includes('1919')) return new Response('nope', { status: 500 });
      return new Response('not json', { status: 200 });
    });
    const probes = await probeLocalRuntimes(fetchImpl, {
      ollama: { baseUrl: 'http://127.0.0.1:11434' },
      freetoken: { baseUrl: 'http://127.0.0.1:1919' },
      'bfi-serve': { baseUrl: 'http://127.0.0.1:2000' },
    });
    expect(probes.map((p) => [p.provider, p.reachable, p.models.length])).toEqual([
      ['bfi-serve', false, 0],
      ['ollama', false, 0],
      ['freetoken', false, 0],
    ]);
  });

  it("learns Ollama tool support from /api/show and the SERVED window from /api/ps, and drops embedding-only models", async () => {
    const fetchImpl = vi.fn<FetchLike>(async (url, init) => {
      if (url.endsWith('/v1/models')) return json({ data: [{ id: 'qwen3:8b' }, { id: 'gemma:2b' }, { id: 'coder' }, { id: 'nomic-embed-text' }, { id: 'old' }] });
      if (url.endsWith('/api/ps'))
        return json({ models: [{ name: 'qwen3:8b', model: 'qwen3:8b', context_length: 8_192 }, { name: 'coder', model: 'coder', context_length: 65_536 }] });
      const { model } = JSON.parse(String(init?.body)) as { model: string };
      if (model === 'qwen3:8b') return json({ capabilities: ['completion', 'tools'], model_info: { 'qwen3.context_length': 40_960 } });
      if (model === 'gemma:2b') return json({ capabilities: ['completion'], model_info: { 'gemma.context_length': 8_192 } });
      // A Modelfile `num_ctx` is what OUR (option-less) requests load with — whatever
      // window another client loaded it at.
      if (model === 'coder') return json({ capabilities: ['completion', 'tools'], model_info: { 'qwen3moe.context_length': 262_144 }, parameters: 'stop "<|im_end|>"\nnum_ctx                        16384\ntemperature 0.7' });
      if (model === 'nomic-embed-text') return json({ capabilities: ['embedding'] });
      return new Response('', { status: 404 });
    });
    const [ollama] = await probeLocalRuntimes(fetchImpl, { ollama: { baseUrl: 'http://127.0.0.1:11434' } }, { capabilities: true });
    expect(ollama!.models).toEqual([
      // Loaded: the window it is serving, not the 40,960 it was trained for.
      { ref: 'local/ollama/qwen3:8b', provider: 'ollama', model: 'qwen3:8b', tools: true, contextTokens: 8_192 },
      // Not loaded: Ollama's default load window, capped by the trained one.
      { ref: 'local/ollama/gemma:2b', provider: 'ollama', model: 'gemma:2b', contextTokens: 4_096 },
      { ref: 'local/ollama/coder', provider: 'ollama', model: 'coder', tools: true, contextTokens: 16_384 },
      // No card at all: listed, but never trusted with tools.
      { ref: 'local/ollama/old', provider: 'ollama', model: 'old' },
    ]);
  });

  it('asks for no capability cards unless the caller needs them', async () => {
    const fetchImpl = vi.fn<FetchLike>(async () => json({ data: [{ id: 'a' }, { id: 'b' }] }));
    await probeLocalRuntimes(fetchImpl, { ollama: { baseUrl: 'http://127.0.0.1:11434' } });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("does not list bfi's models twice when bfi answers on the Ollama port", async () => {
    const fetchImpl = vi.fn<FetchLike>(async () => json({ data: [{ id: 'qwen3-8b', owned_by: 'bfi' }] }));
    const both = await probeLocalRuntimes(fetchImpl, {
      ollama: { baseUrl: 'http://127.0.0.1:11434' },
      'bfi-serve': { baseUrl: 'http://127.0.0.1:11434' },
    });
    expect(both.flatMap((p) => p.models.map((m) => m.ref))).toEqual(['local/bfi-serve/qwen3-8b']);
    // Synapse not configured (e.g. a browser that cannot read bfi.json): still servable.
    const ollamaOnly = await probeLocalRuntimes(fetchImpl, { ollama: { baseUrl: 'http://127.0.0.1:11434' } });
    expect(ollamaOnly.flatMap((p) => p.models.map((m) => m.ref))).toEqual(['local/ollama/qwen3-8b']);
  });
});

describe('createLocalRuntimeProber', () => {
  it('memoizes within the TTL, re-probes on fresh, expiry or a settings change', async () => {
    let t = 0;
    const fetchImpl = vi.fn<FetchLike>(async () => json({ data: [{ id: 'm' }] }));
    const prober = createLocalRuntimeProber(fetchImpl, { ttlMs: 1_000, now: () => t });
    const a = { ollama: { baseUrl: 'http://127.0.0.1:11434' } };
    await prober.probe(a);
    await prober.probe(a);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    await prober.probe(a, { fresh: true });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    t = 2_000;
    await prober.probe(a);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    await prober.probe({ ollama: { baseUrl: 'http://127.0.0.1:11999' } });
    expect(fetchImpl).toHaveBeenCalledTimes(4);
    prober.invalidate();
    await prober.probe({ ollama: { baseUrl: 'http://127.0.0.1:11999' } });
    expect(fetchImpl).toHaveBeenCalledTimes(5);
  });
});
