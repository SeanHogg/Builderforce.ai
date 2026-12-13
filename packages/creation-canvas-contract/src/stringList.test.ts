import { describe, expect, it } from 'vitest';
import { stringList } from './stringList.js';

describe('stringList', () => {
  it('regression: keeps only the string entries of an array and is empty for anything else', () => {
    expect(stringList(['a', 1, null, 'b'])).toEqual(['a', 'b']);
    expect(stringList('a')).toEqual([]);
    expect(stringList(undefined)).toEqual([]);
  });
});
