import { describe, expect, it } from 'vitest';
import { isRunTargetId, RUN_TARGET_IDS } from './runTarget';

describe('isRunTargetId', () => {
  it('accepts every entry of RUN_TARGET_IDS', () => {
    for (const id of RUN_TARGET_IDS) expect(isRunTargetId(id)).toBe(true);
  });

  it('accepts the run targets', () => {
    expect(isRunTargetId('browser')).toBe(true);
    expect(isRunTargetId('container')).toBe(true);
  });

  it('regression: rejects a run the editor launcher holds, which no run target produces', () => {
    expect(isRunTargetId('launcher')).toBe(false);
  });
});
