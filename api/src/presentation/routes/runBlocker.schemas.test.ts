/**
 * AE-08 - the blocker wire schema: the kind set and limits come from `@builderforce/agent-tools/run-guards`, an unknown kind
 * is a validation miss, and an admitted blocker is already the redacted domain value. The agent-host door
 * (`PATCH /api/agent-hosts/:id/executions/:eid/state`) uses the same schema as the tenant door.
 */
import { describe, expect, it } from 'vitest';
import { RUN_BLOCKER_DETAIL_MAX, RUN_BLOCKER_KINDS } from '@builderforce/agent-tools/run-guards';
import { zRunBlocker } from './runBlocker.schemas';
import { ExecutionStateBody } from './agentHostRoutes.schemas';

const SECRET = 'ghp_' + 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8';
const blocker = { kind: 'environment_unavailable', reason: 'The sandbox has no network.', evidence: 'getaddrinfo ENOTFOUND registry', nextAction: 'Enable egress for the registry.' };

describe('zRunBlocker', () => {
  it.each(RUN_BLOCKER_KINDS)('admits the shared kind %s', (kind) => {
    expect(zRunBlocker.safeParse({ ...blocker, kind }).success).toBe(true);
  });

  it('rejects an unknown kind, naming the field', () => {
    const parsed = zRunBlocker.safeParse({ ...blocker, kind: 'gave_up' });
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues[0]?.path).toEqual(['kind']);
  });

  it('rejects a missing or over-long field', () => {
    expect(zRunBlocker.safeParse({ ...blocker, nextAction: undefined }).success).toBe(false);
    expect(zRunBlocker.safeParse({ ...blocker, evidence: 'e'.repeat(RUN_BLOCKER_DETAIL_MAX + 1) }).success).toBe(false);
  });

  it('turns an admitted blocker into the redacted domain value', () => {
    const parsed = zRunBlocker.parse({ ...blocker, evidence: `token ${SECRET}` });
    expect(parsed.kind).toBe('environment_unavailable');
    expect(JSON.stringify(parsed)).not.toContain(SECRET);
  });
});

describe('agent-host ExecutionStateBody', () => {
  it('carries a blocker on a failed report', () => {
    expect(ExecutionStateBody.parse({ status: 'failed', blocker }).blocker).toEqual(blocker);
  });

  it('rejects an unknown kind and a blocker on a non-failed report', () => {
    expect(ExecutionStateBody.safeParse({ status: 'failed', blocker: { ...blocker, kind: 'gave_up' } }).success).toBe(false);
    const completed = ExecutionStateBody.safeParse({ status: 'completed', blocker });
    expect(completed.success).toBe(false);
    expect(completed.error?.issues[0]?.path).toEqual(['blocker']);
  });

  it('still admits a report without a blocker, as older hosts send it', () => {
    expect(ExecutionStateBody.parse({ status: 'failed', errorMessage: 'crashed', blocker: null }).blocker).toBeNull();
    expect(ExecutionStateBody.safeParse({ status: 'running' }).success).toBe(true);
  });
});
