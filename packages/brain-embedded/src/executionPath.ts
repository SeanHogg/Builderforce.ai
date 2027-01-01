/**
 * The EXECUTION PATH of a chat's runs, read off their workflow stage spans (`runWorkflow.ts`): which executor
 * ran each run (the kernel, a local agent, or an answer that needed neither) and every operation it went
 * through, in order, with its duration — so two captures of the same request (before / after a change)
 * can be compared hop by hop. Repeated hops (a 100-turn run's model requests and tool dispatches) collapse
 * into one hop with a count and the summed time, so the line stays readable at any run length.
 *
 * Pure: no clock, no I/O. The web report and the VS Code copy compute and render the identical block.
 * Technical protocol ids (stages, operations, executors) stay verbatim, like `workflow.metrics`.
 */

import { nearestRank } from '@builderforce/code/measure';
import { workflowAttempts, type WorkflowMetric, type WorkflowOperation, type WorkflowStage, type WorkflowStatus } from '@builderforce/agent-run';
import type { BrainTraceEvent } from './brainTraceEvent';
import { workflowMetricsIn } from './workflowDiagnostics';

/** The executor a run without an explicit one ran on. */
export const DEFAULT_EXECUTOR = 'kernel';
/** How many earlier top-level runs the report lists (newest first kept). */
const MAX_EARLIER_RUNS = 10;
/** How many sub-agents one run lists. */
const MAX_CHILDREN = 20;

/** One hop of a run's path: every span of one `stage[.operation]`, ordered by the first. */
export interface ExecutionPathHop {
  stage: WorkflowStage;
  operation?: WorkflowOperation;
  /** How many spans the hop collapses. */
  count: number;
  /** Summed duration of the finished spans; null when none finished. */
  totalMs: number | null;
  /** The worst non-completed status among them (`failed` > `cancelled` > `blocked` > `running`), when any. */
  status?: Exclude<WorkflowStatus, 'completed'>;
}

export interface ExecutionPathRun {
  runId: string;
  parentRunId?: string;
  /** A sub-agent's owner label and depth, from the run's own lineage spans (the same on every surface). */
  owner?: string;
  depth?: number;
  /** `kernel` | `local-agent:<id>` | `answered:<prefetch|memory|context_pack>`. */
  executor: string;
  entryPoint: string;
  startedAt: number;
  /** Wall time from the first span's start to the last span's end; null when nothing finished. */
  totalMs: number | null;
  hops: ExecutionPathHop[];
  /** Its sub-agents, each with its own path. */
  children: ExecutionPathRun[];
}

export interface ExecutionPathReport {
  /** The newest top-level run. */
  latest: ExecutionPathRun;
  /** Earlier top-level runs, oldest first (the newest {@link MAX_EARLIER_RUNS}). */
  earlier: ExecutionPathRun[];
  /** Earlier runs not listed. */
  omittedRuns: number;
  timing?: TimingRow[];
}

const STATUS_RANK: Record<Exclude<WorkflowStatus, 'completed'>, number> = { failed: 4, cancelled: 3, blocked: 2, running: 1 };

function hopsOf(spans: readonly WorkflowMetric[]): ExecutionPathHop[] {
  const hops = new Map<string, ExecutionPathHop>();
  for (const span of spans) {
    const key = span.operation ? `${span.stage}.${span.operation}` : span.stage;
    const hop = hops.get(key) ?? { stage: span.stage, ...(span.operation ? { operation: span.operation } : {}), count: 0, totalMs: null };
    hop.count += 1;
    if (span.durationMs !== undefined) hop.totalMs = (hop.totalMs ?? 0) + span.durationMs;
    if (span.status !== 'completed' && (!hop.status || STATUS_RANK[span.status] > STATUS_RANK[hop.status])) hop.status = span.status;
    hops.set(key, hop);
  }
  return [...hops.values()];
}

function runOf(runId: string, spans: WorkflowMetric[]): ExecutionPathRun {
  const ordered = [...spans].sort((a, b) => a.startedAt - b.startedAt);
  const first = ordered[0]!;
  const ends = ordered.flatMap((s) => (s.endedAt !== undefined ? [s.endedAt] : []));
  const executor = ordered.find((s) => s.executor?.startsWith('answered:'))?.executor
    ?? ordered.find((s) => s.executor)?.executor
    ?? DEFAULT_EXECUTOR;
  const parentRunId = ordered.find((s) => s.parentRunId)?.parentRunId;
  const owner = ordered.find((s) => s.owner)?.owner;
  const depth = ordered.find((s) => s.depth !== undefined)?.depth;
  return {
    runId,
    ...(parentRunId ? { parentRunId } : {}),
    ...(owner ? { owner } : {}),
    ...(depth !== undefined ? { depth } : {}),
    executor,
    entryPoint: first.entryPoint,
    startedAt: first.startedAt,
    totalMs: ends.length ? Math.max(0, Math.max(...ends) - first.startedAt) : null,
    hops: hopsOf(ordered),
    children: [],
  };
}

/** The execution path of every run the events measured, or null when they hold no span. */
export function executionPathOf(events: readonly BrainTraceEvent[]): ExecutionPathReport | null {
  return executionPathFromAttempts(workflowAttempts(workflowMetricsIn(events)));
}

interface TimingRow {
  name: string;
  n: number;
  total: number;
  p50: number;
  p95: number;
  failed: number;
}

/** Compare the latest parent with a bench trace without adding child work to its waits.
 * Each distribution samples spans within this run, not repeated benchmark runs. */
