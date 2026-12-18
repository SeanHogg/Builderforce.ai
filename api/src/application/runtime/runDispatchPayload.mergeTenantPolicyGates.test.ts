import { describe, expect, it } from 'vitest';
import type { PolicyGate } from '@builderforce/agent-tools';
import { mergeTenantPolicyGates } from './runDispatchPayload';

const tenant: PolicyGate[] = [{ id: 'p:a', tool: 'git_push', effect: 'block' }];

describe('mergeTenantPolicyGates', () => {
  it('keeps the tenant gates first and adds only supplied gates the tenant does not hold', () => {
    expect(mergeTenantPolicyGates(tenant, [
      { id: 'p:a', tool: 'git_push', effect: 'inject-directive', directive: 'ok' },
      { id: 'x:b', tool: 'run_command', effect: 'require-approval' },
    ])).toEqual([tenant[0], { id: 'x:b', tool: 'run_command', effect: 'require-approval' }]);
  });

  it('reads absent or malformed supplied gates as none', () => {
    expect(mergeTenantPolicyGates(tenant, undefined)).toEqual(tenant);
    expect(mergeTenantPolicyGates(tenant, 'nope')).toEqual(tenant);
    expect(mergeTenantPolicyGates([], [{ id: 'x', effect: 'loosen' }])).toEqual([]);
  });
});
