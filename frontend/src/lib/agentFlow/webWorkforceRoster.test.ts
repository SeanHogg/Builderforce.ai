import { describe, expect, it, vi } from 'vitest';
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

describe('handOffToWorkforceAgent: Stop', () => {
  it('regression: Stop while the agent works cancels its assignment and answers at once', async () => {
    const workforce = { ...fakeWorkforce('never'), cancelAgent: vi.fn(() => true) };
    const controller = new AbortController();
    const pending = handOffToWorkforceAgent(workforce as never, 'dev', 'build it', { signal: controller.signal, waitMs: 60_000 });
    controller.abort();
    expect(await pending).toEqual({ ok: false, error: 'dev was stopped' });
    expect(workforce.cancelAgent).toHaveBeenCalledWith('dev', expect.any(String));
  });

  it('regression: a signal already aborted never assigns, and answers at once', async () => {
    const assign = vi.fn();
    const workforce = { ...fakeWorkforce('never'), assign, cancelAgent: vi.fn() };
    const controller = new AbortController();
    controller.abort();
    const out = await handOffToWorkforceAgent(workforce as never, 'dev', 'build it', { signal: controller.signal });
    expect(out).toMatchObject({ ok: false });
    expect(assign).not.toHaveBeenCalled();
    expect(workforce.cancelAgent).not.toHaveBeenCalled();
  });

  it('an agent that settles on its own is not cancelled when Stop comes later', async () => {
    const workforce = { ...fakeWorkforce('finished'), cancelAgent: vi.fn() };
    const controller = new AbortController();
    expect(await handOffToWorkforceAgent(workforce as never, 'dev', 'x', { signal: controller.signal })).toMatchObject({ ok: true, report: 'done' });
    controller.abort();
    expect(workforce.cancelAgent).not.toHaveBeenCalled();
  });
});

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
