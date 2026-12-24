import { describe, expect, it } from 'vitest';
import { isRoutableTenantModel } from './routing';

describe('isRoutableTenantModel', () => {
  it('routes a promoted model for a role it opts into', () => {
    expect(isRoutableTenantModel({ roles: ['code', 'review'], promoted: true }, 'code')).toBe(true);
  });

  it('regression: an unpromoted model never routes, even for an opted role', () => {
    expect(isRoutableTenantModel({ roles: ['code'], promoted: false }, 'code')).toBe(false);
  });

  it('regression: a promoted model never routes for a role it did not opt into', () => {
    expect(isRoutableTenantModel({ roles: ['plan'], promoted: true }, 'code')).toBe(false);
    expect(isRoutableTenantModel({ roles: [], promoted: true }, 'code')).toBe(false);
  });

  it('a role-less call routes no tenant model', () => {
    expect(isRoutableTenantModel({ roles: ['code'], promoted: true }, undefined)).toBe(false);
    expect(isRoutableTenantModel({ roles: ['code'], promoted: true }, null)).toBe(false);
    expect(isRoutableTenantModel({ roles: ['code'], promoted: true }, '')).toBe(false);
  });
});
