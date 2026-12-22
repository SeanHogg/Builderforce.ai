import { MAX_SUBAGENT_DEPTH } from '@builderforce/agent-loop';
import type { RunAgentInput } from '../runContext.js';

/** Section 5 of the pipeline map. IDs are diagnostic protocol fields, not UI copy. */
export const WORKFLOW_STAGES = ['surface', 'start', 'route', 'work', 'opening', 'compose', 'kernel', 'dispatch', 'spawn', 'ledger', 'finish', 'settle', 'grade', 'outcome'] as const;
export type WorkflowStage = typeof WORKFLOW_STAGES[number];
export type WorkflowStatus = 'running' | 'completed' | 'failed' | 'blocked' | 'cancelled';
export const WORKFLOW_OPERATIONS = {
  model_request: 'kernel', model_synthesis: 'kernel', context_pack: 'opening', governance_check: 'dispatch',
  guard_check: 'dispatch', platform_preflight: 'dispatch', approval_wait: 'dispatch', human_wait: 'dispatch',
  store_save: 'settle', memory_consolidate: 'settle', memory_commit: 'settle', host_settle: 'settle', close_out: 'finish', code_health: 'finish',
  // The host's per-run setup, before the run opens (`brainRunHost.runTurn`): each step is timed so the path shows where a slow start went.
  host_policy_gates: 'surface', host_directives: 'surface', host_grounding: 'surface', host_identity_bind: 'surface',
  host_tool_catalog: 'surface', host_model_setup: 'surface',
  // The gated start's journal + change-set capture (`brainRunHostPorts.gated`).
  host_journal: 'start', host_change_set: 'start',
  // A run answered WITHOUT the kernel says so: the outcome span's operation names who answered.
  answered_prefetch: 'outcome', answered_memory: 'outcome', answered_context_pack: 'outcome',
  // A local ACP agent's turn (`engineRun`/`localAgentWebviewRun`): the same stages, one executor.
  acp_resolve: 'surface', acp_turn: 'work', acp_save_reply: 'settle', acp_outcome: 'outcome',
  // The person's Stop: from the press until the run AND every sub-agent of its tree have settled (`failed` ⇒ something kept going).
  user_stop: 'finish',
} as const satisfies Record<string, WorkflowStage>;
export type WorkflowOperation = keyof typeof WORKFLOW_OPERATIONS;

export interface WorkflowMetric {
  schemaVersion: 1;
  id: string;
  stage: WorkflowStage;
  runId?: string;
  entryPoint: string;
  step: number;
  operation?: WorkflowOperation;
  status: WorkflowStatus;
  startedAt: number;
  endedAt?: number;
  durationMs?: number;
  /** Numeric facts only: never prompts, credentials, paths or tool arguments. */
  counters?: Record<string, number>;
  /** Who executes the run (`kernel`, `local-agent:<id>`): a short identifier, never free text. Absent ⇒ the kernel (the default executor). */
  executor?: string;
  /** The run that spawned this one (a sub-agent's owner), so a report lists the child under its parent. */
  parentRunId?: string;
  /** A sub-agent's depth (1 = child of a top-level run), from the run's own lineage. */
  depth?: number;
  /** The owner's display label (an agent name), from the run's own lineage: a short label, never free text. */
  owner?: string;
}
export interface WorkflowSink { workflow?(metric: WorkflowMetric): Promise<void> | void }
export interface WorkflowScope { runId?: string; entryPoint: string; step: number; operation?: WorkflowOperation; executor?: string; parentRunId?: string; depth?: number; owner?: string }
/**
 * An executor label or a parent run id is an IDENTIFIER (an agent id, a run ref), so it is safe to keep verbatim in a report.
 * Anything else (free text, a path, an over-long value) is dropped where the metric is made AND where an untrusted one is read.
 */
