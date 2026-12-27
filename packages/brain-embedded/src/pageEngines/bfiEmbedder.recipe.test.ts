import { describe, expect, it, vi } from 'vitest';
import { createBfiEmbedder } from './bfiEmbedder';
import type { BfiModule } from './bfiModule';

/** What an engine says of its vectors besides the numbers: the recipe of every batch, what it cut, and what it refuses. */
const MODEL = 'bonsai-4b-q1_0';
interface Said { revision?: string; pooling?: string; normalised?: boolean; cut?: number[]; dimensions?: number }

function embedderOver(says: (batch: number) => Said, module: { support?: () => Promise<object>; wasm?: true } = {}, open?: () => Promise<never>, model = MODEL) {
  let batch = 0;
  const instance = {
    load: vi.fn(async () => ({})), unload: vi.fn(), dispose: vi.fn(),
    embed: vi.fn(async (json: string) => {
      const { cut, dimensions = 2, ...recipe } = says(batch++);
      const { input } = JSON.parse(json) as { input: string[] };
      return JSON.stringify({
        data: input.map((_, index) => ({ index, embedding: [index, ...Array<number>(dimensions - 1).fill(1)], ...(cut?.[index] ? { cut_tokens: cut[index] } : {}) })),
        bfi: { dimensions, pooling: 'last-token', normalised: true, revision: 'r1', ...recipe },
      });
    }),
  };
  const create = vi.fn(async () => instance);
  const loadBfi = async () => ({ ...(module.wasm ? { wasm: true } : {}), BfiEngine: { create, support: module.support ?? (async () => ({})) } }) as unknown as BfiModule;
  const store = {
    status: async () => 'ready' as const,
    open: open ?? (async () => ({ stream: new ReadableStream<Uint8Array>({ start: (c) => c.close() }), bytes: 1 })),
  };
  return { embedder: createBfiEmbedder({ loadBfi, store, model, batch: 2 }), instance, create };
}

describe('the recipe of an answer', () => {
  it('regression: a later batch with another recipe refuses the whole answer', async () => {
    for (const other of [{ revision: 'r2' }, { pooling: 'mean' }, { normalised: false }]) {
      const { embedder } = embedderOver((batch) => (batch === 0 ? {} : other));
      await expect(embedder.embed(['a', 'b', 'c'])).rejects.toThrow(`the ${Object.keys(other)[0]} changed between batches`);
    }
  });

  it('regression: vectors of the wasm engine say so', async () => {
    expect((await embedderOver(() => ({}), { wasm: true }).embedder.embed(['a'])).wasm).toBe(true);
    expect('wasm' in await embedderOver(() => ({})).embedder.embed(['a'])).toBe(false);
  });
});

describe('what an engine cut', () => {
  const later = { support: async () => ({ embedding: { revision: 'r1', pooling: 'last-token', normalised: true }, embeddingModels: {} }) };

  it('regression: is per text and in order; a text it says nothing of was read whole', async () => {
    const { embedder } = embedderOver((batch) => ({ cut: batch === 0 ? [0, 9] : [4] }), later);
    expect((await embedder.embed(['a', 'b', 'c'])).cutTokens).toEqual([0, 9, 4]);
  });

  it('regression: only a successful legacy probe implies r1, a failed probe retries before loading', async () => {
    expect('cutTokens' in await embedderOver(() => ({})).embedder.embed(['a'])).toBe(false);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const support = vi.fn<() => Promise<object>>()
        .mockRejectedValueOnce(new Error('no record'))
        .mockResolvedValueOnce(undefined as unknown as object)
        .mockResolvedValue({ embedding: { revision: 'r4', pooling: 'last-token', normalised: true }, embeddingModels: {} });
      const { embedder, create } = embedderOver(() => ({ revision: 'r4' }), { support });
      await expect(embedder.embed(['a'])).rejects.toThrow('no record');
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('no record'));
      await expect(embedder.embed(['a'])).rejects.toThrow('missing support record');
      expect(create).not.toHaveBeenCalled();
      expect(await embedder.embed(['a'])).toMatchObject({ revision: 'r4', cutTokens: [0] });
      expect(support).toHaveBeenCalledTimes(3);
      expect(create).toHaveBeenCalledTimes(1);
    } finally {
      warn.mockRestore();
    }
  });
});

