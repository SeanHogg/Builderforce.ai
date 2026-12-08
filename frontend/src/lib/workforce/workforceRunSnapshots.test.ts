/**
 * The room's stations show the workforce (F5, AVR-17): one mapping from a workforce's reading of an agent to the run
 * snapshot the stations read, a publisher that keeps those cells in step with the workforce's event stream, and the
 * three-agent fixture the acceptance names (waiting, running, failed) held against the status the accessible list reads.
 */
import { describe, expect, it } from 'vitest';
import { createEventLog, workforceStatus, type Assignment, type PendingApproval, type Workforce, type WorkforceOrg } from '@builderforce/agent-workforce';
import { AGENT_RUN_STATES, agentRunKey, agentStateFromSnapshot, type AgentRunState } from '@/lib/canvas/agentRunState';
import { publishWorkforceRuns, type RunCellWriter } from './publishWorkforceRuns';
import { runSnapshotFor } from './workforceRunSnapshots';
import { workforceAgentReadings } from './workforceRunTestHelpers';

const SESSION = 'session-7';

type Snapshot = Parameters<RunCellWriter['write']>[1];

function memoryWriter() {
  const cells = new Map<string | number, Snapshot>();
  const writes: Array<[string | number, Snapshot]> = [];
  const writer: RunCellWriter = { write: (key, snapshot) => void (cells.set(key, snapshot), writes.push([key, snapshot])) };
  const stateOf = (agentId: string): AgentRunState => agentStateFromSnapshot(cells.get(agentRunKey(SESSION, agentId)) ?? runSnapshotFor({ state: 'idle' }, 0));
  return { writer, cells, writes, stateOf };
}

/** A workforce reduced to what the status and the publisher read: its event log, assignments and approvals. */
function fixtureWorkforce(agentIds: string[]) {
  const events = createEventLog();
  const assignments: Assignment[] = [];
  let approvals: PendingApproval[] = [];
  const org = { name: 'Fixture', autonomy: 'supervised', agents: agentIds.map((id) => ({ id, role: 'worker', tools: [], triggers: [] })) } as unknown as WorkforceOrg;
  const workforce = { events, assignments: () => assignments, approvals: () => approvals, spentMc: () => 0, capMc: undefined } as unknown as Workforce;
  return {
    org,
    workforce,
    assign: (agentId: string, status: Assignment['status'], error?: string) => {
      const existing = assignments.find((entry) => entry.agentId === agentId);
      if (existing) Object.assign(existing, { status, ...(error ? { error } : {}) });
      else assignments.push({ id: `task-${assignments.length + 1}`, agentId, task: 'Work.', by: 'host', depth: 0, status, ...(error ? { error } : {}) });
    },
    runEvent: (agentId: string, kind: string, extra: Record<string, unknown> = {}) => events.emit({ type: 'run.event', agentId, runId: `run-${agentId}`, kind, step: 1, ...extra }),
    settle: (agentId: string, outcome: string, error?: string) => events.emit({ type: 'run.settled', agentId, runId: `run-${agentId}`, outcome, ...(error ? { error } : {}) }),
    ask: (agentId: string, tool: string) => {
      approvals = [{ id: 'approval-1', agentId, runId: `run-${agentId}`, tool, reason: 'External action.', args: {} }];
      events.emit({ type: 'approval.requested', approvalId: 'approval-1', agentId, tool, summary: tool });
    },
    answer: () => {
      approvals = [];
      events.emit({ type: 'approval.resolved', approvalId: 'approval-1', approved: true, by: 'person' });
    },
  };
}

describe('runSnapshotFor', () => {
  it.each(AGENT_RUN_STATES.map((state) => [state]))('a %s agent reads back as %s through the room\'s own mapping', (state) => {
    expect(agentStateFromSnapshot(runSnapshotFor({ state, tool: 'external.publish', error: 'boom' }, 1_000))).toBe(state);
  });

  it('carries the tool in flight and the failure it names', () => {
    expect(runSnapshotFor({ state: 'executing', tool: 'knowledge.write' }, 5).activity).toMatchObject({ phase: 'tool', label: 'knowledge.write' });
    expect(runSnapshotFor({ state: 'waiting', tool: 'external.publish' }, 5).pendingConfirm).toMatchObject({ name: 'external.publish' });
    expect(runSnapshotFor({ state: 'failed', error: 'The model gateway answered 503.' }, 5).error).toBe('The model gateway answered 503.');
  });
});

