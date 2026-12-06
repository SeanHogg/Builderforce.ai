import { describe, expect, it } from 'vitest';
import { keyIsExpired } from './gatewayAccess';

describe('keyIsExpired', () => {
  const now = Date.UTC(2026, 11, 6, 12);

  it('regression: a key with no expiry never expires (every existing key)', () => {
    expect(keyIsExpired(null, now)).toBe(false);
    expect(keyIsExpired(undefined, now)).toBe(false);
  });

  it('regression: a key past its expiry is rejected, at the instant and after', () => {
    expect(keyIsExpired(new Date(now - 1), now)).toBe(true);
    expect(keyIsExpired(new Date(now), now)).toBe(true);
    expect(keyIsExpired(new Date(now + 1), now)).toBe(false);
  });

  it('reads the ISO string a cached payload carries, and ignores an unparseable one', () => {
    expect(keyIsExpired(new Date(now - 5_000).toISOString(), now)).toBe(true);
    expect(keyIsExpired('not a date', now)).toBe(false);
  });
});
