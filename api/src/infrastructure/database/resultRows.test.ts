import { describe, expect, it } from 'vitest';
import { rowCountOf, rowsOf } from './resultRows';

describe('rowCountOf — the rows a raw execute write affected', () => {
  it('reads rowCount, and 0 when the driver reported none', () => {
    expect(rowCountOf({ rows: [], rowCount: 3 })).toBe(3);
    expect(rowCountOf({ rows: [] })).toBe(0);
    expect(rowCountOf(null)).toBe(0);
  });
});

describe('rowsOf — the rows of a raw execute result', () => {
  it('reads the `{ rows }` wrapper the neon drivers and PGlite answer', () => {
    expect(rowsOf<{ a: number }>({ rows: [{ a: 1 }], rowCount: 1 })).toEqual([{ a: 1 }]);
  });

  it('reads a driver that answers the array itself', () => {
    expect(rowsOf<{ a: number }>([{ a: 2 }])).toEqual([{ a: 2 }]);
  });

  it('reads `rows` first when the result is an array that also carries them', () => {
    expect(rowsOf<{ a: number }>(Object.assign([], { rows: [{ a: 3 }] }))).toEqual([{ a: 3 }]);
  });

  it('regression: anything else is no rows, never the object cast to an array', () => {
    expect(rowsOf(null)).toEqual([]);
    expect(rowsOf(undefined)).toEqual([]);
    expect(rowsOf({ rowCount: 0 })).toEqual([]);
    expect(rowsOf({ rows: 'not rows' })).toEqual([]);
  });
});
