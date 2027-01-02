import { describe, expect, it } from 'vitest';
import { connectionLockConflict, heldByAnother, lockConflict } from './objectLocks';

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

describe('regression: connectionLockConflict, a connection follows the lease of both its ends', () => {
  const lock = held(null);
  const edge = (extra: Record<string, unknown> = {}) => ({ id: 'e', sourceObjectId: 'card', targetObjectId: 'free', kind: 'reference', label: 'reads', metadata: { animated: false }, ...extra });
  const between = edge({ id: 'f', sourceObjectId: 'free', targetObjectId: 'other' });

  it('names the held end of a connection that is added, at its start or its end', () => {
    expect(connectionLockConflict([lock], { stored: [], incoming: [edge()] })).toBe(lock);
    expect(connectionLockConflict([lock], { stored: [], incoming: [edge({ sourceObjectId: 'free', targetObjectId: 'card' })] })).toBe(lock);
    expect(connectionLockConflict([lock], { stored: [], incoming: [between] })).toBeNull();
  });

  it.each([
    ['its name', { label: 'writes' }],
    ['its kind', { kind: 'dependency' }],
    ['how it is drawn', { metadata: { animated: true } }],
    ['its direction', { sourceObjectId: 'free', targetObjectId: 'card' }],
    ['an end that moves away from the held object', { sourceObjectId: 'other' }],
  ])('names the held end when a connection changes %s', (_what, patch) => {
    expect(connectionLockConflict([lock], { stored: [edge()], incoming: [edge(patch)] })).toBe(lock);
  });

  it('names the held end of a connection that is removed', () => {
    expect(connectionLockConflict([lock], { stored: [edge(), between], incoming: [between] })).toBe(lock);
    expect(connectionLockConflict([lock], { stored: [edge(), between], incoming: [edge()] })).toBeNull();
  });

  it('lets a connection go together with an object nobody holds', () => {
    expect(connectionLockConflict([lock], { stored: [edge()], incoming: [], objectIds: new Set(['card', 'other']) })).toBeNull();
    expect(connectionLockConflict([lock], { stored: [edge()], incoming: [], objectIds: new Set(['card', 'free']) })).toBe(lock);
  });

  it('lets a connection through that stays as it is, and one whose drawing is only spelled out', () => {
    expect(connectionLockConflict([lock], { stored: [edge()], incoming: [edge()] })).toBeNull();
    expect(connectionLockConflict([lock], { stored: [edge({ metadata: null })], incoming: [edge()] })).toBeNull();
    expect(connectionLockConflict([lock], { stored: [edge({ label: null })], incoming: [edge({ label: '' })] })).toBeNull();
  });

  it('reads an id the same in either case', () => {
    expect(connectionLockConflict([lock], { stored: [], incoming: [edge({ sourceObjectId: 'CARD' })] })).toBe(lock);
    expect(connectionLockConflict([lock], { stored: [edge()], incoming: [edge({ id: 'E', sourceObjectId: 'CARD' })] })).toBeNull();
  });

  it('stops nobody when no lease of another person is running', () => {
    const mine = [lock].filter((object) => heldByAnother(object, 'olive', now));
    const over = [lock].filter((object) => heldByAnother(object, 'eddie', new Date(later.getTime() + 1)));
    for (const none of [mine, over]) expect(connectionLockConflict(none, { stored: [edge()], incoming: [] })).toBeNull();
  });
});