const IDENTIFIER = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,63}$/;
const identifierOf = (value: unknown): string | undefined => typeof value === 'string' && IDENTIFIER.test(value) ? value : undefined;
/** An owner is a short display label (an agent name): letters, digits, space and . _ : ' - only, so it can't carry a path, markup or a pipe. */
const OWNER_LABEL = /^[\p{L}\p{N}][\p{L}\p{N} ._:'-]{0,63}$/u;
export const workflowOwnerOf = (value: unknown): string | undefined => typeof value === 'string' && OWNER_LABEL.test(value) ? value : undefined;
export const workflowDepthOf = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MAX_SUBAGENT_DEPTH ? value : undefined;
/** The identifier and lineage fields of a scope or metric, each kept only when it is valid. */
function identifiersOf(source: { executor?: unknown; parentRunId?: unknown; owner?: unknown; depth?: unknown }): Pick<WorkflowMetric, 'executor' | 'parentRunId' | 'owner' | 'depth'> {
  const executor = identifierOf(source.executor);
  const parentRunId = identifierOf(source.parentRunId);
  const owner = workflowOwnerOf(source.owner);
  const depth = workflowDepthOf(source.depth);
  return { ...(executor ? { executor } : {}), ...(parentRunId ? { parentRunId } : {}), ...(owner ? { owner } : {}), ...(depth !== undefined ? { depth } : {}) };
}
export function workflowScope(input: Pick<RunAgentInput, 'task' | 'policy'>, step = 0): WorkflowScope {
  const { parentRunId, depth, owner } = input.task.dispatch ?? {};
  return { runId: input.task.runId, entryPoint: input.policy?.entryPoint ?? 'unknown', step,
    ...(parentRunId ? { parentRunId } : {}), ...(depth !== undefined ? { depth } : {}), ...(owner ? { owner } : {}) };
}
/** The trace label a span is recorded under on every surface (`workflow.stage.<id>.<status>`): readers key on the prefix. */
export const WORKFLOW_EVENT_PREFIX = 'workflow.stage';
export function workflowEventLabel(metric: Pick<WorkflowMetric, 'id' | 'status'>): string {
  return `${WORKFLOW_EVENT_PREFIX}.${metric.id}.${metric.status}`;
}
/** The audit category a span is written under where a surface keeps spans as audit rows (cloud, on-prem). */
export const WORKFLOW_AUDIT_CATEGORY = 'workflow';
/**
 * The one audit row a CLOSED span becomes on a surface that persists spans (the cloud timeline, the on-prem relay).
 * An opening (`running`) span is not written: its close carries the same fields plus the duration, so one row per span.
 */
export function workflowAuditRow(metric: WorkflowMetric): { toolName: string; category: string; detail: WorkflowMetric; durationMs?: number } | null {
  if (metric.status === 'running') return null;
  return { toolName: workflowEventLabel(metric), category: WORKFLOW_AUDIT_CATEGORY, detail: metric, ...(metric.durationMs !== undefined ? { durationMs: metric.durationMs } : {}) };
}
// A host can load the source package alongside the bundled Brain. Both emit into
// the same trace and must assign same-millisecond spans one order and unique ids.
const sequenceKey = Symbol.for('builderforce.workflow.sequence');
const clock = globalThis as { [sequenceKey]?: number };
function nextSequence(): number {
  return clock[sequenceKey] = (clock[sequenceKey] ?? 0) + 1;
}

/** Telemetry is best effort and never changes execution, including a rejecting async sink. */
function report(sink: WorkflowSink | undefined, metric: WorkflowMetric): void {
  try { void Promise.resolve(sink?.workflow?.(metric)).catch(() => {}); } catch { /* sink unavailable */ }
}

export function beginWorkflowStage(sink: WorkflowSink | undefined, scope: WorkflowScope, stage: WorkflowStage, now = Date.now) {
  if (!sink?.workflow) return (_status?: Exclude<WorkflowStatus, 'running'>, _counters?: Record<string, number>): void => {};
  const startedAt = now();
  const { executor: _executor, parentRunId: _parent, owner: _owner, depth: _depth, ...rest } = scope;
  const metric: WorkflowMetric = { schemaVersion: 1, id: `${startedAt}:${nextSequence()}`, ...rest, ...identifiersOf(scope), stage, status: 'running', startedAt };
  report(sink, metric);
  let ended = false;
  return (status: Exclude<WorkflowStatus, 'running'> = 'completed', counters?: Record<string, number>): void => {
    if (ended) return;
    ended = true;
    const endedAt = now();
    report(sink, { ...metric, status, endedAt, durationMs: Math.max(0, endedAt - startedAt), ...(counters ? { counters } : {}) });
  };
}

/**
 * Record a span that already ran, from `startedAt` until now — a step known only once it is over (an answer found
 * inside a wait shared with other work). The same metric pair a live measurement reports, so readers cannot tell them apart.
 */
export function recordWorkflowSpan(sink: WorkflowSink | undefined, scope: WorkflowScope, stage: WorkflowStage, startedAt: number, status: Exclude<WorkflowStatus, 'running'> = 'completed', now = Date.now): void {
  let opened = false;
  beginWorkflowStage(sink, scope, stage, () => {
    if (opened) return now();
    opened = true;
    return startedAt;
  })(status);
}

function finishMeasurement<T>(done: ReturnType<typeof beginWorkflowStage>, value: T, verdict?: (value: T) => Exclude<WorkflowStatus, 'running'>, counters?: (value: T) => Record<string, number>): void {
  try { done(verdict?.(value) ?? 'completed', counters?.(value)); }
  catch { done('completed'); } // A derived diagnostic fact must not replace a successful operation with an exception.
}

export async function measureWorkflow<T>(sink: WorkflowSink | undefined, scope: WorkflowScope, stage: WorkflowStage, action: () => Promise<T> | T, verdict?: (value: T) => Exclude<WorkflowStatus, 'running'>, signal?: AbortSignal, counters?: (value: T) => Record<string, number>): Promise<T> {
  if (!sink?.workflow) return action();
  const done = beginWorkflowStage(sink, scope, stage);
  try {
    const value = await action();
    finishMeasurement(done, value, signal?.aborted ? () => 'cancelled' : verdict, counters);
    return value;
  } catch (error) { done(signal?.aborted ? 'cancelled' : 'failed'); throw error; }
}

export function measureWorkflowSync<T>(sink: WorkflowSink | undefined, scope: WorkflowScope, stage: WorkflowStage, action: () => T, counters?: (value: T) => Record<string, number>, verdict?: (value: T) => Exclude<WorkflowStatus, 'running'>): T {
  if (!sink?.workflow) return action();
  const done = beginWorkflowStage(sink, scope, stage);
  try {
    const value = action();
    finishMeasurement(done, value, verdict, counters);
    return value;
  } catch (error) { done('failed'); throw error; }
}

export interface WorkflowStageSummary {
  stage: WorkflowStage;
  status: 'not_observed' | 'incomplete' | 'partial' | WorkflowStatus;
  attempts: number;
  completed: number;
  failed: number;
  blocked: number;
  cancelled: number;
  running: number;
  /** Null means unmeasured. Sum/max cover observed finished attempts, excluding gaps. */
  totalMs: number | null;
  maxMs: number | null;
  timedAttempts?: number;
  p50Ms?: number;
  p95Ms?: number;
  latestCounters?: Record<string, number>;
  operations?: (Omit<WorkflowStageSummary, 'stage' | 'operations'> & { operation: WorkflowOperation })[];
}
export interface WorkflowSummary {
  schemaVersion: 1;
  observedStages: number;
  totalStages: number;
  runIds: string[];
  stages: WorkflowStageSummary[];
}

/** Validate untrusted/persisted traces before deriving measurements. Old captures stay unmeasured. */
export function workflowMetricOf(value: unknown): WorkflowMetric | null {
  if (!value || typeof value !== 'object') return null;
  const m = value as WorkflowMetric;
  if (m.schemaVersion !== 1 || typeof m.id !== 'string' || !m.id || m.id.length > 200 || !WORKFLOW_STAGES.includes(m.stage)
    || !['running', 'completed', 'failed', 'blocked', 'cancelled'].includes(m.status)
    || typeof m.entryPoint !== 'string' || !Number.isInteger(m.step) || m.step < 0 || !Number.isFinite(m.startedAt)
    || (m.runId !== undefined && typeof m.runId !== 'string')) return null;
  if (m.operation !== undefined && (!Object.hasOwn(WORKFLOW_OPERATIONS, m.operation) || WORKFLOW_OPERATIONS[m.operation] !== m.stage)) return null;
  if (m.status !== 'running' && (!Number.isFinite(m.endedAt) || !Number.isFinite(m.durationMs) || m.durationMs! < 0)) return null;
  const counters = m.counters && typeof m.counters === 'object'
    ? Object.fromEntries(Object.entries(m.counters).filter(([key, value]) => /^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(key) && typeof value === 'number' && Number.isFinite(value)).slice(0, 32)) : undefined;
  return { schemaVersion: 1, id: m.id, stage: m.stage, status: m.status, step: m.step, entryPoint: m.entryPoint, startedAt: m.startedAt,
    ...(m.runId !== undefined ? { runId: m.runId } : {}),
    ...(m.operation !== undefined ? { operation: m.operation } : {}),
    ...identifiersOf(m),
    ...(m.status !== 'running' ? { endedAt: m.endedAt, durationMs: m.durationMs } : {}), ...(counters ? { counters } : {}) };
}

/** The `p`-th percentile (0..100) of `values` by nearest rank; 0 for no samples. Non-finite samples are ignored. */
export function percentile(values: readonly number[], p: number): number {
  return nearestRank(values.filter(Number.isFinite).sort((a, b) => a - b), p);
}

function nearestRank(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const clamped = Math.min(100, Math.max(0, p));
  return sorted[Math.max(0, Math.ceil((clamped / 100) * sorted.length) - 1)]!;
}

export function summarizeWorkflow(metrics: readonly WorkflowMetric[]): WorkflowSummary {
  return summarizeAttempts(workflowAttempts(metrics));
}

/** Deduplicate live + durable copies and count each start/finish pair once, even when delivered out of order. */
export function workflowAttempts(metrics: readonly WorkflowMetric[]): WorkflowMetric[] {
  const attempts = new Map<string, WorkflowMetric>();
  for (const metric of metrics) {
    const key = `${metric.runId ?? ''}:${metric.entryPoint}:${metric.id}`;
    const prior = attempts.get(key);
    if (!prior || prior.status === 'running') attempts.set(key, metric);
  }
  return [...attempts.values()];
}

/** The execution path and timing summary consume the same validated, deduplicated attempts. */
export function summarizeAttempts(metrics: readonly WorkflowMetric[]): WorkflowSummary {
  const summarize = (observed: WorkflowMetric[]): Omit<WorkflowStageSummary, 'stage' | 'operations'> => {
    const durations = observed.flatMap((m) => m.durationMs === undefined ? [] : [m.durationMs]).sort((a, b) => a - b);
    const count = (status: WorkflowStatus) => observed.filter((m) => m.status === status).length;
    const latest = observed.reduce<WorkflowMetric | undefined>((a, b) => !a || b.startedAt >= a.startedAt ? b : a, undefined);
    return {
      status: !observed.length ? 'not_observed' : count('running') ? 'incomplete' : latest!.status,
      attempts: observed.length, completed: count('completed'), failed: count('failed'), blocked: count('blocked'), cancelled: count('cancelled'), running: count('running'),
      totalMs: durations.length ? durations.reduce((sum, ms) => sum + ms, 0) : null,
      maxMs: durations.at(-1) ?? null,
      ...(durations.length ? { timedAttempts: durations.length, p50Ms: nearestRank(durations, 50), p95Ms: nearestRank(durations, 95) } : {}),
      ...(latest?.counters ? { latestCounters: latest.counters } : {}),
    };
  };
  const stages = WORKFLOW_STAGES.map((stage): WorkflowStageSummary => {
    const observed = metrics.filter((m) => m.stage === stage);
    const primary = summarize(observed.filter((m) => !m.operation));
    const operations = [...new Set(observed.flatMap((m) => m.operation ? [m.operation] : []))]
      .map((operation) => ({ operation, ...summarize(observed.filter((m) => m.operation === operation)) }));
    return { stage, ...primary, ...(!primary.attempts && operations.length ? { status: 'partial' as const } : {}), ...(operations.length ? { operations } : {}) };
  });
  return { schemaVersion: 1, observedStages: stages.filter((s) => s.attempts > 0 || s.operations?.length).length, totalStages: stages.length, runIds: [...new Set(metrics.flatMap((m) => m.runId ? [m.runId] : []))], stages };
}
