import { describe, expect, it } from 'vitest';
import { assertMinRole, roleRefusal, roleRefusalBody } from './roleRefusal';
import { ForbiddenError, statusOf } from './errors';
import { TenantRole } from './types';

describe('roleRefusalBody', () => {
  it('words a caller refusal the way requireRole always has, beside the role code', () => {
    expect(roleRefusalBody(TenantRole.MANAGER, { caller: 'developer' })).toEqual({
      error: "Requires at least 'manager' role, caller has 'developer'",
      code: 'role_required',
      details: { requiredRole: 'manager' },
    });
  });

  it('renders an absent caller role as-is', () => {
    expect(roleRefusalBody('developer', { caller: undefined }).error).toBe("Requires at least 'developer' role, caller has 'undefined'");
  });

  it('words an action refusal with the action', () => {
    expect(roleRefusalBody(TenantRole.DEVELOPER, { action: 'raise an approval request' })).toEqual({
      error: "Requires at least 'developer' role to raise an approval request",
      code: 'role_required',
      details: { requiredRole: 'developer' },
    });
  });
});

describe('roleRefusal', () => {
  it('is a 403 ForbiddenError carrying the code and the required role', () => {
    const err = roleRefusal(TenantRole.OWNER, { caller: 'manager' });
    expect(err).toBeInstanceOf(ForbiddenError);
    expect(statusOf(err)).toBe(403);
    expect(err.message).toBe("Requires at least 'owner' role, caller has 'manager'");
    expect(err.code).toBe('role_required');
    expect(err.details).toEqual({ requiredRole: 'owner' });
  });
});

describe('assertMinRole', () => {
  it('passes a role that meets the minimum', () => {
    expect(() => assertMinRole('manager', TenantRole.DEVELOPER)).not.toThrow();
  });

  it('throws the role refusal for a role below it, and for an unknown role', () => {
    expect(() => assertMinRole('viewer', TenantRole.DEVELOPER)).toThrow(ForbiddenError);
    try {
      assertMinRole('nonsense', TenantRole.DEVELOPER);
      expect.unreachable('an unknown role must be refused');
    } catch (err) {
      expect(err).toMatchObject({ code: 'role_required', details: { requiredRole: 'developer' } });
    }
  });
});
