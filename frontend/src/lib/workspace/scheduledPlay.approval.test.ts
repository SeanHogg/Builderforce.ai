import { describe, expect, it, vi } from 'vitest';
import { approveGrants, GRANTS_NEEDS_REAPPROVAL_MESSAGE, GRANTS_NOT_APPROVED_MESSAGE, type GrantApproval } from '@builderforce/agent-workforce/grant-approval';
import type { PlayOutcome, PlaySession } from './workspacePlay';
import { runScheduledPlay, scheduledScopeFrom } from './scheduledPlay';

/** WC-G020 (pre-approved grants accepted by an unattended run) and WC-G023 (due objects run after Play). */
const grants = (tools: string[]) => ({
  name: 'g', autonomy: 'supervised' as const,
  agents: [{ id: 'a', role: 'r', lead: false, executive: false, tools, externalTools: [], budget: {} }],
  externalActions: [], alwaysApprove: [], sources: [], ceiling: {},
});

function reviewing(asks: string[], activates = true) {
  const gate = { grants: grants(asks), accept: vi.fn(), decline: vi.fn(), activated: async () => activates };
  const workforce = { assignments: vi.fn(() => [{ status: 'finished' }]), idle: vi.fn(async () => undefined) };
  const outcome = { status: 'review', launched: { workforce, grants: gate }, already: false } as unknown as PlayOutcome;
  const session: PlaySession<unknown> = { played: Promise.resolve(outcome), started: Promise.resolve(), cancel: vi.fn() };
  return { gate, workforce, session };
}

const approvalFor = (tools: string[]): GrantApproval => approveGrants(grants(tools), 'u1', new Date('2026-12-12T00:00:00Z'));

describe('the grant review of an unattended run', () => {
  it('regression: a pre-approved scheduled run accepts its grants instead of failing', async () => {
    const { gate, workforce, session } = reviewing(['intel.sources.read']);
    const report = vi.fn();
    const result = await runScheduledPlay({ search: '?play=scheduled&run=ok-1', play: () => session, report, loadApproval: async () => approvalFor(['intel.sources.read']) });
    expect(gate.accept).toHaveBeenCalledOnce();
    expect(workforce.idle).toHaveBeenCalled();
    expect(result).toEqual({ status: 'succeeded', detail: 'the workforce finished 1 assignment' });
  });

  it('regression: a manifest that now asks beyond the approved set fails with needs re-approval, and nothing is accepted', async () => {
    const { gate, session } = reviewing(['intel.sources.read', 'external.crm.lead']);
    const result = await runScheduledPlay({ search: '?play=scheduled&run=wide-1', play: () => session, report: vi.fn(), loadApproval: async () => approvalFor(['intel.sources.read']) });
    expect(result?.status).toBe('failed');
    expect(result?.detail).toContain(GRANTS_NEEDS_REAPPROVAL_MESSAGE.slice(0, 40));
    expect(gate.accept).not.toHaveBeenCalled();
    expect(gate.decline).toHaveBeenCalledOnce();
  });

  it('with no approval stored the run is blocked, as before', async () => {
    const { gate, session } = reviewing(['x']);
    const result = await runScheduledPlay({ search: '?play=scheduled&run=none-1', play: () => session, report: vi.fn(), loadApproval: async () => null });
    expect(result?.detail).toBe(GRANTS_NOT_APPROVED_MESSAGE.slice(0, 300));
    expect(gate.accept).not.toHaveBeenCalled();
  });

  it('reports an accepted review whose activation failed', async () => {
    const { session } = reviewing(['x'], false);
    const result = await runScheduledPlay({ search: '?play=scheduled&run=act-1', play: () => session, report: vi.fn(), loadApproval: async () => approvalFor(['x']) });
    expect(result?.status).toBe('failed');
    expect(result?.detail).toMatch(/could not start after the accept/);
  });
});

describe('scheduledScopeFrom', () => {
  it('reads the due objects and whether the session-level run is due', () => {
    expect(scheduledScopeFrom('?play=scheduled&run=r&objects=a,b&session=0')).toEqual({ objectIds: ['a', 'b'], sessionDue: false });
    expect(scheduledScopeFrom('?play=scheduled&run=r')).toEqual({ objectIds: [], sessionDue: true });
  });
});

describe('the due objects run after Play', () => {
  const active = () => {
    const workforce = { assignments: vi.fn(() => []), idle: vi.fn(async () => undefined) };
    const outcome = { status: 'active', launched: { workforce }, already: false } as unknown as PlayOutcome;
    return { played: Promise.resolve(outcome), started: Promise.resolve(), cancel: vi.fn() } as PlaySession<unknown>;
  };
  it('regression: a wake for objects runs them, and skips the app\'s own due schedule', async () => {
    const runObjects = vi.fn(async (ids: string[]) => ({ ran: ids.length, failures: [] }));
    const runDue = vi.fn(async () => ({ scheduled: true, fired: 1, failures: [] }));
    const result = await runScheduledPlay({ search: '?play=scheduled&run=obj-1&objects=o1,o2&session=0', play: () => active(), report: vi.fn(), runObjects, runDue });
    expect(runObjects).toHaveBeenCalledWith(['o1', 'o2']);
    expect(runDue).not.toHaveBeenCalled();
    expect(result?.detail).toContain('2 scheduled objects ran');
  });
  it('a failing object fails the run and says which', async () => {
    const result = await runScheduledPlay({ search: '?play=scheduled&run=obj-2&objects=o1', play: () => active(), report: vi.fn(), runObjects: async () => ({ ran: 0, failures: ['o1: no agent'] }) });
    expect(result?.status).toBe('failed');
    expect(result?.detail).toContain('o1: no agent');
  });
});
