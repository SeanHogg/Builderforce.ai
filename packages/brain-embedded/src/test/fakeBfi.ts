/** A fake `bfi` module, its model store and its device records, for the `bfi` page engine's tests. */
import { vi } from 'vitest';
import type { LocalCpuSupport, LocalDeviceSupport } from '@seanhogg/builderforce-local-inference';
import type { BfiContextShape, BfiEngineInstance, BfiModule } from '../pageEngines/bfiEngine';
import type { HfModelStore } from '../pageEngines/hfModelStore';

export const BONSAI = 'bonsai-1.7b-q1_0';
export const gpu: LocalDeviceSupport = { supported: true, f16: false, maxBufferBytes: 2 ** 28 };
/** A 16 GiB machine's CPU backend: every Bonsai fits it. */
export const roomyCpu: LocalCpuSupport = { supported: true, simd: true, threads: 1, kvBudgetBytes: 2 ** 29, maxMemoryBytes: 2 ** 32, deviceMemoryBytes: 2 ** 34 };

export function fakeStore(ready: string[]): Pick<HfModelStore, 'status' | 'open'> & { open: ReturnType<typeof vi.fn> } {
  return {
    status: vi.fn(async (ref: string) => (ready.includes(ref) ? ('ready' as const) : ('absent' as const))),
    open: vi.fn(async () => ({ stream: new ReadableStream<Uint8Array>(), bytes: 42 })),
  };
}

export function fakeBfi(chat: BfiEngineInstance['chat'], create?: BfiModule['BfiEngine']['create']) {
  const instance: BfiEngineInstance & { load: ReturnType<typeof vi.fn> } = {
    load: vi.fn(async () => ({ arch: 'qwen3', contextTokens: 8192, vocab: 151669, params: 1.7e9 })),
    chat: vi.fn(chat),
    unload: vi.fn(),
  };
  const module: BfiModule = {
    BfiEngine: {
      create: vi.fn(create ?? (async () => instance)),
      support: vi.fn(async () => gpu),
      contextFor: vi.fn((shape: BfiContextShape) => (shape.f16 ? 18688 : 9216)),
    },
  };
  return { module, instance };
}

/** One streamed chunk, as the engine hands it over. */
export const contentChunk = (content: string): string => JSON.stringify({ choices: [{ index: 0, delta: { content }, finish_reason: null }] });

/** A chat that answers "Hello" in two chunks. */
export const streaming: BfiEngineInstance['chat'] = async (_json, onChunk) => {
  onChunk(contentChunk('Hel'));
  onChunk(contentChunk('lo'));
  return JSON.stringify({ choices: [{ finish_reason: 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 2 } });
};
