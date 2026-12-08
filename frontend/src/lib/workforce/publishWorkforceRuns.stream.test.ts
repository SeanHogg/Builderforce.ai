import { describe, expect, it, vi } from 'vitest';
import type { Assignment, Workforce, WorkforceEvent, WorkforceOrg } from '@builderforce/agent-workforce';
import { agentRunKey } from '@/lib/canvas/agentRunState';
import { publishWorkforceRuns } from './publishWorkforceRuns';
import { runSnapshotFor } from './workforceRunSnapshots';

const org = { name: 'Fixture', autonomy: 'supervised', agents: [{ id: 'a', role: 'worker', tools: [], triggers: [] }] } as unknown as WorkforceOrg;
const assignments: Assignment[] = [{ id: 'task-1', agentId: 'a', task: 'Work.', by: 'host', depth: 0, status: 'running' }];

const event = (seq: number, extra: Record<string, unknown> = {}): WorkforceEvent =>
  ({ type: 'run.event', agentId: 'a', runId: 'r', kind: 'model.completed', step: seq, seq, ts: seq, ...extra }) as WorkforceEvent;

/** A hand-driven event source: the test decides what `history()` holds and when a live event is announced. */
function fakeWorkforce(held: WorkforceEvent[]) {
  const listeners = new Set<(event: WorkforceEvent) => void>();
  const offEvent = vi.fn();
  const offRestore = vi.fn();
  let reads = 0;
  const events = {
    history: () => (reads += 1, held),
    subscribe: (listener: (event: WorkforceEvent) => void) => {
      listeners.add(listener);
      return () => {
        offEvent();
        listeners.delete(listener);
      };
    },
    onRestore: () => offRestore,
  };
  const workforce = { events, assignments: () => assignments, approvals: () => [], spentMc: () => 0, capMc: undefined } as unknown as Workforce;
  return { workforce, announce: (live: WorkforceEvent) => listeners.forEach((listener) => listener(live)), offEvent, offRestore, reads: () => reads };
}

describe('publishWorkforceRuns stream continuity', () => {
  it('regression: a live event that skips seqs rebuilds the published runs from the history, a contiguous one does not read it', () => {
    const held = [event(1)];
    const fake = fakeWorkforce(held);
    const cells = new Map<string | number, ReturnType<typeof runSnapshotFor>>();
    publishWorkforceRuns({ org, workforce: fake.workforce }, 's', { write: (key, snapshot) => void cells.set(key, snapshot) }, () => 0);
    expect(cells.get(agentRunKey('s', 'a'))).toEqual(runSnapshotFor({ state: 'thinking' }, 0));

    const contiguous = event(2);
    held.push(contiguous);
    const before = fake.reads();
    fake.announce(contiguous);
    expect(fake.reads()).toBe(before);

    // seq 3 was never announced and the history changed silently: the gap sends the publisher back to the history.
    held.push(event(3, { kind: 'tool.dispatched', tool: 'knowledge.write' }));
    const live = event(4, { kind: 'tool.dispatched', tool: 'knowledge.write' });
    held.push(live);
    fake.announce(live);
    expect(fake.reads()).toBeGreaterThan(before);
    expect(cells.get(agentRunKey('s', 'a'))).toEqual(runSnapshotFor({ state: 'executing', tool: 'knowledge.write' }, 0));
  });

  it('regression: the dispose function unsubscribes from both the event stream and the restore notice', () => {
    const fake = fakeWorkforce([]);
    const dispose = publishWorkforceRuns({ org, workforce: fake.workforce }, 's', { write: () => undefined }, () => 0);
    expect(fake.offEvent).not.toHaveBeenCalled();
    expect(fake.offRestore).not.toHaveBeenCalled();
    dispose();
    expect(fake.offEvent).toHaveBeenCalledTimes(1);
    expect(fake.offRestore).toHaveBeenCalledTimes(1);
  });
});
