import { describe, expect, it } from 'vitest';
import { executionSelected } from './executionRollout';

describe('execution rollout settings', () => {
  it('selects only the named positive safe integer execution IDs', () => {
    const setting = '9, 12,9,9007199254740991';
    for (const id of [9, 12, Number.MAX_SAFE_INTEGER]) expect(executionSelected(setting, id)).toBe(true);
    for (const id of [0, 1, -9, undefined, 9.5, Infinity]) expect(executionSelected(setting, id)).toBe(false);
  });

  it.each([undefined, '', ' ', '*', '9,', '9,,12', '9,0', '9,-1', '9,01', '9,1e3', '9,9007199254740992'])(
    'selects no new runs for an invalid or empty setting %j', setting => {
      expect(executionSelected(setting, 9)).toBe(false);
    },
  );
});
