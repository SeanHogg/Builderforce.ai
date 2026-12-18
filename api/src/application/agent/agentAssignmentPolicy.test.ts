import { describe, expect, it } from 'vitest';
import { mayWriteAssignmentScope } from './agentAssignmentPolicy';
import { CONFIGURABLE_SCOPES } from './agentAssignmentModel';
import { TenantRole } from '../../domain/shared/types';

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
