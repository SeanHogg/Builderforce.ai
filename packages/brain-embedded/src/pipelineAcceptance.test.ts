import { describe, expect, it } from 'vitest';
import { CHILD_SPAWN_REFUSAL, type WorkflowMetric } from '@builderforce/agent-run';
import { executionPathOf } from './executionPath';
import { workflowDiagnostics } from './workflowDiagnostics';
import { workflowSpanEvent } from './runStore/runWorkflow';
import { formatPipelineAcceptance, pipelineAcceptanceOf, type PipelineAcceptanceInput } from './pipelineAcceptance';
import type { BrainTraceEvent } from './brainTraceEvent';
import { CHILD_SETTLED_LABEL, subagentRunIdsOf, type SubagentDiagnosticsInput } from './subagentDiagnostics';

let seq = 0;
/** One span (its opening metric too, as the cell keeps both); `running` leaves it open. */
function span(fields: Partial<WorkflowMetric> & Pick<WorkflowMetric, 'stage' | 'startedAt'>, durationMs = 10) {
  const id = `${fields.startedAt}:${++seq}`;
  const opened: WorkflowMetric = { schemaVersion: 1, id, entryPoint: 'vscode', step: 0, ...fields, status: 'running' };
  if (fields.status === 'running') return [workflowSpanEvent(opened)];
  const closed: WorkflowMetric = { ...opened, status: fields.status ?? 'completed', endedAt: fields.startedAt + durationMs, durationMs };
  return [workflowSpanEvent(opened), workflowSpanEvent(closed)];
}

const VERSIONS = { ui: '2026.12.1', api: '2026.12.1', uiBuildId: 'abc123', webviewBuildId: 'abc123' };

/** A root run with a route hop, and (unless `child` is false) one sub-agent that finished and settled. */
function trace(opts: { child?: boolean; childSpawns?: boolean; rootFails?: boolean; reportTurn?: boolean } = {}) {
  const events = [
    ...span({ runId: 'root', stage: 'surface', startedAt: 0 }),
    ...span({ runId: 'root', stage: 'route', startedAt: 10, ...(opts.rootFails ? { status: 'failed' as const } : {}) }),
    ...span({ runId: 'root', stage: 'kernel', operation: 'model_request', startedAt: 20 }),
  ];
  if (opts.child !== false) {
    events.push(
      ...span({ runId: 'c1', parentRunId: 'root', stage: 'route', startedAt: 30 }),
      ...span({ runId: 'c1', parentRunId: 'root', stage: 'finish', startedAt: 40 }),
      ...span({ runId: 'c1', parentRunId: 'root', stage: 'settle', startedAt: 50 }),
    );
    if (opts.childSpawns) events.push(...span({ runId: 'c1', parentRunId: 'root', stage: 'spawn', startedAt: 45 }));
    // A report-now (or steered) turn on the same child key is a run of its own (`brainRunHost.ts` gives each turn a new id).
    if (opts.reportTurn) {
      events.push(
        ...span({ runId: 'c1r', parentRunId: 'root', stage: 'route', startedAt: 60 }),
        ...span({ runId: 'c1r', parentRunId: 'root', stage: 'finish', startedAt: 70 }),
        ...span({ runId: 'c1r', parentRunId: 'root', stage: 'settle', startedAt: 80 }),
      );
    }
  }
  return events;
}

function input(events = trace(), extra: Partial<PipelineAcceptanceInput> = {}): PipelineAcceptanceInput {
  return {
    surface: 'VS Code (VSIX)',
    running: false,
    versions: VERSIONS,
    workflow: workflowDiagnostics(events),
    executionPath: executionPathOf(events) ?? undefined,
    ...extra,
  };
}

const verdicts = (i: PipelineAcceptanceInput) => Object.fromEntries(pipelineAcceptanceOf(i).checks.map((c) => [c.id, c.verdict]));

const child = (events: BrainTraceEvent[]): SubagentDiagnosticsInput =>
  ({ handle: 'a1', runIds: ['c1'], name: 'Ada', label: 'scan', owner: 'root-agent', depth: 1, running: false, events });
const refused: BrainTraceEvent = { ts: new Date(60).toISOString(), category: 'tool', label: 'spawn_agent', isError: true, result: { ok: false, error: CHILD_SPAWN_REFUSAL } };
const settled = (result: string): BrainTraceEvent => ({ ts: new Date(60).toISOString(), category: 'message', label: CHILD_SETTLED_LABEL, result });

