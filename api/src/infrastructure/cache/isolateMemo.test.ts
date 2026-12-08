import { describe, expect, it } from 'vitest';
import { createIsolateMemo } from './isolateMemo';

describe('createIsolateMemo', () => {
  it('returns what was set and undefined for an unknown key', () => {
    const memo = createIsolateMemo<number>();
    memo.set('a', 1);
    expect(memo.get('a')).toBe(1);
    expect(memo.get('b')).toBeUndefined();
  });

  it('an entry past its absolute deadline reads as absent and is dropped', () => {
    let now = 1_000;
    const memo = createIsolateMemo<string>({ now: () => now });
    memo.set('k', 'v', 1_500);
    expect(memo.get('k')).toBe('v');
    now = 1_500;
    expect(memo.get('k')).toBeUndefined();
    expect(memo.size).toBe(0);
  });

  it('an entry with no deadline never expires', () => {
    let now = 0;
    const memo = createIsolateMemo<string>({ now: () => now });
    memo.set('k', 'v');
    now = Number.MAX_SAFE_INTEGER;
    expect(memo.get('k')).toBe('v');
  });

  it('evicts the oldest-inserted entry past maxEntries, and re-setting a key makes it newest', () => {
    const memo = createIsolateMemo<number>({ maxEntries: 2 });
    memo.set('a', 1);
    memo.set('b', 2);
    memo.set('a', 3); // a is now newest
    memo.set('c', 4); // evicts b
    expect(memo.get('b')).toBeUndefined();
    expect(memo.get('a')).toBe(3);
    expect(memo.get('c')).toBe(4);
    expect(memo.size).toBe(2);
  });

  it('delete and clear remove entries', () => {
    const memo = createIsolateMemo<number>();
    memo.set('a', 1);
    memo.set('b', 2);
    memo.delete('a');
    expect(memo.get('a')).toBeUndefined();
    memo.clear();
    expect(memo.size).toBe(0);
  });
});
