import { describe, expect, it } from 'vitest';
import { assertAssignmentWrite, mayWriteAssignmentScope } from './agentAssignmentPolicy';
import { CONFIGURABLE_SCOPES } from './agentAssignmentModel';
import { TenantRole } from '../../domain/shared/types';
import { ForbiddenError } from '../../domain/shared/errors';

describe('mayWriteAssignmentScope', () => {
  it('regression: a role-less caller may not write a configurable scope', () => {
    for (const scope of CONFIGURABLE_SCOPES) expect(mayWriteAssignmentScope(undefined, scope)).toBe(false);
  });

  it('admits a manager on a configurable scope and refuses a developer', () => {
    for (const scope of CONFIGURABLE_SCOPES) {
      expect(mayWriteAssignmentScope(TenantRole.MANAGER, scope)).toBe(true);
      expect(mayWriteAssignmentScope(TenantRole.DEVELOPER, scope)).toBe(false);
    }
  });
});

describe('assertAssignmentWrite', () => {
  it('regression: refuses a developer on a configurable scope with THE shared Manager role refusal', () => {
    for (const scope of CONFIGURABLE_SCOPES) {
      let thrown: unknown;
      try { assertAssignmentWrite(TenantRole.DEVELOPER, scope); } catch (error) { thrown = error; }
      expect(thrown).toBeInstanceOf(ForbiddenError);
      expect(thrown).toMatchObject({ code: 'role_required', details: { requiredRole: 'manager' } });
      expect((thrown as Error).message).toBe("Requires at least 'manager' role, caller has 'developer'");
    }
  });

  it('regression: a role-less caller is refused too, and a manager passes', () => {
    for (const scope of CONFIGURABLE_SCOPES) {
      expect(() => assertAssignmentWrite(undefined, scope)).toThrow(/manager/);
      expect(() => assertAssignmentWrite(TenantRole.MANAGER, scope)).not.toThrow();
    }
  });

  it('leaves a non-configurable scope open to any member', () => {
    expect(() => assertAssignmentWrite(TenantRole.VIEWER, 'brain')).not.toThrow();
  });
});
