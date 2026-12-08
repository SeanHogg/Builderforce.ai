import { describe, expect, it } from 'vitest';
import { createEventLog, type Assignment, type Workforce, type WorkforceOrg } from '@builderforce/agent-workforce';
import { agentRunKey } from '@/lib/canvas/agentRunState';
import { publishWorkforceRuns } from './publishWorkforceRuns';
import { runSnapshotFor } from './workforceRunSnapshots';

describe('publishWorkforceRuns restore', () => {
  it('regression: a log.restore whose seq does not jump rebuilds the published runs from the history', () => {
    const events = createEventLog();
    const assignments: Assignment[] = [{ id: 'task-1', agentId: 'a', task: 'Work.', by: 'host', depth: 0, status: 'running' }];
    const org = { name: 'Fixture', autonomy: 'supervised', agents: [{ id: 'a', role: 'worker', tools: [], triggers: [] }] } as unknown as WorkforceOrg;
    const workforce = { events, assignments: () => assignments, approvals: () => [], spentMc: () => 0, capMc: undefined } as unknown as Workforce;
    const cells = new Map<string | number, ReturnType<typeof runSnapshotFor>>();
    publishWorkforceRuns({ org, workforce }, 's', { write: (key, snapshot) => void cells.set(key, snapshot) }, () => 0);
    events.emit({ type: 'run.event', agentId: 'a', runId: 'r', kind: 'model.completed', step: 1 });
    expect(cells.get(agentRunKey('s', 'a'))).toEqual(runSnapshotFor({ state: 'thinking' }, 0));
    // Same seq (1) as the live event: no gap for a later event to reveal.
    events.restore([{ type: 'run.event', agentId: 'a', runId: 'r', kind: 'tool.dispatched', step: 1, tool: 'knowledge.write', seq: 1, ts: 0 }]);
    expect(cells.get(agentRunKey('s', 'a'))).toEqual(runSnapshotFor({ state: 'executing', tool: 'knowledge.write' }, 0));
  });
});
