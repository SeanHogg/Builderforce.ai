import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { localModelFit, type LocalDeviceSupport } from '@seanhogg/builderforce-local-inference';
import { BONSAI, fakeBfi, fakeStore, gpu, roomyCpu, streaming } from '../test/fakeBfi';
import { GPU_RETRY_MS, cpuRetryIsOurs } from './bfiCpuRetry';
import { createBfiEngine, type BfiEngineInstance } from './bfiEngine';

/**
 * Who moves a model to the CPU: this page engine for every engine build that cannot, and for a GPU
 * out of memory always; the engine itself where it can, which is then reported and not repeated.
 */
const REF = `local/bfi/${BONSAI}`;
const older: LocalDeviceSupport = { ...gpu, backends: { cpu: roomyCpu } };
/** An engine that moves a refused model by itself, on `auto`, lists its weight types. */
const newer: LocalDeviceSupport = { ...gpu, backends: { cpu: { ...roomyCpu, weightTypes: ['Q1_0', 'Q4_K'] } } };
const UNSUPPORTED = new Error('unsupported_type: blk.0.attn_q.weight is Q4_K');
const TOO_LARGE = new Error('gpu_buffer_limit: token_embd.weight needs 300 MB, one buffer holds 256 MB');
/** The same failure in the engine shipped today, and in the one that gives it a code. */
const NO_MEMORY = new Error('load_failed: GPU allocation failed: weight upload: Out of Memory');
const NO_MEMORY_CODED = new Error('gpu_out_of_memory: weight upload');

const warned: string[] = [];
const logged: string[] = [];
beforeEach(() => {
  warned.length = 0;
  logged.length = 0;
  vi.spyOn(console, 'warn').mockImplementation((line: unknown) => void warned.push(String(line)));
  vi.spyOn(console, 'info').mockImplementation((line: unknown) => void logged.push(String(line)));
});
afterEach(() => vi.restoreAllMocks());
const moves = (lines = warned): string[] => lines.filter((line) => line.includes('it runs on the CPU'));

/** A page engine whose GPU engines load as `onGpu` says; `ask` runs one turn. */
function served(device: LocalDeviceSupport, onGpu: BfiEngineInstance['load']) {
  const loads: string[] = [];
  const onGpuRefused = vi.fn();
  let time = 0;
  const { module } = fakeBfi(streaming, async (o) => {
    const { instance } = fakeBfi(streaming);
    const cpuLoad = instance.load;
    const load = vi.fn((...args: Parameters<BfiEngineInstance['load']>) => {
      loads.push(String(o?.backend));
      return o?.backend === 'cpu' ? cpuLoad(...args) : onGpu(...args);
    });
    return { ...instance, load };
  });
  module.BfiEngine.support = async () => device;
  const engine = createBfiEngine({
    loadBfi: async () => module,
    store: fakeStore([REF]),
    advisor: { place: async (row, support) => ({ fit: localModelFit(row, support), observe: (chunks) => chunks }) },
    onGpuRefused,
    now: () => time,
  });
  const ask = async (): Promise<string> => {
    let text = '';
    for await (const chunk of await engine.chatCompletions({ model: BONSAI, messages: [{ role: 'user', content: 'x' }], stream: true })) text += chunk.choices[0]?.delta.content ?? '';
    return text;
  };
  return { engine, ask, loads, onGpuRefused, wait: (ms: number) => void (time += ms) };
}

describe('cpuRetryIsOurs', () => {
  it.each([UNSUPPORTED, TOO_LARGE])('regression: %s is, unless the engine was on auto and moves models itself', (refusal) => {
    expect(cpuRetryIsOurs(refusal, 'auto', newer)).toBe(false);
    expect(cpuRetryIsOurs(refusal, 'webgpu', newer)).toBe(true);
    expect(cpuRetryIsOurs(refusal, 'auto', older)).toBe(true);
    expect(cpuRetryIsOurs(refusal, 'webgpu', older)).toBe(true);
  });

  it.each([NO_MEMORY, NO_MEMORY_CODED])('regression: %s always is, on a newer engine on auto too', (refusal) => {
    for (const device of [older, newer]) {
      expect([cpuRetryIsOurs(refusal, 'auto', device), cpuRetryIsOurs(refusal, 'webgpu', device)]).toEqual([true, true]);
    }
  });

  it('nothing that failed on the CPU, and no other failure, is', () => {
    expect(cpuRetryIsOurs(NO_MEMORY, 'cpu', older)).toBe(false);
    expect(cpuRetryIsOurs(new Error('load_failed: truncated'), 'webgpu', older)).toBe(false);
  });
});

