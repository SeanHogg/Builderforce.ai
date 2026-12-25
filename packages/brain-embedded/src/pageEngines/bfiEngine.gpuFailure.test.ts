import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { localCatalogModel, localModelFit, type LocalDeviceSupport } from '@seanhogg/builderforce-local-inference';
import { chatErrorAction } from '../chatError';
import { BONSAI, contentChunk, fakeBfi, fakeStore, gpu, roomyCpu, streaming } from '../test/fakeBfi';
import type { BfiBackendAdvisor } from './bfiBackendAdvisor';
import { BFI_ENGINE_CREATE_TIMEOUT_MS } from './bfiCreate';
import { createBfiEmbedder } from './bfiEmbedder';
import { createBfiEngine, type BfiEngineInstance, type BfiEngineOptions, type BfiModule, type BfiPageEngine } from './bfiEngine';

/**
 * What the `bfi` page engine does when the GPU fails it: lost partway through an answer, lost for
 * the life of the process, never opening at all, or refusing one model. A turn always ends, the
 * queue is always freed, and the next turn runs wherever the model still fits.
 */

const REF = `local/bfi/${BONSAI}`;
const TURN = { model: BONSAI, messages: [{ role: 'user', content: 'x' }], stream: true };
const LOST = 'webgpu_unavailable: the GPU device was lost';
/** Just past the limit: the wait is added up once a second. */
const PAST_LIMIT = BFI_ENGINE_CREATE_TIMEOUT_MS + 2_000;
const both: LocalDeviceSupport = { ...gpu, backends: { cpu: roomyCpu } };
const cpuOnly: LocalDeviceSupport = { supported: false, reason: 'no adapter', f16: false, maxBufferBytes: 0, backends: { cpu: roomyCpu } };
/** The fit alone places a turn, so a model that fits both backends starts on the GPU. */
const fitOnly: BfiBackendAdvisor = { place: async (row, device) => ({ fit: localModelFit(row, device), observe: (chunks) => chunks }) };
const never = <T>(): Promise<T> => new Promise<T>(() => undefined);

