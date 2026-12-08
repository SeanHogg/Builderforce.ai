import { describe, expect, it } from 'vitest';
import {
  MEM_PREFIX,
  PENDING_KEY,
  deferredKey,
  dropProcessed,
  memKey,
  positiveParam,
  pushRing,
  readPending,
  type PendingEntry,
} from './evermindCoordinatorState';

/** The slice of `DurableObjectStorage` the state helpers use, over a Map. */
function fakeStorage(seed: Record<string, unknown> = {}) {
  const map = new Map<string, unknown>(Object.entries(seed));
  const storage = {
    get: async (key: string) => map.get(key),
    put: async (key: string, value: unknown) => { map.set(key, value); },
    delete: async (key: string) => map.delete(key),
  } as unknown as DurableObjectStorage;
  return { storage, map };
}

const entry = (id: number): PendingEntry => ({ id, baseVersion: 1, weight: 1 });

describe('storage keys', () => {
  it('zero-pads memory ids so key order is chronological order', () => {
    expect(memKey(7)).toBe(`${MEM_PREFIX}000000000007`);
    expect(memKey(9) < memKey(10)).toBe(true);
  });

  it('keeps the live key spellings (renaming one orphans stored data)', () => {
    expect(PENDING_KEY).toBe('pending');
    expect(deferredKey(12)).toBe('deferred:12');
  });
});

describe('positiveParam', () => {
  const url = new URL('https://do/recent?limit=5&before=0&id=abc&neg=-3');

  it('reads a positive number', () => {
    expect(positiveParam(url, 'limit')).toBe(5);
  });

  it('is undefined for absent, zero, negative and non-numeric values', () => {
    expect(positiveParam(url, 'missing')).toBeUndefined();
    expect(positiveParam(url, 'before')).toBeUndefined();
    expect(positiveParam(url, 'neg')).toBeUndefined();
    expect(positiveParam(url, 'id')).toBeUndefined();
  });
});

describe('readPending', () => {
  it('is empty when nothing is queued', async () => {
    expect(await readPending(fakeStorage().storage)).toEqual([]);
  });

  it('returns the stored queue', async () => {
    const { storage } = fakeStorage({ [PENDING_KEY]: [entry(1), entry(2)] });
    expect((await readPending(storage)).map((e) => e.id)).toEqual([1, 2]);
  });
});

describe('dropProcessed', () => {
  it('removes the consumed ids and keeps what arrived meanwhile', async () => {
    const { storage, map } = fakeStorage({ [PENDING_KEY]: [entry(1), entry(2), entry(3)] });

    await dropProcessed(storage, [1, 3]);

    expect((map.get(PENDING_KEY) as PendingEntry[]).map((e) => e.id)).toEqual([2]);
  });

  it('deletes the key once nothing is left', async () => {
    const { storage, map } = fakeStorage({ [PENDING_KEY]: [entry(1)] });

    await dropProcessed(storage, [1]);

    expect(map.has(PENDING_KEY)).toBe(false);
  });
});

describe('pushRing', () => {
  it('puts the newest point first', async () => {
    const { storage, map } = fakeStorage({ ring: [2, 1] });

    await pushRing(storage, 'ring', 3, 10);

    expect(map.get('ring')).toEqual([3, 2, 1]);
  });

  it('caps the ring, dropping the oldest', async () => {
    const { storage, map } = fakeStorage({ ring: [2, 1] });

    await pushRing(storage, 'ring', 3, 2);

    expect(map.get('ring')).toEqual([3, 2]);
  });

  it('starts a ring that does not exist yet', async () => {
    const { storage, map } = fakeStorage();

    await pushRing(storage, 'ring', 'first', 5);

    expect(map.get('ring')).toEqual(['first']);
  });
});
