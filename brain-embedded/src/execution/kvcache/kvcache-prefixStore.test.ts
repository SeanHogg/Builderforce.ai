import { describe, expect, it } from 'vitest';
import { createPrefixStore } from './prefixStore';
import type { KvState } from './types';

const state = (tokens: number[], bytes = tokens.length): KvState => ({ tokens, data: tokens, bytes });

describe('prefix store', () => {
  it('returns the longest exact stored prefix of the query', () => {
    const store = createPrefixStore({ maxBytes: 1000 });
    store.insert('k', state([1, 2]));
    store.insert('k', state([1, 2, 3, 4]));
    expect(store.lookup('k', [1, 2, 3, 4, 5])?.length).toBe(4);
    expect(store.lookup('k', [1, 2, 3, 9])?.length).toBe(2);
    expect(store.lookup('k', [9, 2, 3])).toBeUndefined();
  });

  it('never looks across compatibility keys', () => {
    const store = createPrefixStore({ maxBytes: 1000 });
    store.insert('a', state([1, 2, 3]));
    expect(store.lookup('b', [1, 2, 3])).toBeUndefined();
  });

  it('keeps the byte bound by evicting least recently used, and drops evicted prefixes from the index', () => {
    const store = createPrefixStore({ maxBytes: 10 });
    store.insert('k', state([1, 1, 1, 1], 4));
    store.insert('k', state([2, 2, 2, 2], 4));
    expect(store.lookup('k', [1, 1, 1, 1])).toBeDefined(); // touch: [2..] is now the LRU
    store.insert('k', state([3, 3, 3, 3], 4));
    expect(store.bytes).toBeLessThanOrEqual(10);
    expect(store.lookup('k', [2, 2, 2, 2])).toBeUndefined();
    expect(store.lookup('k', [1, 1, 1, 1])).toBeDefined();
    expect(store.lookup('k', [3, 3, 3, 3])).toBeDefined();
  });

  it('falls back to a shorter surviving prefix after the longer one is evicted', () => {
    const store = createPrefixStore({ maxBytes: 10 });
    store.insert('k', state([1, 2], 2));
    store.insert('k', state([1, 2, 3, 4], 6));
    store.lookup('k', [1, 2]); // touch the short one
    store.insert('k', state([7, 7], 6)); // evicts [1,2,3,4]
    expect(store.lookup('k', [1, 2, 3, 4])?.length).toBe(2);
  });

  it('rejects a state larger than the whole bound and an empty prefix', () => {
    const store = createPrefixStore({ maxBytes: 5 });
    expect(store.insert('k', state([1, 2, 3], 6))).toBe(false);
    expect(store.insert('k', state([], 1))).toBe(false);
    expect(store.size).toBe(0);
  });

  it('replaces a state stored again for the same tokens without leaking bytes', () => {
    const store = createPrefixStore({ maxBytes: 100 });
    store.insert('k', state([1, 2, 3], 30));
    store.insert('k', state([1, 2, 3], 30));
    expect(store.size).toBe(1);
    expect(store.bytes).toBe(30);
  });

  it('clear empties the store', () => {
    const store = createPrefixStore({ maxBytes: 100 });
    store.insert('k', state([1], 1));
    store.clear();
    expect(store.size).toBe(0);
    expect(store.lookup('k', [1])).toBeUndefined();
  });
});
