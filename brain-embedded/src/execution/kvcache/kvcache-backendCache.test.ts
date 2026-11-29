import { describe, expect, it } from 'vitest';
import { createMockBackend } from '../src/inference/backends/mock';
import { withPrefixCache } from './backendCache';
import { createPrefixStore } from './prefixStore';
import type {
  BackendContext,
  ChatMessage,
  GenerateOptions,
  InferenceBackend,
  KvState,
  KvStatePort,
  ModelRef,
} from '../src/inference/types';
import type { CompatibilityParts } from './types';

const ctx: BackendContext = { log: () => {}, sharedArrayBuffer: false, wasmSimd: false, webgpu: false };
const ref: ModelRef = { id: 'test/model-q4', paramsB: 1, quantization: 'q4' };
const weights = () => new Uint8Array([1, 2, 3, 4]).buffer as ArrayBuffer;

const sys: ChatMessage = { role: 'system', content: 'You are a careful assistant with a long shared preamble.' };
const ask = (q: string): ChatMessage[] => [sys, { role: 'user', content: q }];

async function run(backend: InferenceBackend, messages: ChatMessage[], options?: GenerateOptions) {
  const out: string[] = [];
  for await (const { token } of backend.generate(messages, { maxTokens: 6, ...options })) out.push(token);
  return out;
}

async function loadedMock() {
  const mock = createMockBackend({ msPerToken: 0 });
  await mock.load(ref, weights(), ctx);
  return mock;
}

describe('withPrefixCache', () => {
  it('reuses a stored prefix on a repeated prompt and reports the reused tokens', async () => {
    const mock = await loadedMock();
    const cached = withPrefixCache(mock, { store: createPrefixStore({ maxBytes: 1_000_000 }) });
    await run(cached, ask('first question'));
    expect(cached.takeGenerationExtras?.()).toEqual({ prefixTokensReused: 0 });
    const afterFirst = mock.prefilledTokens;

    await run(cached, ask('first question'));
    const promptLen = Array.from(await mock.kv.tokenize(ask('first question'))).length;
    // identical prompt: everything but the final token is restored
    expect(cached.takeGenerationExtras?.()).toEqual({ prefixTokensReused: promptLen });
    expect(mock.prefilledTokens - afterFirst).toBe(1);
  });

  it('reuses a stored conversation as the prefix of its continuation, and not for an unrelated prompt', async () => {
    const mock = await loadedMock();
    const cached = withPrefixCache(mock, { store: createPrefixStore({ maxBytes: 1_000_000 }) });
    const first = ask('alpha');
    await run(cached, first);
    cached.takeGenerationExtras?.();
    const storedLen = (await mock.kv.tokenize(first)).length;

    const next: ChatMessage[] = [...first, { role: 'assistant', content: 'reply' }, { role: 'user', content: 'more' }];
    await run(cached, next);
    expect(cached.takeGenerationExtras?.()).toEqual({ prefixTokensReused: storedLen });

    await run(cached, ask('omega')); // same preamble, different tail: not an exact stored prefix
    expect(cached.takeGenerationExtras?.()).toEqual({ prefixTokensReused: 0 });
  });

  it('regression: generated tokens are identical with the cache on and off', async () => {
    const plain = await loadedMock();
    const cachedBackend = await loadedMock();
    const cached = withPrefixCache(cachedBackend, { store: createPrefixStore({ maxBytes: 1_000_000 }) });
    for (const q of ['one', 'one', 'one two', 'one', 'three']) {
      expect(await run(cached, ask(q))).toEqual(await run(plain, ask(q)));
    }
  });

  it('regression: passes through unchanged when the backend has no kv port', async () => {
    const mock = await loadedMock();
    const noKv: InferenceBackend = {
      kind: 'mock',
      probe: () => mock.probe(),
      load: (m, w, c) => mock.load(m, w, c),
      generate: (m, o) => mock.generate(m, o),
      dispose: () => mock.dispose(),
    };
    const store = createPrefixStore({ maxBytes: 1_000_000 });
    const cached = withPrefixCache(noKv, { store });
    expect(await run(cached, ask('x'))).toEqual(await run(noKv, ask('x')));
    expect(store.size).toBe(0);
    expect(cached.takeGenerationExtras?.()).toEqual({});
  });

  it('keeps stored states inside the byte bound (eviction)', async () => {
    const mock = createMockBackend({ msPerToken: 0, kvBytesPerToken: 10 });
    await mock.load(ref, weights(), ctx);
    const promptLen = (await mock.kv.tokenize(ask('q0'))).length;
    const store = createPrefixStore({ maxBytes: promptLen * 10 * 2 + 5 }); // room for two states
    const cached = withPrefixCache(mock, { store });
    for (const q of ['q0', 'q1', 'q2', 'q3']) await run(cached, [{ role: 'user', content: q.repeat(40) }]);
    expect(store.bytes).toBeLessThanOrEqual(store.maxBytes);
    expect(store.size).toBeLessThanOrEqual(2);
    expect(store.size).toBeGreaterThan(0);
  });

  it('regression: a snapshot or restore failure is reported and decoding continues', async () => {
    const mock = await loadedMock();
    const reports: string[] = [];
    const broken: InferenceBackend = Object.create(mock, {
      kv: {
        value: {
          ...mock.kv,
          compatibility: () => mock.kv.compatibility(),
          snapshot: async () => {
            throw new Error('disk full');
          },
        },
      },
    });
    const cached = withPrefixCache(broken, { store: createPrefixStore(), report: (m) => reports.push(m) });
    expect((await run(cached, ask('x'))).length).toBe(6);
    expect(reports.join('\n')).toContain('disk full');
  });
});

