import { describe, expect, it } from 'vitest';
import { handOffToWorkforceAgent } from './webWorkforceRoster';

function fakeWorkforce(settle: 'finished' | 'failed' | 'never') {
  const assignments: Array<{ id: string; status: string; output?: string; error?: string }> = [];
  const listeners = new Set<() => void>();
  return {
    assign: (agentId: string) => {
      if (agentId === 'nobody') return { ok: false as const, error: 'No agent' };
      const entry = { id: 'task-1', status: 'running' } as (typeof assignments)[number];
      assignments.push(entry);
      if (settle !== 'never') queueMicrotask(() => { entry.status = settle; if (settle === 'finished') entry.output = 'done'; else entry.error = 'boom'; listeners.forEach((l) => l()); });
      return { ok: true as const, assignmentId: 'task-1' };
    },
    assignments: () => assignments as never,
    events: { subscribe: (l: () => void) => { listeners.add(l); return () => listeners.delete(l); } },
  };
}

describe('handOffToWorkforceAgent', () => {
  it('waits for the agent and answers with its output', async () => {
    expect(await handOffToWorkforceAgent(fakeWorkforce('finished') as never, 'dev', 'build it')).toEqual({ ok: true, agent: 'dev', report: 'done' });
  });
  it('regression: a failed agent is an error the run can read, not a silent success', async () => {
    const out = await handOffToWorkforceAgent(fakeWorkforce('failed') as never, 'dev', 'build it');
    expect(out).toMatchObject({ ok: false });
  });
  it('refuses when the workforce refuses the assignment', async () => {
    expect(await handOffToWorkforceAgent(fakeWorkforce('finished') as never, 'nobody', 'x')).toEqual({ ok: false, error: 'No agent' });
  });
  it('a wait that runs out answers running, the agent keeps working', async () => {
    const out = await handOffToWorkforceAgent(fakeWorkforce('never') as never, 'dev', 'x', { waitMs: 5 });
    expect(out).toMatchObject({ ok: true, running: true });
  });
});
