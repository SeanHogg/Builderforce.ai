import { afterEach, describe, expect, it, vi } from 'vitest';
import { LOCAL_MODEL_CACHE, createHfModelStore, hfResolveUrl } from './hfModelStore';

/** The store itself is tested in local-inference (its owner); this holds only what this host binds. */
describe('hfModelStore (host binding)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('re-exports the owner\'s names', () => {
    expect(LOCAL_MODEL_CACHE).toBe('builderforce-local-models');
    expect(hfResolveUrl('o/r', 'f.gguf')).toBe('https://huggingface.co/o/r/resolve/main/f.gguf');
  });

  it('regression: a lookup that reads as a miss is still reported as a `bfi` page-engine failure', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const caches = { has: async () => { throw new Error('boom'); } } as unknown as CacheStorage;
    const store = createHfModelStore({ caches });
    expect(await store.status('local/bfi/bonsai-1.7b-q1_0')).toBe('absent');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('bfi cache_lookup failed'));
  });
});
