import { describe, expect, it } from 'vitest';
import { groupInOrder } from './groupInOrder.js';

describe('groupInOrder', () => {
  it('regression: buckets in the listed group order, keeps in-group order and drops empty groups', () => {
    const items = [{ k: 'b', n: 1 }, { k: 'a', n: 2 }, { k: 'b', n: 3 }];
    expect(groupInOrder(['a', 'b', 'c'] as const, items, (i) => i.k as 'a' | 'b' | 'c')).toEqual([
      { group: 'a', items: [{ k: 'a', n: 2 }] },
      { group: 'b', items: [{ k: 'b', n: 1 }, { k: 'b', n: 3 }] },
    ]);
  });
});