describe('the declared host recipe', () => {
  const states = (revision: string) => async () => ({ embedding: { revision, pooling: 'last-token', normalised: true } });
  it('regression: a chat GGUF outside the index defaults uses general host checks and its own file', async () => {
    const model = 'bonsai-1.7b-q1_0';
    const open = vi.fn(async () => { throw new Error('file unavailable'); });
    const missing = embedderOver(() => ({}), {}, open, model);
    await expect(missing.embedder.embed(['a'])).rejects.toThrow('file unavailable');
    expect(open).toHaveBeenCalledWith('local/bfi/' + model);
    const run = (announced: string, answer: string) =>
      embedderOver(() => ({ revision: answer }), { support: states(announced) }, undefined, model).embedder.embed(['a']);
    await expect(run('r4', 'r4')).resolves.toMatchObject({ revision: 'r4', dimensions: 2 });
    await expect(run('r4', 'r2')).rejects.toThrow(/changed its recipe/);
    await expect(run('r4-web', 'r4-web')).rejects.toThrow(/not the declared one/);
  });
  it('regression: Qwen still needs its own r3 entry on native hosts and is outside the browser chain', async () => {
    const qwen = (revision?: string, wasm = false, dimensions = 1024) => embedderOver(() => ({ revision: 'r3', dimensions }), {
      ...(wasm ? { wasm: true } : {}),
      support: async () => ({
        embedding: { revision: 'r4', pooling: 'last-token', normalised: true },
        embeddingModels: revision ? { 'qwen3-embedding-0.6b': { revision, pooling: 'last-token', normalised: true } } : {},
      }),
    }, undefined, 'qwen3-embedding-0.6b-q8_0').embedder;
    await expect(qwen().embed(['a'])).rejects.toThrow(/does not state how/);
    await expect(qwen('r3-web').embed(['a'])).rejects.toThrow(/not the declared one/);
    await expect(qwen('r3-web', true).embed(['a'])).rejects.toThrow(/on this host/);
    await expect(qwen('r3', false, 2).embed(['a'])).rejects.toThrow(/2 dimensions, expected 1024/);
    const valid = await qwen('r3').embed(['a']);
    expect(valid.revision).toBe('r3');
    expect(valid.vectors[0]).toHaveLength(1024);
  });
  for (const [wasm, own, other] of [[false, 'r4', 'r4-web'], [true, 'r4-web', 'r4']] as const) {
    it(`regression: only ${own} can label the new Bonsai vectors on this host`, async () => {
      const host = wasm ? { wasm } : {};
      const make = (revision: string, answer: string) => embedderOver(() => ({ revision: answer }), { ...host, support: states(revision) });
      expect((await make(own, own).embedder.embed(['a', 'b', 'c'])).revision).toBe(own);
      expect((await make('r2', 'r2').embedder.embed(['a'])).revision).toBe('r2');
      await expect(make(own, 'r2').embedder.embed(['a'])).rejects.toThrow(/changed its recipe/);
      const wrong = make(other, other);
      await expect(wrong.embedder.embed(['a'])).rejects.toThrow(/not the declared one/);
      expect(wrong.create).not.toHaveBeenCalled();
      const missing = embedderOver(() => ({ revision: own }), { ...host, support: async () => ({ embeddingModels: {} }) });
      await expect(missing.embedder.embed(['a'])).rejects.toThrow(/no readable embedding recipe/);
    });
  }
});

describe('a refused model file', () => {
  it('regression: an engine that does not embed with it is dropped, so a replaced file is loaded anew', async () => {
    const { embedder, instance, create } = embedderOver((batch) => {
      if (batch === 0) throw new Error('embedding_refused: this file names end token 151645, and qwen3-embedding-0.6b is embedded with end token 151643');
      return {};
    });
    await expect(embedder.embed(['a'])).rejects.toThrow(/^embedding_refused: /);
    await embedder.embed(['a']);
    expect(create).toHaveBeenCalledTimes(2);
    expect(instance.dispose).toHaveBeenCalledTimes(1);
  });

  it('regression: a file the store does not open leaves no engine behind', async () => {
    const { embedder, instance } = embedderOver(() => ({}), {}, async () => { throw new Error('model_file_refused: another file'); });
    await expect(embedder.embed(['a'])).rejects.toThrow(/^model_file_refused: /);
    expect(instance.dispose).toHaveBeenCalledTimes(1);
  });
});
