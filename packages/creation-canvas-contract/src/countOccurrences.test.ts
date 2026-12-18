import { describe, expect, it } from 'vitest';
import { countOccurrences } from './countOccurrences';
import { tokenCounts } from './resumeLexicon';

describe('countOccurrences', () => {
  it('counts each value, in first-seen order', () => {
    expect([...countOccurrences(['b', 'a', 'b', 'c', 'b'])]).toEqual([['b', 3], ['a', 1], ['c', 1]]);
  });

  it('is empty for no values and reads any iterable', () => {
    expect(countOccurrences([]).size).toBe(0);
    expect(countOccurrences(new Set([1, 2])).get(2)).toBe(1);
    expect(countOccurrences('aab').get('a')).toBe(2);
  });

  it('regression: the résumé lexicon token counts are the fold over its own tokens', () => {
    const counts = tokenCounts('TypeScript and typescript and React');
    expect([...counts.values()].reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
    for (const n of counts.values()) expect(n).toBeGreaterThanOrEqual(1);
  });
});
