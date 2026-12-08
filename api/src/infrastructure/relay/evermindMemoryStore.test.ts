import { describe, expect, it } from 'vitest';
import { EvermindMemoryStore } from './evermindMemoryStore';
import { MEM_COUNT_KEY, RECENT_KEY, memKey, type RecentEntry } from './evermindCoordinatorState';

/** A sorted in-memory `DurableObjectStorage` with the prefix / reverse / limit / end `list` the store uses. */
function fakeStorage() {
  const map = new Map<string, unknown>();
  const storage = {
    get: async (key: string) => map.get(key),
    put: async (keyOrBatch: string | Record<string, unknown>, value?: unknown) => {
      if (typeof keyOrBatch === 'string') map.set(keyOrBatch, value);
      else for (const [k, v] of Object.entries(keyOrBatch)) map.set(k, v);
    },
    delete: async (keys: string | string[]) => {
      if (typeof keys === 'string') return map.delete(keys);
      return keys.filter((k) => map.delete(k)).length;
    },
    list: async (opts: { prefix?: string; reverse?: boolean; limit?: number; end?: string }) => {
      let keys = [...map.keys()].filter((k) => k.startsWith(opts.prefix ?? '')).sort();
      if (opts.end !== undefined) keys = keys.filter((k) => k < opts.end!);
      if (opts.reverse) keys.reverse();
      return new Map(keys.slice(0, opts.limit ?? keys.length).map((k) => [k, map.get(k)]));
    },
  } as unknown as DurableObjectStorage;
  return { storage, map };
}

const memory = (id: number, over: Partial<RecentEntry> = {}): RecentEntry =>
  ({ id, kind: 'text', version: 1, at: 1000 + id, weight: 1, distilled: true, ...over });

describe('EvermindMemoryStore', () => {
  it('reads memories newest-first and pages by an exclusive cursor', async () => {
    const { storage } = fakeStorage();
    const store = new EvermindMemoryStore(storage);
    await store.writeMemories([memory(1), memory(2), memory(3)]);

    const first = await store.readMemoryPage({ limit: 2 });
    const rest = await store.readMemoryPage({ limit: 2, before: first.entries[1]!.id });

    expect(first.entries.map((e) => e.id)).toEqual([3, 2]);
    expect(first.hasMore).toBe(true);
    expect(rest.entries.map((e) => e.id)).toEqual([1]);
    expect(rest.hasMore).toBe(false);
  });

  it('does not report another page when the last one is exactly full', async () => {
    const { storage } = fakeStorage();
    const store = new EvermindMemoryStore(storage);
    await store.writeMemories([memory(1), memory(2)]);

    expect((await store.readMemoryPage({ limit: 2 })).hasMore).toBe(false);
  });

  it('keeps the counter honest across writes, re-merges and deletes', async () => {
    const { storage } = fakeStorage();
    const store = new EvermindMemoryStore(storage);

    await store.writeMemories([memory(1), memory(2)]);
    await store.writeMemories([memory(2)]); // a re-merge overwrites, never double-counts
    expect(await store.countMemories()).toBe(2);

    expect(await store.deleteMemories([1, 99])).toBe(1);
    expect(await store.countMemories()).toBe(1);
    expect(await store.readMemory(1)).toBeUndefined();
  });

  it('folds the legacy single-value ring into per-memory keys on first touch, once', async () => {
    const { storage, map } = fakeStorage();
    map.set(RECENT_KEY, [memory(5), { ...memory(0), id: undefined as unknown as number, at: 777 }]);
    const store = new EvermindMemoryStore(storage);

    const ids = (await store.readMemories({ limit: 10 })).map((e) => e.id);

    expect(ids).toEqual([777, 5]); // an entry with no id falls back to `at`, and carries it in the row
    expect(map.has(RECENT_KEY)).toBe(false);
    expect(map.get(MEM_COUNT_KEY)).toBe(2);
    expect(map.has(memKey(777))).toBe(true);
  });

  it('backfills provenance on legacy rows and marks the walk done', async () => {
    const { storage } = fakeStorage();
    const store = new EvermindMemoryStore(storage);
    await storage.put(memKey(1), { id: 1, kind: 'text', version: 1, at: 1, weight: 1, prompt: 'q', text: 'q' } satisfies RecentEntry);

    const [row] = await store.readMemories({ limit: 5 });

    expect(row).toMatchObject({ distilled: false, skipReason: 'unknown' }); // text === prompt is the echo a failed teacher leaves
  });
});
