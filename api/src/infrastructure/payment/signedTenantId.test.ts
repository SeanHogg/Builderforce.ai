import { describe, expect, it } from 'vitest';
import { signedTenantField, signedTenantId } from './signedTenantId';

describe('signedTenantId', () => {
  it('reads a positive integer', () => {
    expect(signedTenantId({ tenantId: '42' }, 'tenantId')).toBe(42);
  });

  it('returns null for a missing or absent metadata bag', () => {
    expect(signedTenantId(undefined, 'tenantId')).toBeNull();
    expect(signedTenantId(null, 'tenantId')).toBeNull();
    expect(signedTenantId({}, 'tenantId')).toBeNull();
  });

  it('tries keys in order and takes the first present one', () => {
    expect(signedTenantId({ buyerTenantId: '7', tenantId: '9' }, 'buyerTenantId', 'tenantId')).toBe(7);
    expect(signedTenantId({ tenantId: '9' }, 'buyerTenantId', 'tenantId')).toBe(9);
  });

  it('regression: forged metadata tenantId is rejected', () => {
    for (const forged of ['abc', '-5', '1.5', '0', '', ' ', 'NaN', 'Infinity', '1e999']) {
      expect(signedTenantId({ tenantId: forged }, 'tenantId')).toBeNull();
    }
  });

  it('regression: a present-but-forged first key does not fall through to a later key', () => {
    expect(signedTenantId({ buyerTenantId: '-1', tenantId: '9' }, 'buyerTenantId', 'tenantId')).toBeNull();
  });
});

describe('signedTenantField', () => {
  it('spreads to a tenantId, or to nothing when it is forged', () => {
    expect({ type: 'x', ...signedTenantField({ tenantId: '5' }, 'tenantId') }).toEqual({ type: 'x', tenantId: 5 });
    expect({ type: 'x', ...signedTenantField({ tenantId: 'zzz' }, 'tenantId') }).toEqual({ type: 'x' });
  });
});
