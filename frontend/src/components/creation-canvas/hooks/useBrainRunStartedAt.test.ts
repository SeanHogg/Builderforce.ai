import { describe, expect, it } from 'vitest';
import { nextRunStartedAt } from './useBrainRunStartedAt';

describe('nextRunStartedAt', () => {
  it('is null while no turn is live', () => {
    expect(nextRunStartedAt(500, false, 100, 900)).toBeNull();
  });

  it('regression: a shared-run turn with no narrated `turn` still has a clock - it starts when the turn becomes live', () => {
    expect(nextRunStartedAt(null, true, null, 900)).toBe(900);
  });

  it('keeps the start for the whole turn, whatever the run activity restamps', () => {
    expect(nextRunStartedAt(900, true, 1500, 2000)).toBe(900);
  });

  it('a board remounted mid-run reads the run\'s own first stamp', () => {
    expect(nextRunStartedAt(null, true, 300, 900)).toBe(300);
  });
});
