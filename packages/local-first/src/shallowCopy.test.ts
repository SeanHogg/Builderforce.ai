import { describe, expect, it } from 'vitest';
import { shallowCopy } from './shallowCopy.js';

describe('shallowCopy', () => {
  it('copies one level of an object or an array and keeps nested values shared', () => {
    const nested = { deep: 1 };
    const row = { nested };
    const copy = shallowCopy(row);
    expect(copy).toEqual(row);
    expect(copy).not.toBe(row);
    expect(copy.nested).toBe(nested);
    const list = [nested];
    expect(shallowCopy(list)).toEqual(list);
    expect(shallowCopy(list)).not.toBe(list);
  });

  it('returns primitives, null and undefined as they are', () => {
    for (const value of [null, undefined, 0, 'text', false]) expect(shallowCopy(value)).toBe(value);
  });
});
