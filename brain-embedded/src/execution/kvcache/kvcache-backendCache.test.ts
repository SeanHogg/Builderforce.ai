import { describe, expect, it } from 'vitest';
import type { ChatCompletionsRequest, PageEngine } from '../../pageEngines/types';
import { withPrefixCache, withPrefixCaches } from './backendCache';
import { createMockKvEngine } from './mockKvEngine.testkit';
import { createPrefixStore } from './prefixStore';
import type { CompatibilityParts, KvState, KvStatePort } from './types';

type Message = { role: string; content: string };

const sys: Message = { role: 'system', content: 'You are a careful assistant with a long shared preamble.' };
const ask = (q: string): ChatCompletionsRequest => ({ messages: [sys, { role: 'user', content: q }] });

async function run(engine: PageEngine, body: ChatCompletionsRequest, signal?: AbortSignal): Promise<string[]> {
  const out: string[] = [];
  for await (const chunk of await engine.chatCompletions(body, signal)) {
    const text = chunk.choices[0]?.delta.content;
    if (text) out.push(text);
  }
  return out;
}

/** `withPrefixCache` whose per-chat reuse is collected. */
function cachedWith(engine: PageEngine, maxBytes = 1_000_000) {
  const reuse: number[] = [];
  const cached = withPrefixCache(engine, { store: createPrefixStore({ maxBytes }), onReuse: (n) => reuse.push(n) });
  return { cached, reuse };
}

