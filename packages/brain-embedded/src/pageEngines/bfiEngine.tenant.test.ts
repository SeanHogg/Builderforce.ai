import { describe, expect, it, vi } from 'vitest';
import {
  TENANT_ADAPTER_ARCHITECTURE_MISMATCH,
  TENANT_ADAPTER_BASE_MISSING,
  tenantCatalogRows,
  type LocalDeviceSupport,
} from '@seanhogg/builderforce-local-inference';
import { createBfiEngine, type BfiEngineInstance, type BfiModule } from './bfiEngine';
import type { HfModelStore } from './hfModelStore';
import { PageEngineError } from './types';

/**
 * The tenant's own models on the `bfi` engine (`rows`): a downloaded tenant GGUF is probed and
 * served like a catalog row; a downloaded LoRA adapter is probed too, and its decode loads the
 * base stream with the store's `loraAdapter`. Adapter refusals map to typed engine errors.
 */
const gpu: LocalDeviceSupport = { supported: true, f16: false, maxBufferBytes: 2 ** 28 };
const ROWS = tenantCatalogRows([
  { id: 'base1', format: 'gguf', files: [{ path: 'model.gguf', bytes: 1_000 }] },
  { id: 'lora1', format: 'lora-adapter', baseArtifactId: 'base1', files: [{ path: 'adapter.safetensors', bytes: 10 }] },
]);
const BASE = ROWS.find((r) => r.model === 'tenant-base1')!;
const ADAPTER = ROWS.find((r) => r.model === 'tenant-lora1')!;

function fakeStore(ready: string[]): Pick<HfModelStore, 'status' | 'open'> {
  return {
    status: vi.fn(async (ref: string) => (ready.includes(ref) ? ('ready' as const) : ('absent' as const))),
    open: vi.fn(async () => ({ stream: new ReadableStream<Uint8Array>(), bytes: 42 })),
  };
}

/** A store whose adapter row is downloaded and opens as the base GGUF plus its `loraAdapter`. */
function adapterStore(): Pick<HfModelStore, 'status' | 'open'> {
  return {
    status: vi.fn(async () => 'ready' as const),
    open: vi.fn(async () => ({
      stream: new ReadableStream<Uint8Array>(),
      bytes: 42,
      loraAdapter: { chunks: new ReadableStream<Uint8Array>(), totalBytes: 7, config: { r: 8 }, architecture: 'qwen3' },
    })),
  };
}

function fakeModule(): BfiModule {
  const instance: BfiEngineInstance = {
    load: vi.fn(async () => ({ arch: 'qwen3', contextTokens: 8192, vocab: 151669, params: 1.7e9 })),
    chat: vi.fn(async () => JSON.stringify({ choices: [{ finish_reason: 'stop' }] })),
    unload: vi.fn(),
  };
  return {
    BfiEngine: {
      create: vi.fn(async () => instance),
      support: vi.fn(async () => gpu),
      contextFor: vi.fn(() => 8192),
    },
  };
}

describe('bfi engine — tenant rows', () => {
  it('regression: a downloaded tenant gguf is probed as servable', async () => {
    const engine = createBfiEngine({ loadBfi: async () => fakeModule(), store: fakeStore([BASE.ref]), rows: () => ROWS });
    const probe = await engine.probe();
    expect(probe?.models.map((m) => m.model)).toContain('tenant-base1');
  });

  it('regression: a downloaded adapter (its store status covers the base) is probed as servable', async () => {
    const engine = createBfiEngine({ loadBfi: async () => fakeModule(), store: fakeStore([ADAPTER.ref]), rows: () => ROWS });
    const probe = await engine.probe();
    expect(probe?.models.map((m) => m.model)).toContain('tenant-lora1');
  });

  it('regression: an adapter decode loads the base stream with the store loraAdapter, no longer refused', async () => {
    const module = fakeModule();
    const store = adapterStore();
    const engine = createBfiEngine({ loadBfi: async () => module, store, rows: () => ROWS });
    const stream = await engine.chatCompletions({ model: 'tenant-lora1', messages: [{ role: 'user', content: 'hi' }] });
    for await (const _chunk of stream) void _chunk;
    expect(store.open).toHaveBeenCalledWith(ADAPTER.ref);
    const instance = await module.BfiEngine.create();
    const [, bytes, , options] = vi.mocked(instance.load).mock.calls[0]!;
    expect(bytes).toBe(42);
    expect(options?.loraAdapter).toMatchObject({ totalBytes: 7, config: { r: 8 }, architecture: 'qwen3' });
  });

  it('an adapter whose base is missing is a typed 503; a refused adapter is a typed 422', async () => {
    for (const [message, status, code] of [
      [`${TENANT_ADAPTER_BASE_MISSING}: ${BASE.ref}`, 503, TENANT_ADAPTER_BASE_MISSING],
      ['adapter_refused: merged target over the buffer limit', 422, 'adapter_refused'],
      [`${TENANT_ADAPTER_ARCHITECTURE_MISMATCH}: llama vs qwen3`, 422, TENANT_ADAPTER_ARCHITECTURE_MISMATCH],
    ] as const) {
      const store = adapterStore();
      store.open = vi.fn(async () => {
        throw new Error(message);
      });
      const engine = createBfiEngine({ loadBfi: async () => fakeModule(), store, rows: () => ROWS });
      const err = await engine.chatCompletions({ model: 'tenant-lora1', messages: [{ role: 'user', content: 'hi' }] }).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(PageEngineError);
      expect((err as PageEngineError).status).toBe(status);
      expect((err as PageEngineError).code).toBe(code);
    }
  });

  it('a tenant model that is not downloaded is a 503, like a catalog row', async () => {
    const engine = createBfiEngine({ loadBfi: async () => fakeModule(), store: fakeStore([]), rows: () => ROWS });
    const err = await engine.chatCompletions({ model: 'tenant-base1', messages: [{ role: 'user', content: 'hi' }] }).catch((e: unknown) => e);
    expect((err as PageEngineError).status).toBe(503);
  });

  it('without rows a tenant ref is unknown (unchanged behaviour)', async () => {
    const engine = createBfiEngine({ loadBfi: async () => fakeModule(), store: fakeStore([BASE.ref]) });
    const err = await engine.chatCompletions({ model: 'tenant-base1', messages: [{ role: 'user', content: 'hi' }] }).catch((e: unknown) => e);
    expect((err as PageEngineError).status).toBe(404);
  });
});
