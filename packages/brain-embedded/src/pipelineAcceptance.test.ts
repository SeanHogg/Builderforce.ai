import { describe, expect, it } from 'vitest';
import { CHILD_SPAWN_REFUSAL, type WorkflowMetric } from '@builderforce/agent-run';
import { executionPathOf } from './executionPath';
import { workflowDiagnostics } from './workflowDiagnostics';
import { workflowSpanEvent } from './runStore/runWorkflow';
import { formatPipelineAcceptance, pipelineAcceptanceOf, type PipelineAcceptanceInput } from './pipelineAcceptance';
import type { BrainTraceEvent } from './brainTraceEvent';
import type { SubagentDiagnosticsInput } from './subagentDiagnostics';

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
function trace(opts: { child?: boolean; childSpawns?: boolean; rootFails?: boolean } = {}) {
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
  ({ handle: 'a1', runId: 'c1', name: 'Ada', label: 'scan', owner: 'root-agent', depth: 1, running: false, events });

describe('pipelineAcceptanceOf', () => {
  it('accepts a finished run on a packaged build whose child is routed, verified and settled', () => {
    const settled: BrainTraceEvent = { ts: new Date(60).toISOString(), category: 'message', label: 'run.child_settled', result: 'done' };
    const result = pipelineAcceptanceOf(input(trace(), { subagents: [child([settled])] }));
    expect(result.checks.map((c) => c.verdict)).toEqual(['pass', 'pass', 'pass', 'pass', 'pass']);
    expect(result.accepted).toBe(true);
    expect(result.children).toEqual([expect.objectContaining({ runId: 'c1', parentRunId: 'root', owner: 'root-agent', depth: 1, verification: 'pass', settlement: 'done', spawned: false })]);
    expect(result.checks.find((c) => c.id === 'nestedSpawn')?.evidence).toMatch(/^structural: 1 child run/);
  });

  it('is accepted only when every check passes', () => {
    const result = pipelineAcceptanceOf(input());
    expect(result.accepted).toBe(result.checks.every((c) => c.verdict === 'pass'));
  });

  it('fails the build check on a dev build or a host/webview mismatch, and leaves it unverified without an id', () => {
    expect(verdicts(input(trace(), { versions: { ...VERSIONS, uiBuildId: 'dev', webviewBuildId: undefined } })).build).toBe('fail');
    expect(verdicts(input(trace(), { versions: { ...VERSIONS, webviewBuildId: 'other' } })).build).toBe('fail');
    expect(verdicts(input(trace(), { versions: { ui: '1', api: '1' } })).build).toBe('unverified');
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
    const refused: BrainTraceEvent = { ts: new Date(60).toISOString(), category: 'tool', label: 'spawn_agent', isError: true, result: { ok: false, error: CHILD_SPAWN_REFUSAL } };
    const check = pipelineAcceptanceOf(input(trace(), { subagents: [child([refused])] })).checks.find((c) => c.id === 'nestedSpawn');
    expect(check).toMatchObject({ verdict: 'pass', evidence: expect.stringContaining('refusal observed') });
  });

  it('fails the route check when the route hop failed', () => {
    expect(verdicts(input(trace({ rootFails: true }))).route).toBe('fail');
  });

  it('leaves an incomplete stage unverified on a finished run, and never accepts a run still going', () => {
    const open = [...trace(), ...span({ runId: 'root', stage: 'outcome', startedAt: 70, status: 'running' })];
    expect(verdicts(input(open)).stages).toBe('unverified');
    expect(verdicts(input(open, { running: true })).stages).toBe('pass');
    expect(pipelineAcceptanceOf(input(open, { running: true })).accepted).toBe(false);
  });

  it('renders a verdict table and a child table', () => {
    const lines = formatPipelineAcceptance(pipelineAcceptanceOf(input()));
    expect(lines).toContain('### `pipeline.acceptance`');
    expect(lines.some((l) => l.startsWith('| build | pass |'))).toBe(true);
    expect(lines.some((l) => l.startsWith('| c1 | root |'))).toBe(true);
  });
});