/** A load the engine moved to the CPU by itself. */
const movedFor = (code: string) => async () => ({ arch: 'qwen3', contextTokens: 8192, vocab: 1, params: 1, fallback: { code, detail: 'said by the engine' } });

describe('a model the GPU does not take', () => {
  it.each([
    ['an older engine', older, UNSUPPORTED],
    ['a newer engine told to use the GPU', newer, UNSUPPORTED],
    ['an older engine out of GPU memory', older, NO_MEMORY],
    ['a newer engine out of GPU memory', newer, NO_MEMORY_CODED],
    ['a newer engine whose GPU buffers are too small', newer, TOO_LARGE],
  ])('regression: %s is retried on the CPU once, and says so', async (_which, device, refusal) => {
    const s = served(device, async () => Promise.reject(refusal));
    expect(await s.ask()).toBe('Hello');
    expect(await s.ask()).toBe('Hello');
    expect(s.loads).toEqual(['webgpu', 'cpu']);
    expect(moves()).toEqual([expect.stringContaining(refusal.message)]);
  });

  it('regression: a lack of GPU memory is not held against the model: the GPU is asked again later', async () => {
    let free = false;
    const s = served(older, async () => (free ? { arch: 'qwen3', contextTokens: 8192, vocab: 1, params: 1 } : Promise.reject(NO_MEMORY)));
    await s.ask();
    expect(s.onGpuRefused).not.toHaveBeenCalled();
    expect((await s.engine.support()).gpuRefused).toBeUndefined();
    free = true;
    s.wait(GPU_RETRY_MS);
    expect(await s.ask()).toBe('Hello');
    expect(s.loads).toEqual(['webgpu', 'cpu', 'webgpu']);
  });

  it.each(['unsupported_architecture', 'unsupported_type', 'gpu_buffer_limit', 'adapter_refused', 'load_failed'])(
    'regression: a move the engine made for %s is reported like our own, remembered, and loads nothing twice',
    async (code) => {
      const s = served(newer, movedFor(code));
      expect(await s.ask()).toBe('Hello');
      expect(await s.ask()).toBe('Hello');
      expect(s.loads).toHaveLength(1);
      expect(moves()).toEqual([expect.stringContaining(`${code}: said by the engine`)]);
      expect(s.onGpuRefused.mock.calls).toEqual([[REF]]);
      expect((await s.engine.support()).gpuRefused).toEqual([REF]);
    },
  );

  it.each([
    ['no_gpu', 'is normal: nothing is said', 0, 0],
    ['gpu_unavailable', 'is reported as a failure', 1, 0],
    ['a_code_of_a_later_engine', 'is logged with its detail', 0, 1],
    ['constructor', 'is a later code too, whatever its name', 0, 1],
  ])('regression: a move for %s %s, and is not held against the model', async (code, _what, failures, decisions) => {
    const s = served(newer, movedFor(code));
    expect(await s.ask()).toBe('Hello');
    expect(await s.ask()).toBe('Hello');
    expect(s.loads).toHaveLength(1);
    expect([moves(), moves(logged)].map((lines) => lines.length)).toEqual([failures, decisions]);
    for (const line of [...moves(), ...moves(logged)]) expect(line).toContain(`${code}: said by the engine`);
    if (code === 'no_gpu') expect(warned).toEqual([]);
    expect(s.onGpuRefused).not.toHaveBeenCalled();
    expect((await s.engine.support()).gpuRefused).toBeUndefined();
  });

  it('regression: a refusal the CPU cannot make up for keeps its code', async () => {
    const s = served(gpu, async () => Promise.reject(NO_MEMORY_CODED));
    await expect(s.ask()).rejects.toMatchObject({ status: 503, code: 'gpu_out_of_memory' });
  });
});