/** A fake backend whose compatibility parts we can change, counting restores. */
function fakeKvBackend() {
  const parts: CompatibilityParts = {
    modelId: 'm',
    weightsHash: 'w',
    tokenizerId: 't',
    positionalConfig: 'p',
    attentionConfig: 'a',
  };
  let restores = 0;
  let last: number[] = [];
  const kv: KvStatePort = {
    compatibility: () => ({ ...parts }),
    tokenize: (messages) => {
      last = Array.from(messages.map((m) => m.content).join('|'), (c) => c.charCodeAt(0));
      return last;
    },
    snapshot: async (upTo): Promise<KvState> => ({ tokens: last.slice(0, upTo), data: null, bytes: upTo }),
    restore: async () => {
      restores++;
    },
  };
  const backend: InferenceBackend = {
    kind: 'mock',
    kv,
    probe: async () => ({ kind: 'mock', available: true, wasmSimd: false, webgpu: false }),
    load: async () => {},
    async *generate() {
      yield { token: 'a', index: 0 };
    },
    dispose: async () => {},
  };
  return { backend, parts, restores: () => restores };
}

describe('withPrefixCache compatibility', () => {
  const messages: ChatMessage[] = [{ role: 'user', content: 'hello world' }];

  it('restores when every compatibility part matches', async () => {
    const fake = fakeKvBackend();
    const cached = withPrefixCache(fake.backend, { store: createPrefixStore() });
    await run(cached, messages);
    await run(cached, messages);
    expect(fake.restores()).toBe(1);
  });

  for (const part of ['modelId', 'weightsHash', 'tokenizerId', 'positionalConfig', 'attentionConfig'] as const) {
    it(`regression: never restores when ${part} differs`, async () => {
      const fake = fakeKvBackend();
      const cached = withPrefixCache(fake.backend, { store: createPrefixStore() });
      await run(cached, messages); // stored under the original key
      fake.parts[part] = `${fake.parts[part]}-changed`;
      await run(cached, messages);
      expect(fake.restores()).toBe(0);
      expect(cached.takeGenerationExtras?.()).toEqual({ prefixTokensReused: 0 });
    });
  }
});
