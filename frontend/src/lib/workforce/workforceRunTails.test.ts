/**
 * The publisher keeps each agent's current-run tail per event instead of rescanning the history (m7). The mapping reads the
 * tails; over a long history the incremental result must equal the full scan, event for event.
 */
import { describe, expect, it } from 'vitest';
import { createEventLog, type Assignment, type Workforce, type WorkforceEvent, type WorkforceOrg } from '@builderforce/agent-workforce';
import { agentRunKey } from '@/lib/canvas/agentRunState';
import { publishWorkforceRuns, type RunCellWriter } from './publishWorkforceRuns';
import { foldRunTail, RUN_TAIL_LIMIT, runSnapshotFor, runTailsOf, workforceAgentReadingsFromTails } from './workforceRunSnapshots';
import { scanRunningReading, workforceAgentReadings } from './workforceRunTestHelpers';

const AGENTS = ['a', 'b', 'c', 'd'];
const KINDS = ['run.started', 'model.completed', 'tool.dispatched', 'tool.completed'];

/** A long deterministic history: every agent runs, settles and runs again, interleaved. */
function longHistory(length: number): WorkforceEvent[] {
  const log = createEventLog({ limit: length + 10 });
  for (let n = 0; n < length; n += 1) {
    const agentId = AGENTS[(n * 7) % AGENTS.length]!;
    if (n % 11 === 0) log.emit({ type: 'run.settled', agentId, runId: `run-${agentId}`, outcome: 'finished' });
    else if (n % 13 === 0) log.emit({ type: 'budget.updated', spentMc: n });
    else log.emit({ type: 'run.event', agentId, runId: `run-${agentId}`, kind: KINDS[n % KINDS.length]!, step: n, ...(n % 4 === 2 ? { tool: `tool-${n % 5}` } : {}) });
  }
  return [...log.history()];
}

const status = (running: string[]) => ({
  agents: AGENTS.map((id) => ({ id, role: 'worker', department: null, status: running.includes(id) ? ('running' as const) : ('idle' as const), task: null })),
  approvals: [],
  assignments: [],
});

