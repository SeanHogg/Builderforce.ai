import { describe, expect, it } from 'vitest';
import { collectionUseRefusal, UNKNOWN_COLLECTION } from './collectionAccess';

describe('collectionUseRefusal', () => {
  it('regression: refuses a public write to a conversion-owned collection as if it did not exist (round 7, M5)', () => {
    expect(collectionUseRefusal('srv-todos', true, 'public')).toBe(UNKNOWN_COLLECTION);
  });

  it('lets a handler use a conversion-owned collection', () => {
    expect(collectionUseRefusal('srv-todos', true, 'handler')).toBeNull();
  });

  it('regression: refuses a handler a `srv-` collection conversion did not create (round 7, L6)', () => {
    expect(collectionUseRefusal('srv-signups', false, 'handler')).toContain('not created by server conversion');
    expect(collectionUseRefusal('srv-signups', null, 'handler')).toContain('not created by server conversion');
  });

  it('leaves every other collection as it was', () => {
    expect(collectionUseRefusal('signups', false, 'public')).toBeNull();
    expect(collectionUseRefusal('signups', false, 'handler')).toBeNull();
    expect(collectionUseRefusal('srv-signups', false, 'public')).toBeNull();
    expect(collectionUseRefusal('signups', undefined, 'public')).toBeNull();
  });
});
