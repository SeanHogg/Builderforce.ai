import { describe, expect, it } from 'vitest';
import { shouldFocusChanges } from './worldChangeFocus';

describe('live changes in the World drawer', () => {
  it.each([
    [0, false, false, false], [1, false, false, true], [2, false, true, false],
    [1, true, false, false], [1, true, true, false],
  ] as const)('writes=%i reviewing=%s pinned=%s focuses Changes=%s', (count, review, pinned, expected) => {
    expect(shouldFocusChanges(count, review, pinned)).toBe(expected);
  });
});
