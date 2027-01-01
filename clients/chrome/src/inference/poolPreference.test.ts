import { afterEach, expect, it, vi } from 'vitest';
import { createPoolPreference } from './poolPreference';

afterEach(() => vi.unstubAllGlobals());

it('preserves a combined edit when the previous GET returns after both writes', async () => {
  const cache = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => cache.get(k), setItem: (k: string, v: string) => cache.set(k, v) });
  const writes: unknown[] = [];
  let release!: (value: unknown) => void;
  const stale = new Promise(resolve => { release = resolve; });
  const pool = createPoolPreference({ scope: () => '1', userId: () => 'alice' } as never, {
    request: async (_path: string, options?: { json: unknown }) => {
      if (!options) return stale;
      writes.push(options.json);
      return {};
    },
  } as never);
  const read = pool.load();
  await pool.save({ ...pool.read(), byoVendors: ['openai'], autoSelectOnFailover: true });
  expect(writes).toEqual([{ byoVendors: ['openai'] }, { autoSelectOnFailover: true }]);
  release({ preferences: { byoVendors: ['xai'], autoSelectOnFailover: false } });
  expect(await read).toMatchObject({ byoVendors: ['openai'], autoSelectOnFailover: true });
});
