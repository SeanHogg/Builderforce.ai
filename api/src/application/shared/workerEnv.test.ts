import { describe, expect, it } from 'vitest';
import { workerEnv } from './workerEnv';

describe('workerEnv', () => {
  it('returns the very same object, so the memoised database handle keyed on it is shared', () => {
    const narrow = { NEON_DATABASE_URL: 'postgres://x' };
    expect(workerEnv(narrow)).toBe(narrow);
  });
});