function timingRows(spans: readonly WorkflowMetric[]): TimingRow[] {
  const groups = new Map<string, number[]>();
  const failed = new Map<string, number>();
  for (const { stage, operation, tool, status, durationMs } of spans) {
    if (durationMs === undefined) continue;
    const name = operation ? stage + '.' + operation : stage;
    const names = [name];
    if (stage === 'dispatch' && !operation && tool) names.push('tool.' + tool);
    for (const key of names) {
      const values = groups.get(key) ?? [];
      values.push(durationMs);
      groups.set(key, values);
      if (status === 'failed') failed.set(key, (failed.get(key) ?? 0) + 1);
    }
  }
  const rows = Array.from(groups, ([name, values]) => {
    values.sort((a, b) => a - b);
    return {
      name, n: values.length, total: values.reduce((sum, ms) => sum + ms, 0),
      p50: nearestRank(values, 50), p95: nearestRank(values, 95), failed: failed.get(name) ?? 0,
    };
  });
  const top = rows.filter(r => r.name.startsWith('tool.')).sort((a, b) => b.total - a.total).slice(0, 5);
  return [...rows.filter(r => !r.name.startsWith('tool.')), ...top];
}

export function executionPathFromAttempts(attempts: readonly WorkflowMetric[]): ExecutionPathReport | null {
  const byRun = new Map<string, WorkflowMetric[]>();
  for (const span of attempts) {
    const runId = span.runId ?? '';
    const spans = byRun.get(runId);
    if (spans) spans.push(span);
    else byRun.set(runId, [span]);
  }
  const runs = [...byRun].map(([runId, spans]) => runOf(runId, spans)).sort((a, b) => a.startedAt - b.startedAt);
  const byId = new Map(runs.map((run) => [run.runId, run]));
  const top: ExecutionPathRun[] = [];
  for (const run of runs) {
    const parent = run.parentRunId && run.parentRunId !== run.runId ? byId.get(run.parentRunId) : undefined;
    if (parent) parent.children.push(run);
    else top.push(run);
  }
  for (const run of runs) if (run.children.length > MAX_CHILDREN) run.children = run.children.slice(-MAX_CHILDREN);
  const latest = top.at(-1);
  if (!latest) return null;
  const earlierAll = top.slice(0, -1);
  return { latest, timing: timingRows(byRun.get(latest.runId)!), earlier: earlierAll.slice(-MAX_EARLIER_RUNS), omittedRuns: Math.max(0, earlierAll.length - MAX_EARLIER_RUNS) };
}

const grouped = (n: number): string => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

/** A hop's time: milliseconds up to a minute (`8,210ms`), whole seconds past it (`412s`). */
export function formatHopMs(ms: number | null): string {
  if (ms === null) return '?ms';
  return ms < 60_000 ? `${grouped(ms)}ms` : `${grouped(ms / 1000)}s`;
}

/** A run's total: milliseconds under a second, else seconds with one decimal (`9.1s`). */
export function formatTotalMs(ms: number | null): string {
  if (ms === null) return '?';
  return ms < 1000 ? `${grouped(ms)}ms` : `${(ms / 1000).toFixed(1)}s`;
}

function hopText(hop: ExecutionPathHop): string {
  const name = hop.operation ? `${hop.stage}.${hop.operation}` : hop.stage;
  const count = hop.count > 1 ? ` ×${hop.count}` : '';
  const status = hop.status ? ` [${hop.status}]` : '';
  return `${name}${count} ${formatHopMs(hop.totalMs)}${status}`;
}

/** One run's path as one line: `executor · hop → hop → … · total 9.1s`. */
export function formatExecutionPathLine(run: ExecutionPathRun): string {
  return `${run.executor} · ${run.hops.map(hopText).join(' → ')} · total ${formatTotalMs(run.totalMs)}`;
}

function runLines(run: ExecutionPathRun, indent: string): string[] {
  return run.children.flatMap((child) => [
    `${indent}- sub-agent \`${child.runId || '?'}\` · ${formatExecutionPathLine(child)}`,
    ...runLines(child, `${indent}  `),
  ]);
}

/** The "Execution path" report section: the latest run in full, then a line per earlier run; sub-agents under their parent. */
export function formatExecutionPath(report: ExecutionPathReport): string[] {
  const { latest } = report;
  return [
    '', '### Execution path', '',
    `Latest run \`${latest.runId || '?'}\` (entry \`${latest.entryPoint}\`):`,
    formatExecutionPathLine(latest),
    ...runLines(latest, ''),
    ...(report.timing?.length ? [
      '', '### Latest parent timings', '',
      'Percentiles cover timed calls within this run. The five longest tool totals are included in dispatch. Nested stages and child work overlap.',
      '', '| stage or tool | n | total ms | p50 ms | p95 ms | failed |',
      '| --- | ---: | ---: | ---: | ---: | ---: |',
      ...report.timing.map(r => `| ${r.name} | ${r.n} | ${r.total} | ${r.p50} | ${r.p95} | ${r.failed} |`),
    ] : []),
    ...(report.earlier.length
      ? ['', `Earlier runs (${report.earlier.length + report.omittedRuns}${report.omittedRuns ? `, oldest ${report.omittedRuns} not listed` : ''}):`,
        ...report.earlier.flatMap((run) => [`- \`${run.runId || '?'}\` · ${formatExecutionPathLine(run)}`, ...runLines(run, '  ')])]
      : []),
  ];
}
