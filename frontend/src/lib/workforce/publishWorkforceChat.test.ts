import { describe, expect, it, vi } from 'vitest';
import type { GrantDecision, Workforce, WorkforceChatEntry, WorkforceEvent, WorkforceOrg } from '@builderforce/agent-workforce';
import { bindWorkforceChat, publishWorkforceRuns } from './publishWorkforceRuns';

const stamp = { seq: 7, ts: 1000, workforceId: 'app/web/Growth' };
const ev = (body: Record<string, unknown>): WorkforceEvent => ({ ...stamp, ...body }) as WorkforceEvent;

describe('publishWorkforceRuns → the session chat', () => {
  const org = { name: 'Growth', autonomy: 'supervised', agents: [{ id: 'research', role: 'Researcher', tools: [], triggers: [] }] } as unknown as WorkforceOrg;

  function fake() {
    const listeners = new Set<(event: WorkforceEvent) => void>();
    const events = { history: () => [], subscribe: (l: (event: WorkforceEvent) => void) => (listeners.add(l), () => listeners.delete(l)), onRestore: () => () => undefined };
    const workforce = { events, assignments: () => [], approvals: () => [], spentMc: () => 0 } as unknown as Workforce;
    let state: GrantDecision = 'pending';
    let active = false;
    const gateListeners = new Set<(state: GrantDecision) => void>();
    let activate!: (ok: boolean) => void;
    const activated = new Promise<boolean>((resolve) => { activate = resolve; });
    const grants = {
      state: () => state, active: () => active, activated: () => activated,
      subscribe: (l: (state: GrantDecision) => void) => (gateListeners.add(l), () => gateListeners.delete(l)),
    } as never;
    return {
      launched: { org, workforce, grants },
      emit: (event: WorkforceEvent) => listeners.forEach((l) => l(event)),
      accept: () => { state = 'accepted'; gateListeners.forEach((l) => l(state)); active = true; activate(true); },
    };
  }

  it('says the grant review at once to a chat bound later, forwards live messages, then says the team is active', async () => {
    const f = fake();
    const stop = publishWorkforceRuns(f.launched, 'chat-s1', { write: () => undefined }, () => 0);
    const heard: WorkforceChatEntry[] = [];
    const unbind = bindWorkforceChat('chat-s1', (entry) => heard.push(entry));
    expect(heard.map((e) => e.kind === 'grants' && e.state)).toEqual(['pending']);

    f.accept();
    await vi.waitFor(() => expect(heard.some((e) => e.kind === 'grants' && e.state === 'active')).toBe(true));

    f.emit(ev({ type: 'task.assigned', agentId: 'research', runId: 'r', task: 'Find leads', by: 'person' }));
    expect(heard.at(-1)).toMatchObject({ kind: 'assignment', agentId: 'research' });

    unbind();
    f.emit(ev({ type: 'run.settled', agentId: 'research', runId: 'r', outcome: 'finished', output: 'done', seq: 8 }));
    expect(heard.at(-1)).toMatchObject({ kind: 'assignment' });
    stop();
  });
});