describe('pipelineAcceptanceOf', () => {
  it('accepts a finished run on a packaged build whose child is routed, verified and settled', () => {
    const result = pipelineAcceptanceOf(input(trace(), { subagents: [child([settled('done')])] }));
    expect(result.checks.map((c) => c.verdict)).toEqual(['pass', 'pass', 'pass', 'pass', 'pass']);
    expect(result.accepted).toBe(true);
    expect(result.children).toEqual([expect.objectContaining({ runId: 'c1', parentRunId: 'root', owner: 'root-agent', depth: 1, verification: 'pass', settlement: 'done', spawned: false })]);
    expect(result.checks.find((c) => c.id === 'nestedSpawn')?.evidence).toMatch(/^structural: 1 child run/);
  });

  it('is accepted only when every check passes', () => {
    const result = pipelineAcceptanceOf(input());
    expect(result.accepted).toBe(result.checks.every((c) => c.verdict === 'pass'));
  });

  it('passes the build check on a stamped version; fails a dev build or a host/webview mismatch; unverified without a version', () => {
    expect(verdicts(input(trace(), { versions: { ...VERSIONS, uiBuildId: 'dev', webviewBuildId: undefined } })).build).toBe('fail');
    expect(verdicts(input(trace(), { versions: { ...VERSIONS, webviewBuildId: 'other' } })).build).toBe('fail');
    expect(verdicts(input(trace(), { versions: { ui: '1', api: '1' } })).build).toBe('pass');
    expect(verdicts(input(trace(), { versions: { uiBuildId: 'dev' } })).build).toBe('fail');
    expect(verdicts(input(trace(), { versions: { uiBuildId: 'abc', webviewBuildId: 'other' } })).build).toBe('fail');
    expect(verdicts(input(trace(), { versions: { ui: '1', uiBuildId: 'abc' } })).build).toBe('pass');
    expect(verdicts(input(trace(), { versions: { api: '1' } })).build).toBe('unverified');
    expect(verdicts(input(trace(), { versions: { ui: '  ' } })).build).toBe('unverified');
    expect(verdicts(input(trace(), { versions: { ui: '1', webviewBuildId: 'abc' } })).build).toBe('pass');
  });

  it('cannot use stale refusals without a measured child of this run', () => {
    const subagents = [child([refused])];
    const absent = input([], { subagents });
    expect(verdicts(absent)).toMatchObject({ route: 'not_observed', child: 'not_observed', nestedSpawn: 'not_observed' });
    expect(pipelineAcceptanceOf(absent).accepted).toBe(false);
    expect(verdicts(input(trace({ child: false }), { subagents })).nestedSpawn).toBe('not_observed');
    const stale = { ...child([refused, settled('failed')]), runIds: ['previous'] };
    const result = pipelineAcceptanceOf(input(trace(), { subagents: [stale] }));
    expect(result.children[0]).toMatchObject({ owner: null, settlement: 'done' });
    expect(result.checks.find((c) => c.id === 'nestedSpawn')?.evidence).toMatch(/^structural:/);
  });

  it('joins a child cell by its measured run id and checks its own settlement', () => {
    expect(subagentRunIdsOf(trace({ child: false }))).toEqual([]);
    const agent = { ...child([settled('done'), settled('failed')]), runIds: subagentRunIdsOf(trace()) };
    expect(agent.runIds).toEqual(['c1']);
    expect(verdicts(input(trace(), { subagents: [agent] })).child).toBe('fail');
    expect(verdicts(input(trace(), { subagents: [{ ...child([]), state: 'failed' }] })).child).toBe('fail');
    const live = { ...child([]), running: true };
    expect(pipelineAcceptanceOf(input(trace(), { subagents: [live] })).accepted).toBe(false);
  });

  it('joins every run of one child key (report-now turn)', () => {
    const events = trace({ reportTurn: true });
    const runIds = subagentRunIdsOf(events);
    expect(runIds).toEqual(['c1', 'c1r']);
    const result = pipelineAcceptanceOf(input(events, { subagents: [{ ...child([settled('done')]), runIds }] }));
    expect(result.children).toHaveLength(2);
    for (const row of result.children) expect(row).toMatchObject({ owner: 'root-agent', depth: 1, settlement: 'done' });
    expect(result.checks.find((c) => c.id === 'child')?.verdict).toBe('pass');
    expect(result.accepted).toBe(true);
    // The old single-id join: only the last run is matched, so the first row loses its owner.
    const lastOnly = pipelineAcceptanceOf(input(events, { subagents: [{ ...child([settled('done')]), runIds: ['c1r'] }] }));
    expect(lastOnly.children.find((c) => c.runId === 'c1')?.owner).toBeNull();
    expect(lastOnly.checks.find((c) => c.id === 'child')?.verdict).toBe('unverified');
  });

  it('does not pass a child run with no lineage on its spans and no sub-agent record', () => {
    for (const subagents of [undefined, [{ ...child([settled('done')]), runIds: ['previous'] }]]) {
      const result = pipelineAcceptanceOf(input(trace(), { subagents }));
      const childCheck = result.checks.find((c) => c.id === 'child');
      expect(childCheck?.verdict).toBe('unverified');
      expect(childCheck?.evidence).toContain('no lineage (owner/depth) on: c1');
      expect(result.accepted).toBe(false);
    }
  });

  it('reads owner and depth off the child\'s own spans, so a Cloud or on-prem capture passes with no sub-agent record', () => {
    const lineage = { runId: 'c1', parentRunId: 'root', owner: 'Ada Lovelace', depth: 1 };
    const events = [
      ...trace({ child: false }),
      ...span({ ...lineage, stage: 'route', startedAt: 30 }),
      ...span({ ...lineage, stage: 'finish', startedAt: 40 }),
      ...span({ ...lineage, stage: 'settle', startedAt: 50 }),
    ];
    expect(executionPathOf(events)?.latest.children[0]).toMatchObject({ runId: 'c1', owner: 'Ada Lovelace', depth: 1 });
    const result = pipelineAcceptanceOf(input(events, { surface: 'Cloud' }));
    expect(result.children[0]).toMatchObject({ runId: 'c1', owner: 'Ada Lovelace', depth: 1, settlement: 'done' });
    expect(result.checks.find((c) => c.id === 'child')?.verdict).toBe('pass');
    // An owner that is not a label (a path) is dropped where the span is read, so the run is not attributed.
    const forged = events.map((e) => JSON.parse(JSON.stringify(e).replaceAll('Ada Lovelace', 'a/b')) as BrainTraceEvent);
    expect(pipelineAcceptanceOf(input(forged)).checks.find((c) => c.id === 'child')?.verdict).toBe('unverified');
  });

  it('still fills owner and depth from the sub-agent record for an older capture without lineage spans', () => {
    const result = pipelineAcceptanceOf(input(trace(), { subagents: [child([settled('done')])] }));
    expect(result.children[0]).toMatchObject({ owner: 'root-agent', depth: 1 });
  });

  it.each([{ owner: 'bad\n| row |' }, { owner: '' }, { depth: 0 }, { depth: 1.5 }])('rejects invalid legacy lineage %o', (invalid) => {
    const result = pipelineAcceptanceOf(input(trace(), { subagents: [{ ...child([]), ...invalid }] }));
    expect(result.children[0]).toMatchObject('owner' in invalid ? { owner: null, depth: 1 } : { owner: 'root-agent', depth: null });
    expect(result.checks.find((c) => c.id === 'child')?.verdict).toBe('unverified');
  });

  it('requires both fields and fills only the missing field from a matching record', () => {
    const events = [...trace(), ...span({ runId: 'c1', stage: 'work', startedAt: 35, owner: 'Ada' })];
    expect(verdicts(input(events)).child).toBe('unverified');
    const result = pipelineAcceptanceOf(input(events, { subagents: [child([])] }));
    expect(result.children[0]).toMatchObject({ owner: 'Ada', depth: 1 });
    expect(result.checks.find((c) => c.id === 'child')?.verdict).toBe('pass');
  });

  it('does not copy arbitrary settlement text or serialize circular tool errors', () => {
    const error: Record<string, unknown> = {};
    error.self = error;
    const agent = child([settled('private payload'), { ...refused, result: error }]);
    const result = pipelineAcceptanceOf(input(trace(), { subagents: [agent] }));
    expect(JSON.stringify(result)).not.toContain('private payload');
    expect(result.children[0]?.settlement).toBe('done');
  });

  it('requires the matching parent and primary finish and settle stages', () => {
    const i = input();
    const run = i.executionPath!.latest.children[0]!;
    run.parentRunId = 'previous';
    expect(verdicts(i).child).toBe('unverified');
    expect(pipelineAcceptanceOf(i).accepted).toBe(false);
    run.parentRunId = i.executionPath!.latest.runId;
    run.hops.find((h) => h.stage === 'finish')!.operation = 'close_out';
    run.hops.find((h) => h.stage === 'settle')!.operation = 'store_save';
    expect(pipelineAcceptanceOf(i).children[0]).toMatchObject({ verification: 'not_observed', settlement: null });
  });

  it('reports the child and nested-spawn checks as not observed when the run spawned nothing', () => {
    const result = pipelineAcceptanceOf(input(trace({ child: false })));
    expect(verdicts(input(trace({ child: false })))).toMatchObject({ child: 'not_observed', nestedSpawn: 'not_observed' });
    expect(result.accepted).toBe(false);
  });

  it('fails the nested-spawn check when a child spawned a run of its own', () => {
    expect(verdicts(input(trace({ childSpawns: true }))).nestedSpawn).toBe('fail');
  });

  it('passes the nested-spawn check with the refusal as evidence when a child was refused', () => {
    const events = [...trace(), ...span({ runId: 'c1', parentRunId: 'root', stage: 'spawn', status: 'failed', startedAt: 45 })];
    const check = pipelineAcceptanceOf(input(events, { subagents: [child([refused])] })).checks.find((c) => c.id === 'nestedSpawn');
    expect(check).toMatchObject({ verdict: 'pass', evidence: expect.stringContaining('refusal observed') });
    const encoded = child([{ ...refused, result: JSON.stringify(refused.result) }]);
    expect(pipelineAcceptanceOf(input(trace(), { subagents: [encoded] })).checks).toContainEqual(check);
    const nested = [...events, ...span({ stage: 'route', runId: 'gc', parentRunId: 'c1', startedAt: 45 })];
    expect(verdicts(input(nested, { subagents: [encoded] })).nestedSpawn).toBe('fail');
  });

  it('fails the route check when the route hop failed', () => {
    expect(verdicts(input(trace({ rootFails: true }))).route).toBe('fail');
  });

  it('requires both an executor and a route hop', () => {
    const i = input();
    i.executionPath!.latest.executor = '';
    expect(verdicts(i).route).toBe('unverified');
    expect(verdicts(input(span({ stage: 'surface', startedAt: 0 }))).route).toBe('unverified');
  });

  it('leaves an incomplete stage unverified on a finished run, and never accepts a run still going', () => {
    const open = [...trace(), ...span({ runId: 'root', stage: 'outcome', startedAt: 70, status: 'running' })];
    expect(verdicts(input(open)).stages).toBe('unverified');
    expect(verdicts(input(open, { running: true })).stages).toBe('pass');
    expect(pipelineAcceptanceOf(input(open, { running: true })).accepted).toBe(false);
  });

  it('fails a child whose span depth disagrees with its sub-agent record', () => {
    const lineage = { runId: 'c1', parentRunId: 'root', owner: 'root-agent', depth: 2 };
    const events = [
      ...trace({ child: false }),
      ...span({ ...lineage, stage: 'route', startedAt: 30 }),
      ...span({ ...lineage, stage: 'finish', startedAt: 40 }),
      ...span({ ...lineage, stage: 'settle', startedAt: 50 }),
    ];
    const childCheck = pipelineAcceptanceOf(input(events, { subagents: [child([settled('done')])] })).checks.find((c) => c.id === 'child');
    expect(childCheck?.verdict).toBe('fail');
    expect(childCheck?.evidence).toContain('lineage depth span 2 ≠ record 1');
  });

  it('renders a verdict table and a child table', () => {
    const lines = formatPipelineAcceptance(pipelineAcceptanceOf(input()));
    expect(lines).toContain('### `pipeline.acceptance`');
    expect(lines.some((l) => l.startsWith('| build | pass |'))).toBe(true);
    expect(lines.some((l) => l.startsWith('| c1 | root |'))).toBe(true);
  });
});