describe('the per-agent run tail', () => {
  it('regression: the incremental index equals the full scan over a long history, after every event', () => {
    const history = longHistory(3_000);
    const incremental: Parameters<typeof foldRunTail>[0] = new Map();
    history.forEach((event, at) => {
      foldRunTail(incremental, event);
      if (at % 97 !== 0 && at !== history.length - 1) return;
      const full = runTailsOf(history.slice(0, at + 1));
      expect([...incremental.keys()].sort()).toEqual([...full.keys()].sort());
      for (const [agentId, tail] of full) expect(incremental.get(agentId)).toEqual(tail);
    });
  });

  it('regression: the readings from the tails equal the readings from the whole history', () => {
    const history = longHistory(3_000);
    const running = status(['a', 'b', 'c']);
    expect(workforceAgentReadingsFromTails(running, runTailsOf(history))).toEqual(workforceAgentReadings(running, history));
  });

  it('regression: the tail readings equal the independent whole-history scan on a long history with settles', () => {
    const history = longHistory(3_000);
    const readings = workforceAgentReadingsFromTails(status(AGENTS), runTailsOf(history));
    for (const agentId of AGENTS) expect(readings[agentId]).toEqual(scanRunningReading(history, agentId));
  });

  it('regression: a trimmed tail still equals the whole-history scan on a history with no settles and over 512 events', () => {
    const log = createEventLog({ limit: 5_000 });
    log.emit({ type: 'run.event', agentId: 'a', runId: 'r', kind: 'tool.dispatched', step: 0, tool: 'external.publish' });
    for (let n = 1; n < RUN_TAIL_LIMIT * 4; n += 1) {
      log.emit({ type: 'run.event', agentId: 'a', runId: 'r', kind: 'tool.completed', step: n });
      log.emit({ type: 'run.event', agentId: 'b', runId: 'r', kind: KINDS[n % KINDS.length]!, step: n, ...(n % 3 === 0 ? { tool: `tool-${n % 5}` } : {}) });
    }
    const history = [...log.history()];
    expect(history.length).toBeGreaterThan(RUN_TAIL_LIMIT * 2);
    const readings = workforceAgentReadingsFromTails(status(['a', 'b']), runTailsOf(history));
    expect(readings.a).toEqual({ state: 'executing', tool: 'external.publish' });
    for (const agentId of ['a', 'b']) expect(readings[agentId]).toEqual(scanRunningReading(history, agentId));
  });

  it('regression: trimming keeps the latest state-bearing event when the newest window holds only non-state kinds', () => {
    const tails: Parameters<typeof foldRunTail>[0] = new Map();
    const log = createEventLog({ limit: 5_000 });
    foldRunTail(tails, log.emit({ type: 'run.event', agentId: 'a', runId: 'r', kind: 'run.recovered', step: 0 }));
    for (let n = 1; n < RUN_TAIL_LIMIT * 3; n += 1) foldRunTail(tails, log.emit({ type: 'run.event', agentId: 'a', runId: 'r', kind: 'context.trimmed', step: n }));
    expect(tails.get('a')!.length).toBeLessThan(RUN_TAIL_LIMIT * 2);
    expect(workforceAgentReadingsFromTails(status(['a']), tails).a).toEqual({ state: 'recovering' });
  });

  it('a settle clears only its own agent\'s tail', () => {
    const log = createEventLog();
    log.emit({ type: 'run.event', agentId: 'a', runId: 'r', kind: 'run.started', step: 1 });
    log.emit({ type: 'run.event', agentId: 'b', runId: 'r', kind: 'run.started', step: 1 });
    log.emit({ type: 'run.settled', agentId: 'a', runId: 'r', outcome: 'finished' });
    const tails = runTailsOf(log.history());
    expect(tails.has('a')).toBe(false);
    expect(tails.get('b')).toHaveLength(1);
  });

  it('regression: the publisher\'s cells equal the full-scan readings after a long stream of events', () => {
    const events = createEventLog({ limit: 10_000 });
    const assignments: Assignment[] = AGENTS.map((agentId, n) => ({ id: `task-${n}`, agentId, task: 'Work.', by: 'host', depth: 0, status: 'running' }));
    const org = { name: 'Fixture', autonomy: 'supervised', agents: AGENTS.map((id) => ({ id, role: 'worker', tools: [], triggers: [] })) } as unknown as WorkforceOrg;
    const workforce = { events, assignments: () => assignments, approvals: () => [], spentMc: () => 0, capMc: undefined } as unknown as Workforce;
    const cells = new Map<string | number, ReturnType<typeof runSnapshotFor>>();
    const writer: RunCellWriter = { write: (key, snapshot) => void cells.set(key, snapshot) };
    publishWorkforceRuns({ org, workforce }, 's', writer, () => 0);
    for (const event of longHistory(1_500)) events.emit(event as Parameters<typeof events.emit>[0]);
    const expected = workforceAgentReadings(
      { agents: AGENTS.map((id) => ({ id, role: 'worker', department: null, status: 'running' as const, task: null })), approvals: [], assignments: [] },
      events.history(),
    );
    for (const agentId of AGENTS) expect(cells.get(agentRunKey('s', agentId))).toEqual(runSnapshotFor(expected[agentId]!, 0));
  });

  it('regression: a run that never settles keeps its tail bounded, and the newest events are the ones kept', () => {
    const log = createEventLog({ limit: RUN_TAIL_LIMIT * 10 });
    const tails: Parameters<typeof foldRunTail>[0] = new Map();
    for (let n = 0; n < RUN_TAIL_LIMIT * 6; n += 1) {
      log.emit({ type: 'run.event', agentId: 'a', runId: 'r', kind: 'model.completed', step: n });
      foldRunTail(tails, log.history().at(-1)!);
      expect(tails.get('a')!.length).toBeLessThan(RUN_TAIL_LIMIT * 2);
    }
    const tail = tails.get('a')!;
    expect(tail.length).toBeGreaterThanOrEqual(RUN_TAIL_LIMIT);
    expect(tail.at(-1)).toMatchObject({ step: RUN_TAIL_LIMIT * 6 - 1 });
  });

  it('regression: an agent whose tail was trimmed still reads the state of its latest event', () => {
    const log = createEventLog({ limit: RUN_TAIL_LIMIT * 10 });
    for (let n = 0; n < RUN_TAIL_LIMIT * 5; n += 1) log.emit({ type: 'run.event', agentId: 'a', runId: 'r', kind: 'model.completed', step: n });
    log.emit({ type: 'run.event', agentId: 'a', runId: 'r', kind: 'tool.dispatched', step: 9_999, tool: 'external.publish' });
    const readings = workforceAgentReadingsFromTails(status(['a']), runTailsOf(log.history()));
    expect(readings.a).toEqual({ state: 'executing', tool: 'external.publish' });
  });

  it('regression: a silent log.restore rebuilds the publisher\'s tails once a live event skips numbers', () => {
    const events = createEventLog();
    const assignments: Assignment[] = [{ id: 'task-1', agentId: 'a', task: 'Work.', by: 'host', depth: 0, status: 'running' }];
    const org = { name: 'Fixture', autonomy: 'supervised', agents: [{ id: 'a', role: 'worker', tools: [], triggers: [] }] } as unknown as WorkforceOrg;
    const workforce = { events, assignments: () => assignments, approvals: () => [], spentMc: () => 0, capMc: undefined } as unknown as Workforce;
    const cells = new Map<string | number, ReturnType<typeof runSnapshotFor>>();
    publishWorkforceRuns({ org, workforce }, 's', { write: (key, snapshot) => void cells.set(key, snapshot) }, () => 0);
    events.emit({ type: 'run.event', agentId: 'a', runId: 'r', kind: 'model.completed', step: 1 });
    expect(cells.get(agentRunKey('s', 'a'))).toEqual(runSnapshotFor({ state: 'thinking' }, 0));
    events.restore([{ type: 'run.event', agentId: 'a', runId: 'r', kind: 'tool.dispatched', step: 1, tool: 'knowledge.write', seq: 10, ts: 0 }]);
    events.emit({ type: 'run.event', agentId: 'a', runId: 'r', kind: 'tool.completed', step: 2 });
    expect(cells.get(agentRunKey('s', 'a'))).toEqual(runSnapshotFor({ state: 'executing', tool: 'knowledge.write' }, 0));
  });

  it('regression: the publisher stays correct, and reads no history scan, over a run that never settles', () => {
    const events = createEventLog({ limit: 10_000 });
    const assignments: Assignment[] = [{ id: 'task-1', agentId: 'a', task: 'Work.', by: 'host', depth: 0, status: 'running' }];
    const org = { name: 'Fixture', autonomy: 'supervised', agents: [{ id: 'a', role: 'worker', tools: [], triggers: [] }] } as unknown as WorkforceOrg;
    let historyReads = 0;
    const counting = { ...events, history: () => (historyReads += 1, events.history()) } as typeof events;
    const workforce = { events: counting, assignments: () => assignments, approvals: () => [], spentMc: () => 0, capMc: undefined } as unknown as Workforce;
    const cells = new Map<string | number, ReturnType<typeof runSnapshotFor>>();
    publishWorkforceRuns({ org, workforce }, 's', { write: (key, snapshot) => void cells.set(key, snapshot) }, () => 0);
    const readsAfterStart = historyReads;
    for (let n = 0; n < RUN_TAIL_LIMIT * 3; n += 1) events.emit({ type: 'run.event', agentId: 'a', runId: 'r', kind: 'model.completed', step: n });
    events.emit({ type: 'run.event', agentId: 'a', runId: 'r', kind: 'tool.dispatched', step: 9_999, tool: 'external.publish' });
    expect(cells.get(agentRunKey('s', 'a'))).toEqual(runSnapshotFor({ state: 'executing', tool: 'external.publish' }, 0));
    expect(historyReads).toBe(readsAfterStart);
  });
});
