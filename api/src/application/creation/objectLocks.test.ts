import { describe, expect, it } from 'vitest';
import { heldByAnother, lockConflict } from './objectLocks';

const now = new Date('2026-03-01T10:00:00.000Z');
const later = new Date(now.getTime() + 1_000);
const held = (content: unknown) => ({ id: 'card', content, lockedBy: 'olive', lockExpiresAt: later });

describe('heldByAnother', () => {
  it('is true only for another person whose lease is still running', () => {
    expect(heldByAnother(held(null), 'eddie', now)).toBe(true);
    expect(heldByAnother(held(null), 'olive', now)).toBe(false);
    expect(heldByAnother(held(null), 'eddie', new Date(later.getTime() + 1))).toBe(false);
    expect(heldByAnother({ lockedBy: null, lockExpiresAt: null }, 'eddie', now)).toBe(false);
  });
});

describe('lockConflict', () => {
  it('lets a held object through while its content is unchanged, whatever the key order', () => {
    expect(lockConflict([held({ a: 1, b: 2 })], [{ id: 'card', content: { b: 2, a: 1 } }])).toBeNull();
    expect(lockConflict([held(null)], [{ id: 'card' }])).toBeNull();
  });

  it('names the held object whose content changes or that is left out', () => {
    const lock = held({ a: 1 });
    expect(lockConflict([lock], [{ id: 'card', content: { a: 2 } }])).toBe(lock);
    expect(lockConflict([lock], [{ id: 'other', content: { a: 1 } }])).toBe(lock);
  });
});
