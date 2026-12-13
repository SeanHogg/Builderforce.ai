import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../env';

const cache = new Map<string, unknown>();
const loads = vi.hoisted(() => ({ count: 0 }));
vi.mock('../../infrastructure/cache/readThroughCache', () => ({
  getOrSetCached: async (_env: unknown, key: string, load: () => Promise<unknown>) => {
    if (cache.has(key)) return cache.get(key);
    loads.count += 1;
    const value = await load();
    cache.set(key, value);
    return value;
  },
}));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: vi.fn() }));

const { declaredGrantsOf } = await import('./declaredGrants');
const { grantFingerprint } = await import('@builderforce/agent-workforce/grant-approval');

const MANIFEST = JSON.stringify({
  name: 'growth',
  resources: { brain: { type: 'ai', models: ['acme/model'] } },
  agents: { sales: { role: 'sales', tools: ['intel.sources.read'] } },
  capabilities: { workforce: { autonomy: 'supervised' } },
});

beforeEach(() => { cache.clear(); loads.count = 0; });

describe('declaredGrantsOf', () => {
  it('reads the declared grants of the session manifest and stamps their fingerprint; null with no agents or an unparseable manifest', async () => {
    const declared = await declaredGrantsOf({} as Env, { head: async () => ({ projectId: 1, path: 'm.json', version: 'v1' }), read: async () => MANIFEST }, 7, 's1');
    expect(declared?.grants.agents.map((agent) => agent.id)).toEqual(['sales']);
    expect(declared?.fingerprint).toBe(grantFingerprint(declared!.grants));
    expect(await declaredGrantsOf({} as Env, { head: async () => ({ projectId: 2, path: 'm.json', version: 'v1' }), read: async () => '{"name":"x"}' }, 7, 's1')).toBeNull();
    expect(await declaredGrantsOf({} as Env, { head: async () => ({ projectId: 3, path: 'm.json', version: 'v1' }), read: async () => 'nope' }, 7, 's1')).toBeNull();
  });
  const source = (version: string, text = MANIFEST) => ({
    head: vi.fn(async () => ({ projectId: 9, path: '.builderforce/builderforce.json', version })),
    read: vi.fn(async () => text),
  });
  it('regression: the read is cached by the manifest\'s version, so a saved manifest is read again and an unchanged one is not', async () => {
    const first = source('etag-1');
    await declaredGrantsOf({} as Env, first, 7, 's1');
    await declaredGrantsOf({} as Env, first, 7, 's1');
    expect(first.read).toHaveBeenCalledTimes(1);
    const edited = source('etag-2', MANIFEST.replace('sales', 'ops'));
    const next = await declaredGrantsOf({} as Env, edited, 7, 's1');
    expect(edited.read).toHaveBeenCalledTimes(1);
    expect(next?.grants.agents.map((agent) => agent.id)).toEqual(['ops']);
  });
  it('is null for a session with no app manifest, and reports a failing source instead of throwing', async () => {
    expect(await declaredGrantsOf({} as Env, { head: async () => null, read: async () => null }, 7, 's1')).toBeNull();
    expect(await declaredGrantsOf({} as Env, { head: async () => { throw new Error('r2 down'); }, read: async () => null }, 7, 's1')).toBeNull();
  });
});