const warned: string[] = [];
beforeEach(() => {
  warned.length = 0;
  vi.spyOn(console, 'warn').mockImplementation((line: unknown) => void warned.push(String(line)));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const reports = (part: string): string[] => warned.filter((line) => line.includes(part));

function engineOf(chat: BfiEngineInstance['chat'] = streaming) {
  return Object.assign(fakeBfi(chat).instance, { dispose: vi.fn() });
}

/** A page engine over `create`, on a device described by `support`. */
function pageEngine(support: () => LocalDeviceSupport, create: BfiModule['BfiEngine']['create'], options: Partial<BfiEngineOptions> = {}) {
  const { module } = fakeBfi(streaming, create);
  module.BfiEngine.support = async () => support();
  const engine = createBfiEngine({ loadBfi: async () => module, store: fakeStore([REF]), advisor: fitOnly, ...options });
  return { engine, created: () => vi.mocked(module.BfiEngine.create).mock.calls.map(([o]) => o?.backend) };
}

/** A `create` that opens these engines in order. */
const inOrder = (...engines: Array<Promise<BfiEngineInstance> | BfiEngineInstance>) => async () => engines.shift()!;

async function answerOf(engine: BfiPageEngine): Promise<string> {
  let text = '';
  for await (const chunk of await engine.chatCompletions(TURN)) text += chunk.choices[0]?.delta.content ?? '';
  return text;
}

describe('a GPU lost partway through an answer', () => {
  it.each(['already waiting in the queue', 'sent after the failure'])(
    'regression: ends that answer with an error, and a turn %s opens a fresh engine',
    async (when) => {
      let lose!: () => void;
      const lost = new Promise<never>((_resolve, reject) => (lose = () => reject(new Error(LOST))));
      const first = engineOf((_json, onChunk) => {
        onChunk(contentChunk('Hel'));
        return lost;
      });
      const { engine, created } = pageEngine(() => gpu, inOrder(first, engineOf()));
      const answer = (await engine.chatCompletions(TURN))[Symbol.asyncIterator]();
      expect((await answer.next()).value?.choices[0]?.delta.content).toBe('Hel');
      const waiting = when.startsWith('already') ? answerOf(engine) : undefined;
      await new Promise((resolve) => setTimeout(resolve, 0));
      lose();
      await expect(answer.next()).rejects.toMatchObject({ status: 503, code: 'webgpu_unavailable' });
      expect(await (waiting ?? answerOf(engine))).toBe('Hello');
      expect(created()).toEqual(['webgpu', 'webgpu']);
      expect(first.dispose).toHaveBeenCalledTimes(1);
    },
  );
});

describe('a native GPU lost for the life of the process', () => {
  const reason = 'the GPU device was lost (Unknown); restart the editor to use it again';
  const losing = (after: LocalDeviceSupport) => {
    let device: LocalDeviceSupport = after.backends ? both : gpu;
    const onGpu = engineOf(async () => {
      device = after;
      throw new Error(LOST);
    });
    return pageEngine(() => device, async (o) => (o?.backend === 'cpu' ? engineOf() : onGpu));
  };

  it('regression: the turns after it, a waiting one included, run on the CPU without asking for the GPU', async () => {
    const { engine, created } = losing({ ...cpuOnly, reason });
    const first = answerOf(engine);
    const waiting = answerOf(engine);
    await expect(first).rejects.toMatchObject({ status: 503, code: 'webgpu_unavailable' });
    expect(await waiting).toBe('Hello');
    expect(await answerOf(engine)).toBe('Hello');
    expect(created()).toEqual(['webgpu', 'cpu']);
  });

  it("regression: a model that needs the GPU is refused with the device's own reason, under a code the chat words", async () => {
    const { engine } = losing({ supported: false, reason, f16: false, maxBufferBytes: 0 });
    await expect(answerOf(engine)).rejects.toMatchObject({ code: 'webgpu_unavailable' });
    const refusal = await answerOf(engine).catch((e: unknown) => e);
    expect(refusal).toMatchObject({ status: 503, code: 'gpu_lost', message: `gpu_lost: ${reason}` });
    expect(chatErrorAction(refusal)).toEqual({ kind: 'local_engine_failed', engineCode: 'gpu_lost' });
  });
});

describe('an engine that never opens', () => {
  beforeEach(() => void vi.useFakeTimers());

  it('regression: the GPU is given up on for good: that turn fails, and the waiting and later ones use the CPU', async () => {
    const { engine, created } = pageEngine(() => both, (o) => (o?.backend === 'cpu' ? Promise.resolve(engineOf()) : never()));
    const failed = expect(answerOf(engine)).rejects.toMatchObject({ status: 503, code: 'webgpu_unavailable' });
    const waiting = answerOf(engine);
    await vi.advanceTimersByTimeAsync(PAST_LIMIT);
    await failed;
    expect(await waiting).toBe('Hello');
    expect(await answerOf(engine)).toBe('Hello');
    expect(created()).toEqual(['webgpu', 'cpu']);
    expect(reports('bfi load failed')).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('regression: a model that needs that GPU is refused with the reason, and no longer offered', async () => {
    const { engine, created } = pageEngine(() => gpu, () => never());
    expect((await engine.probe())?.models).toHaveLength(1);
    const failed = expect(answerOf(engine)).rejects.toMatchObject({ code: 'webgpu_unavailable' });
    await vi.advanceTimersByTimeAsync(PAST_LIMIT);
    await failed;
    await expect(answerOf(engine)).rejects.toMatchObject({ status: 503, code: 'gpu_lost', message: expect.stringContaining('did not settle') });
    expect(await engine.probe()).toBeNull();
    expect(created()).toEqual(['webgpu']);
  });

  it('regression: a CPU engine that never opens fails its turn as unavailable and frees the queue', async () => {
    const { engine } = pageEngine(() => cpuOnly, inOrder(never<BfiEngineInstance>(), engineOf()));
    const failed = expect(answerOf(engine)).rejects.toMatchObject({ status: 503, code: 'bfi_engine_unavailable' });
    const waiting = answerOf(engine);
    await vi.advanceTimersByTimeAsync(PAST_LIMIT);
    await failed;
    expect(await waiting).toBe('Hello');
  });

  it.each(['opens', 'refuses'])('regression: an engine that %s after the limit is freed or reported, never used', async (how) => {
    let settle!: () => void;
    const late = engineOf();
    const opening = new Promise<BfiEngineInstance>((resolve, reject) => {
      settle = () => (how === 'opens' ? resolve(late) : reject(new Error('opened too late')));
    });
    const { engine } = pageEngine(() => cpuOnly, inOrder(opening, engineOf()));
    const failed = expect(answerOf(engine)).rejects.toMatchObject({ status: 503 });
    await vi.advanceTimersByTimeAsync(PAST_LIMIT);
    await failed;
    settle();
    expect(await answerOf(engine)).toBe('Hello');
    expect(late.dispose).toHaveBeenCalledTimes(how === 'opens' ? 1 : 0);
    expect(late.chat).not.toHaveBeenCalled();
    expect(reports('opened too late')).toHaveLength(how === 'opens' ? 0 : 1);
  });

  it('regression: loading a model is not limited', async () => {
    const slow = engineOf();
    slow.load.mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve({ arch: 'qwen3', contextTokens: 8192, vocab: 1, params: 1 }), 10 * PAST_LIMIT)),
    );
    const { engine } = pageEngine(() => gpu, async () => slow);
    const answer = answerOf(engine);
    await vi.advanceTimersByTimeAsync(10 * PAST_LIMIT);
    expect(await answer).toBe('Hello');
  });

  it('regression: the embedder shares the limit, and its next call opens a fresh engine', async () => {
    const embedding = { data: [{ index: 0, embedding: [1] }], bfi: { dimensions: 1, pooling: 'last-token', normalised: true, revision: 'r1' } };
    const working = Object.assign(engineOf(), { embed: async () => JSON.stringify(embedding) });
    const { module } = fakeBfi(streaming, inOrder(never<BfiEngineInstance>(), working));
    const embedder = createBfiEmbedder({ loadBfi: async () => module, store: fakeStore([REF]), model: BONSAI });
    const failed = expect(embedder.embed(['a'])).rejects.toThrow('did not settle');
    const waiting = embedder.embed(['b']);
    await vi.advanceTimersByTimeAsync(PAST_LIMIT);
    await failed;
    expect((await waiting).dimensions).toBe(1);
  });
});

describe('a model the GPU refuses for a weight type it cannot run', () => {
  const refusal = 'unsupported_type: blk.0.attn_q.weight is Q4_K';
  const refusing = () => {
    const engine = engineOf();
    engine.load.mockRejectedValue(new Error(refusal));
    return engine;
  };

  it('regression: answers from the CPU, and the next turn goes there without a second GPU attempt', async () => {
    const onGpu = refusing();
    const onGpuRefused = vi.fn();
    const { engine, created } = pageEngine(() => both, async (o) => (o?.backend === 'cpu' ? engineOf() : onGpu), { onGpuRefused });
    expect(await answerOf(engine)).toBe('Hello');
    expect(await answerOf(engine)).toBe('Hello');
    expect(created()).toEqual(['webgpu', 'cpu']);
    expect(onGpu.dispose).toHaveBeenCalledTimes(1);
    expect(reports('it runs on the CPU')).toEqual([expect.stringContaining(refusal)]);
    expect(onGpuRefused.mock.calls).toEqual([[REF]]);
    // The picker's record no longer promises the GPU for this model, and still does for another.
    const support = await engine.support();
    const row = localCatalogModel(REF)!;
    expect(localModelFit(row, support)).toEqual({ fits: true, backend: 'cpu' });
    expect(localModelFit({ ...row, ref: 'local/bfi/another' }, support)).toEqual({ fits: true, backend: 'webgpu' });
  });

  it('regression: refused by the CPU too, the turn fails with a code the chat words and names the tensor', async () => {
    const { engine, created } = pageEngine(() => both, async () => refusing());
    const failure = await answerOf(engine).catch((e: unknown) => e);
    expect(failure).toMatchObject({ status: 503, code: 'bfi_unsupported_type', message: expect.stringContaining('blk.0.attn_q.weight') });
    expect(chatErrorAction(failure)).toEqual({ kind: 'local_engine_failed', engineCode: 'bfi_unsupported_type' });
    await expect(answerOf(engine)).rejects.toMatchObject({ code: 'bfi_unsupported_type' });
    expect(created()).toEqual(['webgpu', 'cpu']);
  });

  it("regression: a model that does not fit the CPU fails with the GPU's reason, then as unfit", async () => {
    const { engine, created } = pageEngine(() => gpu, async () => refusing());
    await expect(answerOf(engine)).rejects.toMatchObject({ status: 503, code: 'bfi_unsupported_type' });
    await expect(answerOf(engine)).rejects.toMatchObject({ status: 503, code: 'model_unfit' });
    expect(created()).toEqual(['webgpu']);
  });
});

describe('a model store with one unreadable model', () => {
  it('regression: still offers the readable one, and reports the other', async () => {
    const { module } = fakeBfi(streaming);
    const store = fakeStore([REF]);
    vi.mocked(store.status).mockImplementation(async (ref) => {
      if (ref === 'local/bfi/bonsai-4b-q1_0') throw new Error('EPERM: operation not permitted');
      return ref === REF ? 'ready' : 'absent';
    });
    const engine = createBfiEngine({ loadBfi: async () => module, store });
    expect((await engine.probe())?.models.map((m) => m.ref)).toEqual([REF]);
    expect(reports('bfi cache_lookup failed (EPERM').length).toBeGreaterThan(0);
  });
});
