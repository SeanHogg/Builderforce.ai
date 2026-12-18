import { describe, expect, it } from 'vitest';
import { omitKeysDeep } from './omitKeysDeep.js';

const isSecret = (key: string): boolean => key === 'secret';

describe('omitKeysDeep', () => {
  it('removes matching keys at every depth', () => {
    expect(omitKeysDeep({ a: 1, secret: 2, n: { secret: 3, b: { secret: 4, c: 5 } } }, isSecret))
      .toEqual({ a: 1, n: { b: { c: 5 } } });
  });

  it('regression: objects inside arrays lose keys and the array keeps its length and order', () => {
    expect(omitKeysDeep({ list: [{ secret: 1, a: 1 }, 7, null, [{ secret: 2 }]] }, isSecret))
      .toEqual({ list: [{ a: 1 }, 7, null, [{}]] });
  });

  it('regression: primitives, null and undefined come back unchanged', () => {
    expect(omitKeysDeep('secret', isSecret)).toBe('secret');
    expect(omitKeysDeep(0, isSecret)).toBe(0);
    expect(omitKeysDeep(null, isSecret)).toBeNull();
    expect(omitKeysDeep(undefined, isSecret)).toBeUndefined();
  });

  it('regression: a non-plain object is rebuilt from its own entries (a Date reads as {})', () => {
    expect(omitKeysDeep({ at: new Date(0) }, isSecret)).toEqual({ at: {} });
  });

  it('does not mutate its input', () => {
    const input = { secret: 1, n: { secret: 2, a: 3 } };
    omitKeysDeep(input, isSecret);
    expect(input).toEqual({ secret: 1, n: { secret: 2, a: 3 } });
  });
});
