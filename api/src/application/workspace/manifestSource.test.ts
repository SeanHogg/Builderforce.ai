import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../env';

const loads = vi.hoisted(() => ({ count: 0 }));
const cache = new Map<string, unknown>();
vi.mock('../../infrastructure/cache/readThroughCache', () => ({
  getOrSetCached: async (_env: unknown, key: string, load: () => Promise<unknown>) => {
    if (cache.has(key)) return cache.get(key);
    loads.count += 1;
    const value = await load();
    cache.set(key, value);
    return value;
  },
}));

const { cachedSessionManifest, readProjectManifest } = await import('./manifestSource');

const MANIFEST = JSON.stringify({ name: 'App', agents: { sales: { role: 'sales' } } });
const source = (text: string | null, version = 'v1') => ({
  head: vi.fn(async () => (text === null ? null : { projectId: 9, path: 'builderforce.json', version })),
  read: vi.fn(async () => text),
});

beforeEach(() => { cache.clear(); loads.count = 0; });

describe('readProjectManifest', () => {
  it('is the FIRST manifest path the project holds, parsed; null when absent or not JSON', async () => {
    expect((await readProjectManifest({ head: async () => null, read: async (_id, path) => (path === 'builderforce.json' ? MANIFEST : null) }, 9))?.name).toBe('App');
    expect(await readProjectManifest({ head: async () => null, read: async () => null }, 9)).toBeNull();
    expect(await readProjectManifest({ head: async () => null, read: async () => '{nope' }, 9)).toBeNull();
  });
});

describe('cachedSessionManifest', () => {
  it('regression: the parsed session manifest is read once per manifest version and shared by every reader', async () => {
    const first = source(MANIFEST);
    const a = await cachedSessionManifest({} as Env, first, 7, 's1');
    const b = await cachedSessionManifest({} as Env, first, 7, 's1');
    expect(a?.manifest.name).toBe('App');
    expect(b).toEqual(a);
    expect(first.read).toHaveBeenCalledTimes(1);
    const edited = source(MANIFEST.replace('App', 'App2'), 'v2');
    expect((await cachedSessionManifest({} as Env, edited, 7, 's1'))?.manifest.name).toBe('App2');
  });
  it('is null for a session with no manifest or an unparseable one', async () => {
    expect(await cachedSessionManifest({} as Env, source(null), 7, 's1')).toBeNull();
    expect(await cachedSessionManifest({} as Env, source('{nope', 'v3'), 7, 's1')).toBeNull();
  });
});
