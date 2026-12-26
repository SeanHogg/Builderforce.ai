import { describe, expect, it, vi } from 'vitest';
import { cpuRetryIsOurs } from './bfiCpuRetry';
import type { BfiModule } from './bfiEngine';
import { BFI_EMBED_BATCH, createBfiEmbedder, parseEmbeddings, type BfiEmbedEngine } from './bfiEmbedder';
import { bfiError } from './bfiErrors';
import type { HfModelStore } from './hfModelStore';

/**
 * The embedding twin of `bfiEngine.ts` against a fake `bfi` module. Load-bearing:
 *
 *  - the engine is created on the CPU backend (the GPU-resident one reads back logits only),
 *    loads the catalog's row for the declared model with no prefix cache, and is reused;
 *  - the width and the recipe come from the engine's response, never from a constant;
 *  - a model that is not downloaded, or an addon with no `embed`, fails with its own reason;
 *  - a trap or a lost device drops the engine, so the next call starts a fresh one.
 */

const MODEL = 'bonsai-4b-q1_0';
const REF = `local/bfi/${MODEL}`;

function response(count: number, dimensions = 3, revision = 'r1'): string {
  return JSON.stringify({
    object: 'list',
    data: Array.from({ length: count }, (_, index) => ({ object: 'embedding', index, embedding: Array.from({ length: dimensions }, (__, d) => index + d) })),
    usage: { prompt_tokens: count, total_tokens: count },
    bfi: { dimensions, pooling: 'last-token', normalised: true, revision },
  });
}

function fakeStore(ready: string[]): Pick<HfModelStore, 'status' | 'open'> {
  return {
    status: vi.fn(async (ref: string) => (ready.includes(ref) ? ('ready' as const) : ('absent' as const))),
    open: vi.fn(async () => ({ stream: new ReadableStream<Uint8Array>({ start: (c) => c.close() }), bytes: 42 })),
  };
}

function fakeBfi(embed?: BfiEmbedEngine['embed']) {
  const instance: BfiEmbedEngine & { load: ReturnType<typeof vi.fn>; dispose: ReturnType<typeof vi.fn> } = {
    load: vi.fn(async () => ({})),
    ...(embed ? { embed: vi.fn(embed) } : {}),
    unload: vi.fn(),
    dispose: vi.fn(),
  };
  const create = vi.fn(async () => instance);
  const support = vi.fn<() => Promise<object>>(async () => ({}));
  const module = { BfiEngine: { create, support, contextFor: vi.fn() } } as unknown as BfiModule;
  return { module, instance, create, support };
}

const answer: NonNullable<BfiEmbedEngine['embed']> = async (json) => response((JSON.parse(json) as { input: string[] }).input.length);