describe('withPrefixCache', () => {
  it('reuses a stored prefix on a repeated prompt and reports the reused tokens', async () => {
    const mock = createMockKvEngine();
    const { cached, reuse } = cachedWith(mock);
    await run(cached, ask('first question'));
    expect(reuse).toEqual([0]);
    const afterFirst = mock.prefilledTokens;

    await run(cached, ask('first question'));
    const promptLen = (await mock.kv.tokenize(ask('first question'))).length;
    // identical prompt: everything but the final token is restored
    expect(reuse).toEqual([0, promptLen]);
    expect(mock.prefilledTokens - afterFirst).toBe(1);
  });

  it('reuses a stored conversation as the prefix of its continuation, and not for an unrelated prompt', async () => {
    const mock = createMockKvEngine();
    const { cached, reuse } = cachedWith(mock);
    const first = ask('alpha');
    await run(cached, first);
    const storedLen = (await mock.kv.tokenize(first)).length;

    const next: ChatCompletionsRequest = {
      messages: [...(first.messages as Message[]), { role: 'assistant', content: 'reply' }, { role: 'user', content: 'more' }],
    };
    await run(cached, next);
    expect(reuse[1]).toBe(storedLen);

    await run(cached, ask('omega')); // same preamble, different tail: not an exact stored prefix
    expect(reuse[2]).toBe(0);
  });

  it('regression: generated chunks are identical with the cache on and off', async () => {
    const plain = createMockKvEngine();
    const { cached } = cachedWith(createMockKvEngine());
    for (const q of ['one', 'one', 'one two', 'one', 'three']) {
      expect(await run(cached, ask(q))).toEqual(await run(plain, ask(q)));
    }
  });

  it('regression: passes through unchanged when the engine has no kv port', async () => {
    const mock = createMockKvEngine();
    const noKv: PageEngine = {
      runtime: mock.runtime,
      baseUrl: mock.baseUrl,
      probe: () => mock.probe(),
      invalidate: () => mock.invalidate(),
      chatCompletions: (b, s) => mock.chatCompletions(b, s),
    };
    const store = createPrefixStore({ maxBytes: 1_000_000 });
    const reuse: number[] = [];
    const cached = withPrefixCache(noKv, { store, onReuse: (n) => reuse.push(n) });
    expect(await run(cached, ask('x'))).toEqual(await run(noKv, ask('x')));
    expect(store.size).toBe(0);
    expect(reuse).toEqual([]);
  });

  it('keeps stored states inside the byte bound (eviction)', async () => {
    const mock = createMockKvEngine({ kvBytesPerToken: 10 });
    const one = (q: string): ChatCompletionsRequest => ({ messages: [{ role: 'user', content: q.repeat(40) }] });
    const promptLen = (await mock.kv.tokenize(one('q0'))).length;
    const store = createPrefixStore({ maxBytes: promptLen * 10 * 2 + 5 }); // room for two states
    const cached = withPrefixCache(mock, { store });
    for (const q of ['q0', 'q1', 'q2', 'q3']) await run(cached, one(q));
    expect(store.bytes).toBeLessThanOrEqual(store.maxBytes);
    expect(store.size).toBeLessThanOrEqual(2);
    expect(store.size).toBeGreaterThan(0);
  });

  it('regression: a snapshot or restore failure is reported and decoding continues', async () => {
    const mock = createMockKvEngine();
    const reports: string[] = [];
    const broken: PageEngine = Object.create(mock, {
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

  it('regression: a cache-path failure is reported with the engine runtime it belongs to', async () => {
    const mock = createMockKvEngine();
    const reports: Array<[string, string]> = [];
    const broken: PageEngine = Object.create(mock, {
      kv: { value: { ...mock.kv, tokenize: () => Promise.reject(new Error('no tokenizer')) } },
    });
    const cached = withPrefixCache(broken, { store: createPrefixStore(), report: (m, runtime) => reports.push([m, runtime]) });
    expect((await run(cached, ask('x'))).length).toBe(6);
    expect(reports).toEqual([[expect.stringContaining('no tokenizer'), 'bfi']]);
  });

  it('regression: an aborted completion is never stored', async () => {
    const mock = createMockKvEngine();
    const store = createPrefixStore({ maxBytes: 1_000_000 });
    const cached = withPrefixCache(mock, { store });
    const controller = new AbortController();
    controller.abort();
    await run(cached, ask('x'), controller.signal);
    expect(store.size).toBe(0);
  });

  it('regression: the decorated engine still delegates probe, invalidate and its identity', async () => {
    const mock = createMockKvEngine();
    const { cached } = cachedWith(mock);
    expect(cached.runtime).toBe('bfi');
    expect(cached.kv).toBe(mock.kv);
    expect(await cached.probe()).toBeNull();
  });
});

describe('withPrefixCaches', () => {
  it('shares one store across engines and leaves a no-kv engine untouched', async () => {
    const a = createMockKvEngine();
    const plain: PageEngine = { runtime: 'webllm', baseUrl: 'http://webllm.local', probe: async () => null, invalidate: () => {}, chatCompletions: async () => (async function* () {})() };
    const store = createPrefixStore({ maxBytes: 1_000_000 });
    const [cachedA, cachedPlain] = withPrefixCaches([a, plain], { store });
    await run(cachedA!, ask('q'));
    expect(store.size).toBe(1);
    expect(cachedPlain!.kv).toBeUndefined();
    expect(await run(cachedPlain!, ask('q'))).toEqual([]);
  });
});

/** A fake engine whose compatibility parts we can change, counting restores. */
function fakeKvEngine() {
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
    tokenize: (body) => {
      last = Array.from((body.messages as Message[]).map((m) => m.content).join('|'), (c) => c.charCodeAt(0));
      return last;
    },
    snapshot: async (upTo): Promise<KvState> => ({ tokens: last.slice(0, upTo), data: null, bytes: upTo }),
    restore: async () => {
      restores++;
    },
  };
  const engine: PageEngine = {
    runtime: 'bfi',
    baseUrl: 'http://bfi.local',
    kv,
    probe: async () => null,
    invalidate: () => {},
    chatCompletions: async () =>
      (async function* () {
        yield { choices: [{ index: 0, delta: { content: 'a' }, finish_reason: null }] };
      })(),
  };
  return { engine, parts, restores: () => restores };
}

describe('withPrefixCache compatibility', () => {
  const body: ChatCompletionsRequest = { messages: [{ role: 'user', content: 'hello world' }] };

  it('restores when every compatibility part matches', async () => {
    const fake = fakeKvEngine();
    const cached = withPrefixCache(fake.engine, { store: createPrefixStore() });
    await run(cached, body);
    await run(cached, body);
    expect(fake.restores()).toBe(1);
  });

  for (const part of ['modelId', 'weightsHash', 'tokenizerId', 'positionalConfig', 'attentionConfig'] as const) {
    it(`regression: never restores when ${part} differs`, async () => {
      const fake = fakeKvEngine();
      const reuse: number[] = [];
      const cached = withPrefixCache(fake.engine, { store: createPrefixStore(), onReuse: (n) => reuse.push(n) });
      await run(cached, body); // stored under the original key
      fake.parts[part] = `${fake.parts[part]}-changed`;
      await run(cached, body);
      expect(fake.restores()).toBe(0);
      expect(reuse).toEqual([0, 0]);
    });
  }
});