describe('workforceAgentReadings', () => {
  it('maps each assignment status to the state its agent is in', () => {
    const f = fixtureWorkforce(['queued', 'running', 'finished', 'failed', 'cancelled', 'none']);
    f.assign('queued', 'queued');
    f.assign('running', 'running');
    f.assign('finished', 'finished');
    f.assign('failed', 'failed', 'The run used its step budget.');
    f.assign('cancelled', 'cancelled');
    const readings = workforceAgentReadings(workforceStatus(f.org, f.workforce), f.workforce.events.history());
    expect(Object.fromEntries(Object.entries(readings).map(([id, reading]) => [id, reading.state]))).toEqual({
      queued: 'idle', running: 'thinking', finished: 'idle', failed: 'failed', cancelled: 'idle', none: 'idle',
    });
    expect(readings.failed).toEqual({ state: 'failed', error: 'The run used its step budget.' });
  });

  it('reads a running agent off its own current run: executing while a tool is dispatched, recovering after a recovery', () => {
    const f = fixtureWorkforce(['a', 'b']);
    f.assign('a', 'running');
    f.assign('b', 'running');
    f.runEvent('a', 'tool.dispatched', { tool: 'knowledge.write' });
    f.runEvent('b', 'run.recovered');
    const readings = workforceAgentReadings(workforceStatus(f.org, f.workforce), f.workforce.events.history());
    expect(readings.a).toEqual({ state: 'executing', tool: 'knowledge.write' });
    expect(readings.b).toEqual({ state: 'recovering' });
  });

  it('does not carry a settled run into the next: only the events since the last settle count', () => {
    const f = fixtureWorkforce(['a']);
    f.assign('a', 'running');
    f.runEvent('a', 'tool.dispatched', { tool: 'x' });
    f.settle('a', 'finished');
    f.assign('a', 'running');
    expect(workforceAgentReadings(workforceStatus(f.org, f.workforce), f.workforce.events.history()).a).toEqual({ state: 'thinking' });
  });

  it('a pending approval makes its agent wait, whatever its run says', () => {
    const f = fixtureWorkforce(['a']);
    f.assign('a', 'running');
    f.runEvent('a', 'tool.dispatched', { tool: 'external.publish' });
    f.ask('a', 'external_publish');
    expect(workforceAgentReadings(workforceStatus(f.org, f.workforce), f.workforce.events.history()).a).toEqual({ state: 'waiting', tool: 'external_publish' });
  });
});

describe('publishWorkforceRuns', () => {
  it('writes each agent under agentRunKey(sessionId, agentId), only when its state changed', () => {
    const f = fixtureWorkforce(['a', 'b']);
    const sink = memoryWriter();
    publishWorkforceRuns(f, SESSION, sink.writer);
    expect([...sink.cells.keys()].sort()).toEqual([agentRunKey(SESSION, 'a'), agentRunKey(SESSION, 'b')]);
    const before = sink.writes.length;
    f.workforce.events.emit({ type: 'budget.updated', spentMc: 0 });
    expect(sink.writes.length).toBe(before);
    f.assign('a', 'running');
    f.runEvent('a', 'model.completed');
    expect(sink.stateOf('a')).toBe('thinking');
    expect(sink.stateOf('b')).toBe('idle');
  });

  it('AVR-17: a three-agent fixture in waiting, running and failed shows the states the workforce status reports', () => {
    const f = fixtureWorkforce(['approver', 'runner', 'breaker']);
    const sink = memoryWriter();
    publishWorkforceRuns(f, SESSION, sink.writer);

    // All three start work.
    for (const id of ['approver', 'runner', 'breaker']) {
      f.assign(id, 'running');
      f.runEvent(id, 'run.started');
    }
    expect(['approver', 'runner', 'breaker'].map(sink.stateOf)).toEqual(['thinking', 'thinking', 'thinking']);

    // One runs a tool, one asks a person, one fails.
    f.runEvent('runner', 'tool.dispatched', { tool: 'knowledge.write' });
    f.ask('approver', 'external_publish');
    f.assign('breaker', 'failed', 'The run used its step budget.');
    f.settle('breaker', 'failed', 'The run used its step budget.');

    expect(sink.stateOf('runner')).toBe('executing');
    expect(sink.stateOf('approver')).toBe('waiting');
    expect(sink.stateOf('breaker')).toBe('failed');

    // The accessible list reads `workforceStatus`: the room agrees with it, row for row.
    const status = workforceStatus(f.org, f.workforce);
    const row = (id: string) => status.agents.find((agent) => agent.id === id)!;
    expect(row('runner').status).toBe('running');
    expect(status.approvals.map((approval) => approval.agentId)).toEqual(['approver']);
    expect(row('breaker').status).toBe('failed');
    const inList = (id: string): AgentRunState => (status.approvals.some((approval) => approval.agentId === id) ? 'waiting' : row(id).status === 'failed' ? 'failed' : row(id).status === 'running' ? 'executing' : 'idle');
    for (const id of ['approver', 'runner', 'breaker']) expect(sink.stateOf(id)).toBe(inList(id));

    // The transition back: the person answers, and the approver is no longer waiting.
    f.answer();
    expect(sink.stateOf('approver')).toBe('thinking');
  });

  it('regression: stopping clears every station, so a stopped workforce is not frozen on its last state', () => {
    const f = fixtureWorkforce(['a']);
    const sink = memoryWriter();
    const stop = publishWorkforceRuns(f, SESSION, sink.writer);
    f.assign('a', 'running');
    f.ask('a', 'external_publish');
    expect(sink.stateOf('a')).toBe('waiting');
    stop();
    expect(sink.stateOf('a')).toBe('idle');
    const writes = sink.writes.length;
    f.runEvent('a', 'tool.dispatched', { tool: 'x' });
    expect(sink.writes.length).toBe(writes);
  });
});
