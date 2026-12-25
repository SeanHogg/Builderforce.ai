import { describe, expect, it } from 'vitest';
import { capTablePercentBalance } from './capTablePercentBalance';
import { capTablePercentBalance as fromFounderObjects } from './founderObjects';

describe('capTablePercentBalance', () => {
  it('counts the unallocated pool as the missing row', () => {
    const holders = [{ percent: 60 }, { percent: 30 }];
    expect(capTablePercentBalance(holders, 100, 1_000)).toMatchObject({ balanced: true, total: 100 });
    expect(capTablePercentBalance(holders, 0, 1_000)).toMatchObject({ balanced: false, total: 90 });
  });

  it('does not judge a table with no percent column', () => {
    expect(capTablePercentBalance([{ shares: 600 }], 100, 1_000)).toBeNull();
  });

  it('regression: the founder spec reads the same check, not a second copy', () => {
    expect(fromFounderObjects).toBe(capTablePercentBalance);
  });
});
