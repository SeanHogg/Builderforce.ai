import { describe, expect, it, vi } from 'vitest';

vi.mock('./cloudAgent/agent', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./cloudAgent/agent')>()),
  agentAllowsHostExecution: (rs: string | undefined) => rs !== 'cloud',
  resolveCloudAgent: vi.fn(),
}));
vi.mock('./cloudDispatch', () => ({ parseCloudAgentRef: () => undefined }));

const { agentHostMayRun, hostBypassReason, isHostBoundRun, wouldRunOnHost } = await import('./runHostBinding');

describe('runHostBinding — write-scoped runs (HOST-G015)', () => {
  it('regression: a write-scoped run with a pinned host is NOT host-bound', () => {
    expect(isHostBoundRun(7, 'both', true)).toBe(false);
    expect(hostBypassReason(7, 'both', true)).toBe('write-scoped');
  });

  it('keeps the existing rule for an ordinary run', () => {
    expect(isHostBoundRun(7, 'both')).toBe(true);
    expect(isHostBoundRun(7, 'cloud')).toBe(false);
    expect(isHostBoundRun(null, 'both', true)).toBe(false);
    expect(hostBypassReason(7, 'cloud', true)).toBe('cloud-only-agent');
    expect(hostBypassReason(null, 'both', true)).toBeNull();
    expect(hostBypassReason(7, 'both')).toBeNull();
  });

  it('regression: wouldRunOnHost agrees with the dispatcher for a write-scoped run (round 4, L3)', async () => {
    const task = { assignedAgentHostId: 5, assignedAgentRef: null };
    // No named agent: an ordinary run is conservatively "on host"; a write-scoped one never is.
    expect(await wouldRunOnHost({} as never, 7, { task })).toBe(true);
    expect(await wouldRunOnHost({} as never, 7, { task, writeScoped: true })).toBe(false);
  });

  it('only the cloud enforces a write scope: an on-prem host may run only an unscoped run', () => {
    expect(agentHostMayRun(false)).toBe(true);
    expect(agentHostMayRun(true)).toBe(false);
  });
});
