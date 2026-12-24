import { describe, expect, it } from 'vitest';
import { isDeveloperRoleRefusal, refusedRole, roleRefusalFields, ROLE_REQUIRED_CODE, TenantRole } from './index';

describe('role refusal fields', () => {
  it('regression: a role refusal names its code and the role the action needs', () => {
    expect(roleRefusalFields(TenantRole.DEVELOPER)).toEqual({ code: 'role_required', details: { requiredRole: 'developer' } });
    expect(roleRefusalFields('manager')).toEqual({ code: ROLE_REQUIRED_CODE, details: { requiredRole: 'manager' } });
  });

  it('regression: the body it builds reads back as the role it refused', () => {
    const { code, details } = roleRefusalFields(TenantRole.DEVELOPER);
    expect(refusedRole(403, code, details)).toBe(TenantRole.DEVELOPER);
    expect(isDeveloperRoleRefusal(403, code, details)).toBe(true);
  });

  it('regression: a 403 without the role code is NOT a role refusal', () => {
    expect(refusedRole(403, undefined, undefined)).toBeNull();
    expect(refusedRole(403, 'dataset_use_refused', { requiredRole: 'developer' })).toBeNull();
    expect(isDeveloperRoleRefusal(403, 'invalid_request', undefined)).toBe(false);
  });

  it('regression: another status with the role code is not a refusal', () => {
    expect(refusedRole(500, ROLE_REQUIRED_CODE, { requiredRole: 'developer' })).toBeNull();
    expect(refusedRole('403', ROLE_REQUIRED_CODE, { requiredRole: 'developer' })).toBeNull();
  });

  it('regression: a manager refusal is a role refusal but not a Developer one; an unknown role is none', () => {
    const manager = roleRefusalFields(TenantRole.MANAGER);
    expect(refusedRole(403, manager.code, manager.details)).toBe(TenantRole.MANAGER);
    expect(isDeveloperRoleRefusal(403, manager.code, manager.details)).toBe(false);
    expect(refusedRole(403, ROLE_REQUIRED_CODE, { requiredRole: 'member' })).toBeNull();
    expect(refusedRole(403, ROLE_REQUIRED_CODE, null)).toBeNull();
  });
});
