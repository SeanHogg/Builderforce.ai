import { describe, expect, it } from 'vitest';
import { readRows } from './readRows.js';

const even = (raw: unknown): number | null => (typeof raw === 'number' && raw % 2 === 0 ? raw : null);

describe('readRows', () => {
  it('keeps the rows the reader accepts, in order, a falsy row included', () => {
    expect(readRows([4, 'x', 0, 3, 2], 10, even)).toEqual([4, 0, 2]);
  });

  it('counts refused rows against the limit, and reads anything but an array as empty', () => {
    expect(readRows([1, 2, 4], 2, even)).toEqual([2]);
    for (const value of [undefined, null, 'rows', { length: 1 }]) expect(readRows(value, 5, even)).toEqual([]);
  });
});
