/** `readFoldCounts` reads the fold statement's one row through THE `rowsOf`, whichever shape the driver answered. */
import { describe, expect, it } from 'vitest';
import { readFoldCounts } from './dayFold';

describe('readFoldCounts', () => {
  it('regression: reads the `{ rows }` wrapper and the bare array alike, and zeros from no rows', () => {
    expect(readFoldCounts({ rows: [{ tallies: '3', folded: 2 }] })).toEqual({ tallies: 3, folded: 2 });
    expect(readFoldCounts([{ tallies: 5, folded: '1' }])).toEqual({ tallies: 5, folded: 1 });
    expect(readFoldCounts({ rowCount: 0 })).toEqual({ tallies: 0, folded: 0 });
    expect(readFoldCounts(null)).toEqual({ tallies: 0, folded: 0 });
  });
});
