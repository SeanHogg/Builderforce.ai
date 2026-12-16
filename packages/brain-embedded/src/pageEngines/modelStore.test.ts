import { afterEach, describe, expect, it, vi } from 'vitest';
import { createLocalModelStore, deferredLocalModelStore } from './modelStore';

/** The facade is tested in local-inference (its owner); this holds only what this host binds. */
describe('modelStore (host binding)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('regression: a cache lookup that reads as absent is still reported as a page-engine failure', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const store = createLocalModelStore({
      webllm: { has: async () => { throw new Error('idb down'); }, download: async () => undefined, remove: async () => undefined },
      support: { webllm: async () => ({ supported: true, f16: true, maxBufferBytes: 2 ** 30 }) },
    });
    const rows = await store.listLocalModels();
    expect(rows.some((r) => r.runtime === 'webllm' && r.state === 'absent')).toBe(true);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('webllm cache_lookup failed'));
  });

  it('re-exports the owner\'s deferred store', async () => {
    const inner = { listLocalModels: async () => [], download: async () => undefined, remove: async () => undefined, subscribe: () => () => undefined };
    expect(await deferredLocalModelStore(() => inner).listLocalModels()).toEqual([]);
  });
});
