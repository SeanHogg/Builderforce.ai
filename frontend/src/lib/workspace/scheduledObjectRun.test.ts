import { describe, expect, it, vi } from 'vitest';
import { runDueObjects, type DueObject } from './scheduledObjectRun';

const workforce = (busy: string[] = []) => ({
  assign: vi.fn((agentId: string) => (agentId === 'broken' ? { ok: false as const, error: 'budget reached' } : { ok: true as const })),
  assignments: vi.fn(() => busy.map((agentId) => ({ agentId, status: 'running' }))),
  idle: vi.fn(async () => undefined),
});
const card = (id: string, kind: string, content: Record<string, unknown> = {}): DueObject => ({ id, kind, content });

describe('runDueObjects', () => {
  it('regression: a due agent card directs its workforce agent, then waits for the workforce', async () => {
    const wf = workforce();
    const result = await runDueObjects(wf as never, ['sales'], [card('o1', 'agent', { agentRef: 'Sales', title: 'Sales rep', description: 'Chase leads' })]);
    expect(wf.assign).toHaveBeenCalledWith('sales', 'Chase leads', 'person');
    expect(wf.idle).toHaveBeenCalled();
    expect(result).toEqual({ ran: 1, failures: [] });
  });
  it('names a card that has nothing to run, and an agent card no workforce agent matches', async () => {
    const wf = workforce();
    const result = await runDueObjects(wf as never, ['sales'], [card('o1', 'note', { title: 'Digest' }), card('o2', 'agent', { agentName: 'Ghost' })]);
    expect(result.ran).toBe(0);
    expect(result.failures).toEqual(['Digest: a note card has nothing to run in the cloud', 'o2: no agent of the workforce matches this card']);
    expect(wf.idle).not.toHaveBeenCalled();
  });
  it('reports an agent that refuses the direction', async () => {
    const result = await runDueObjects(workforce() as never, ['broken'], [card('o1', 'agent', { agentRef: 'broken', title: 'B' })]);
    expect(result).toEqual({ ran: 0, failures: ['B: budget reached'] });
  });
});
