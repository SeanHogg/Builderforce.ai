import { describe, expect, it } from 'vitest';
import { hasMinRole, parseTenantRole, TenantRole } from './index';

describe('parseTenantRole', () => {
  it('returns every known role unchanged', () => {
    for (const role of Object.values(TenantRole)) expect(parseTenantRole(role)).toBe(role);
  });

  it('regression: an unknown, empty or non-string value is null, never a default role', () => {
    for (const value of ['member', 'OWNER', '', undefined, null, 7, {}, ['owner']]) {
      expect(parseTenantRole(value)).toBeNull();
    }
  });
});

describe('hasMinRole', () => {
  it('admits an equal or higher role and refuses a lower one', () => {
    expect(hasMinRole('manager', TenantRole.MANAGER)).toBe(true);
    expect(hasMinRole('owner', 'manager')).toBe(true);
    expect(hasMinRole('developer', 'manager')).toBe(false);
    expect(hasMinRole('contributor', 'developer')).toBe(false);
  });

  it('regression: an unknown or absent role is false, never a lenient default', () => {
    for (const value of ['member', '', undefined, null]) expect(hasMinRole(value, 'viewer')).toBe(false);
  });
});