describe('createBfiEmbedder', () => {
  it('creates a CPU engine, loads the declared model with no prefix cache, and reuses it', async () => {
    const { module, instance, create } = fakeBfi(answer);
    const store = fakeStore([REF]);
    const embedder = createBfiEmbedder({ loadBfi: async () => module, store, model: MODEL });
    const first = await embedder.embed(['a', 'b']);
    const second = await embedder.embed(['c']);
    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith({ backend: 'cpu' });
    expect(store.open).toHaveBeenCalledWith(REF);
    expect(instance.load).toHaveBeenCalledTimes(1);
    const options = instance.load.mock.calls[0]![3] as { prefixCacheBudgetBytes: number; kvBudgetBytes: number };
    expect(options.prefixCacheBudgetBytes).toBe(0);
    // Bonsai 4B: 36 layers × 8 KV heads × 128 × K+V × f32 × (1024 + 1) tokens.
    expect(options.kvBudgetBytes).toBe(36 * 8 * 128 * 2 * 4 * 1025);
    expect(first.vectors).toHaveLength(2);
    expect(second.vectors).toHaveLength(1);
  });

  it('reports the width and the recipe the ENGINE returned', async () => {
    const { module, support } = fakeBfi(async (json) => response((JSON.parse(json) as { input: string[] }).input.length, 5, 'r4'));
    support.mockResolvedValue({ embedding: { revision: 'r4', pooling: 'last-token', normalised: true } });
    const out = await createBfiEmbedder({ loadBfi: async () => module, store: fakeStore([REF]), model: MODEL }).embed(['a']);
    expect(out).toMatchObject({ dimensions: 5, pooling: 'last-token', normalised: true, revision: 'r4' });
    expect(out.vectors[0]).toBeInstanceOf(Float32Array);
    expect(out.vectors[0]).toHaveLength(5);
  });

  it('feeds the engine in batches and keeps the order', async () => {
    const seen: number[] = [];
    const { module } = fakeBfi(async (json) => {
      const input = (JSON.parse(json) as { input: string[] }).input;
      seen.push(input.length);
      return response(input.length);
    });
    const texts = Array.from({ length: BFI_EMBED_BATCH + 3 }, (_, i) => `t${i}`);
    const out = await createBfiEmbedder({ loadBfi: async () => module, store: fakeStore([REF]), model: MODEL }).embed(texts);
    expect(seen).toEqual([BFI_EMBED_BATCH, 3]);
    expect(out.vectors).toHaveLength(texts.length);
  });

  it('says so when the model is not downloaded, without loading the module', async () => {
    const loadBfi = vi.fn(async () => fakeBfi(answer).module);
    const embedder = createBfiEmbedder({ loadBfi, store: fakeStore([]), model: MODEL });
    expect(await embedder.downloaded()).toBe(false);
    await expect(embedder.embed(['a'])).rejects.toThrow(/not downloaded/);
    expect(loadBfi).not.toHaveBeenCalled();
  });

  it('refuses a model the catalog does not know', async () => {
    const embedder = createBfiEmbedder({ loadBfi: async () => fakeBfi(answer).module, store: fakeStore([]), model: 'no-such-model' });
    await expect(embedder.embed(['a'])).rejects.toThrow(/not in the local model catalog/);
  });

  it('names an addon with no embed call, and frees the engine it made', async () => {
    const { module, instance } = fakeBfi();
    const embedder = createBfiEmbedder({ loadBfi: async () => module, store: fakeStore([REF]), model: MODEL });
    await expect(embedder.embed(['a'])).rejects.toThrow(/bfi_embed_unsupported/);
    expect(instance.dispose).toHaveBeenCalled();
    expect(instance.load).not.toHaveBeenCalled();
  });

  it('drops the engine on a lost device, so the next call starts a fresh one', async () => {
    let calls = 0;
    const { module, instance, create } = fakeBfi(async (json) => {
      if (++calls === 1) throw new Error('webgpu_unavailable: the GPU device was lost');
      return response((JSON.parse(json) as { input: string[] }).input.length);
    });
    const embedder = createBfiEmbedder({ loadBfi: async () => module, store: fakeStore([REF]), model: MODEL });
    await expect(embedder.embed(['a'])).rejects.toThrow(/webgpu_unavailable/);
    await embedder.embed(['a']);
    expect(create).toHaveBeenCalledTimes(2);
    expect(instance.dispose).toHaveBeenCalledTimes(1);
  });

  it('regression: a dispose that throws while dropping the engine is reported, not swallowed', async () => {
    const { module, instance } = fakeBfi(async () => {
      throw new Error('webgpu_unavailable: the GPU device was lost');
    });
    instance.dispose.mockImplementation(() => {
      throw new Error('dispose blew up');
    });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const embedder = createBfiEmbedder({ loadBfi: async () => module, store: fakeStore([REF]), model: MODEL });
      await expect(embedder.embed(['a'])).rejects.toThrow(/webgpu_unavailable/);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('bfi unload failed'));
    } finally {
      warn.mockRestore();
    }
  });

  it('regression: a file the engine does not embed with is a 422 by its code, without a GPU retry within the request', async () => {
    const refused = new Error('embedding_refused: this file states no pooling: see the docs');
    expect(bfiError(refused)).toMatchObject({ status: 422, code: 'embedding_refused', message: refused.message });
    for (const asked of ['auto', 'webgpu', 'cpu'] as const) expect(cpuRetryIsOurs(refused, asked, { supported: true, f16: false, maxBufferBytes: 1 }), asked).toBe(false);

    const { module, instance, create } = fakeBfi(async () => Promise.reject(refused));
    const embedder = createBfiEmbedder({ loadBfi: async () => module, store: fakeStore([REF]), model: MODEL });
    await expect(embedder.embed(['a'])).rejects.toBe(refused);
    expect(create.mock.calls).toHaveLength(1);
    expect(instance.load).toHaveBeenCalledTimes(1);
    // A later call opens the file again so a replacement can be used.
    await expect(embedder.embed(['a'])).rejects.toBe(refused);
    expect(create.mock.calls).toHaveLength(2);
    expect(instance.load).toHaveBeenCalledTimes(2);
  });

  it('runs one call at a time', async () => {
    let running = 0;
    let peak = 0;
    const { module } = fakeBfi(async (json) => {
      peak = Math.max(peak, ++running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running--;
      return response((JSON.parse(json) as { input: string[] }).input.length);
    });
    const embedder = createBfiEmbedder({ loadBfi: async () => module, store: fakeStore([REF]), model: MODEL });
    await Promise.all([embedder.embed(['a']), embedder.embed(['b']), embedder.embed(['c'])]);
    expect(peak).toBe(1);
  });
});

describe('parseEmbeddings', () => {
  it('rejects a response that does not hold one vector per input at the stated width', () => {
    expect(() => parseEmbeddings(response(2), 3)).toThrow(/expected 3/);
    expect(() => parseEmbeddings(JSON.stringify({ data: [{ index: 0, embedding: [1] }], bfi: { dimensions: 2 } }), 1)).toThrow(/not 2 wide/);
    expect(() => parseEmbeddings(JSON.stringify({ data: [], bfi: { dimensions: 0 } }), 0)).toThrow();
  });
});
