/** The one per-row memo (`rowMemo.ts`): a hit never recomputes, a replaced compared field always does, an uncompared one never does. */
import { describe, expect, it, vi } from 'vitest';
import { rowMemo } from '../src/rowMemo.js';

interface Row { a: unknown; b: unknown; c: unknown; other?: unknown }
const FIELDS = ['a', 'b', 'c'] as const;

function memoOver() {
  const compute = vi.fn((row: Row) => ({ a: row.a, b: row.b, c: row.c }));
  const memo = rowMemo<Row, { a: unknown; b: unknown; c: unknown }>((r, k) => r.a === k.a && r.b === k.b && r.c === k.c, compute);
  return { compute, memo };
}

describe('rowMemo', () => {
  it('a hit returns the kept value without calling compute', () => {
    const { compute, memo } = memoOver();
    const row: Row = { a: 'x', b: [1], c: { n: 1 } };
    const first = memo(row);
    for (let i = 0; i < 5; i += 1) expect(memo(row)).toBe(first);
    expect(compute).toHaveBeenCalledTimes(1);
  });

  for (const field of FIELDS) {
    it(`a replaced ${field} is computed again, and the new value is then kept`, () => {
      const { compute, memo } = memoOver();
      const row: Row = { a: 'x', b: [1], c: { n: 1 } };
      const first = memo(row);
      row[field] = field === 'a' ? 'y' : field === 'b' ? [1] : { n: 1 }; // equal-looking, but a different value / object
      const second = memo(row);
      expect(second).not.toBe(first);
      expect(second[field]).toBe(row[field]);
      expect(memo(row)).toBe(second);
      expect(compute).toHaveBeenCalledTimes(2);
    });
  }

  it('a field the compare does not name never triggers a recompute', () => {
    const { compute, memo } = memoOver();
    const row: Row = { a: 'x', b: [1], c: { n: 1 } };
    const first = memo(row);
    row.other = 'changed';
    expect(memo(row)).toBe(first);
    row.other = { again: true };
    expect(memo(row)).toBe(first);
    expect(compute).toHaveBeenCalledTimes(1);
  });

  it('keeps each row on its own, and each memo on its own', () => {
    const one = memoOver();
    const two = memoOver();
    const r1: Row = { a: 1, b: 2, c: 3 };
    const r2: Row = { a: 1, b: 2, c: 3 };
    expect(one.memo(r1)).not.toBe(one.memo(r2));
    two.memo(r1);
    expect(one.compute).toHaveBeenCalledTimes(2);
    expect(two.compute).toHaveBeenCalledTimes(1);
  });
});
