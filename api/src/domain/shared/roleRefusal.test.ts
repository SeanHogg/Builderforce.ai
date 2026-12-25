import { describe, expect, it } from 'vitest';
import { assertMinRole, roleRefusal, roleRefusalBody, withRoleRefusal } from './roleRefusal';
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

describe('withRoleRefusal', () => {
  class OwnWordsError extends Error {
    readonly status = 403;
  }

  it('marks the caller\'s own error as a role refusal, keeping its class and its words', () => {
    const own = new OwnWordsError('Only a manager can change the approval requirement for this board');
    const marked = withRoleRefusal(own, TenantRole.MANAGER);
    expect(marked).toBe(own);
    expect(marked).toBeInstanceOf(OwnWordsError);
    expect(marked.message).toBe('Only a manager can change the approval requirement for this board');
    expect(marked.code).toBe('role_required');
    expect(marked.details).toEqual({ requiredRole: 'manager' });
  });

  it('accepts the wire spelling of a role', () => {
    expect(withRoleRefusal(new ForbiddenError('x'), 'owner').details).toEqual({ requiredRole: 'owner' });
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
