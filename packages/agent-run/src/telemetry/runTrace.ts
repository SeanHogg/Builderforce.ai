/**
 * telemetry/runTrace — the run's trace as it is delivered (its collected spans plus the counts the efficiency rules hold them to)
 * and the ONE call into run-delta's efficiency rules (`analyzeRunEfficiency`) with the registry's derived scopes. Settle runs it
 * on the terminal outcome; the `analyze_run_efficiency` tool and the bench run the same function over a delivered trace.
 *
 * Every count comes from a counter the run already keeps: steps from `state.step` (the run's real step count), the step attempts
 * the `step` scope is held to beside it (at least one per invocation: `stepScopeCount`, `stepAttempts`), turns from the tally's `turns`, calls from the tally's `callsDispatched` (counted when a call's dispatch
 * starts, so a held call, a covered-read stub and the in-flight call are each counted once), invocations from the collector. A count the run cannot vouch for (a partial tally,
 * an older checkpoint) is ABSENT, and the rule that needs it reports `unmeasured`, never a pass. PURE.
 *
 * A {@link CompactSpan} carries run-delta's span field names, so a trace is handed to the analyzer as it is.
 */
import type { CompactSpan, RunOutcomeTrace } from '@builderforce/learned-routing';
import { analyzeRunEfficiency, type EfficiencyBudgets, type EfficiencyReport } from '@builderforce/run-delta';
import type { RunState } from '../contract.js';
import { appendSpan, compactSpanFrom } from './spanCollector.js';
import { turnScopeCount } from './runTally.js';
import { operationScopeOf, workflowOperationScopes } from './workflowRegistry.js';
import { inOpenOrder, type WorkflowMetric } from './workflowMetrics.js';

/** Whether a span is turn-scoped (a model request): the span that proves its step was entered. */
const isTurnScoped = (span: CompactSpan): boolean => operationScopeOf(span.stage, span.op) === 'turn';

/**
 * The steps the run ENTERED: the settled step count, or one past the last step a turn-scoped span (a model request) was made in,
 * whichever is larger. A run that threw inside its first request settles at step 0 but took that step.
 */
export function stepsEntered(spans: readonly CompactSpan[], settled = 0): number {
  let entered = settled;
  for (const span of spans) if (isTurnScoped(span)) entered = Math.max(entered, span.step + 1);
  return entered;
}

/**
 * The trace a run carries, from its state; undefined when the host measured no spans. A run that recorded ANY span took at least
 * one step (its opening and its settle are that step's), even one answered before any model turn or stopped before turn 1.
 */
export function runTraceOf(state: RunState): RunOutcomeTrace | undefined {
  if (!state.spans) return undefined;
  const tally = state.telemetry;
  const whole = tally !== undefined && tally.partial !== true;
  const entered = stepsEntered(state.spans, state.step);
  const steps = state.spans.length > 0 ? Math.max(entered, 1) : entered;
  // `steps` stays the run's REAL step count; the step scope's allowance (the attempts) rides beside it, for the rule alone.
  const trace: RunOutcomeTrace = { spans: state.spans.slice(), steps, stepAttempts: stepScopeCount(steps, state.invocations) };
  if (state.spansDropped) trace.spansDropped = state.spansDropped;
  // The trace's `turns` is the turn-scope count (`turnScopeCount`): a retried request is counted, one nothing counted is still an error.
  const turns = whole ? turnScopeCount(tally) : undefined;
  if (turns !== undefined) trace.turns = turns;
  // Every call whose dispatch STARTED (held, stubbed, refused or run, and the in-flight call itself), each counted once at the door.
  if (whole && tally.callsDispatched !== undefined) trace.calls = tally.callsDispatched;
  if (state.invocations !== undefined) trace.invocations = state.invocations;
  return trace;
}

/**
 * The count the `step` scope is held to: the step ATTEMPTS, `max(steps, invocations)`. A tick retried at the same step (a
 * resumable error, an approval resumed in place) re-runs every step-scoped stage of that step, an ordinary retry and not a
 * duplicate; a stage doubled inside ONE tick of one step still exceeds it. Absent when the steps are unmeasured. Carried as the
 * trace's `stepAttempts`, never folded into `steps` (a one-step run reports `steps: 1` however many ticks it took).
 */
export function stepScopeCount(steps: number, invocations: number | undefined): number;
export function stepScopeCount(steps: number | undefined, invocations: number | undefined): number | undefined;
export function stepScopeCount(steps: number | undefined, invocations: number | undefined): number | undefined {
  if (steps === undefined) return undefined;
  return invocations === undefined ? steps : Math.max(steps, invocations);
}

/** What a host knows about a run it read back as metrics (the cloud's timeline rows): every count optional. */
export type TraceCounts = Omit<RunOutcomeTrace, 'spans' | 'spansDropped'>;

/**
 * A trace from a run's persisted workflow metrics (a host that reads spans back instead of receiving the run's own list): the closed
 * spans in the order they opened (`inOpenOrder`, the bench fallback's order too), timed from the first, capped like the collector (`appendSpan`). `steps` defaults to the steps the
 * spans entered, and is ABSENT when no model span proves a step was entered (unmeasured, never 0); `stepAttempts` defaults to
 * {@link stepScopeCount} over it.
 */
export function runTraceOfMetrics(metrics: readonly WorkflowMetric[], counts: TraceCounts = {}): RunOutcomeTrace {
  const closed = inOpenOrder(metrics.filter((m) => m.status !== 'running'));
  const origin = closed[0]?.startedAt ?? 0;
  const trace: RunOutcomeTrace = { ...counts, spans: [] };
  for (const metric of closed) {
    const span = compactSpanFrom(metric, origin);
    if (span) appendSpan(trace, span);
  }
  if (trace.steps === undefined && trace.spans.some(isTurnScoped)) trace.steps = stepsEntered(trace.spans);
  // The same step-attempt count the delivered trace carries (`stepScopeCount`), so both traces of one run hold `step` alike;
  // `steps` itself stays the real count. A host that counted the attempts itself keeps its own count.
  if (trace.stepAttempts === undefined) {
    const attempts = stepScopeCount(trace.steps, trace.invocations);
    if (attempts !== undefined) trace.stepAttempts = attempts;
  }
  return trace;
}

/** Run the efficiency rules over a trace, with the registry's scopes. No budgets ⇒ the budgeted rules report unmeasured. */
export function analyzeRunTrace(trace: RunOutcomeTrace, budgets?: EfficiencyBudgets): EfficiencyReport {
  return analyzeRunEfficiency({ trace, scopes: workflowOperationScopes(), ...(budgets ? { budgets } : {}) });
}

/** What the terminal settle attaches to the outcome: the trace and run-delta's report over it. */
export interface RunTraceEvidence {
  trace: RunOutcomeTrace;
  efficiency: EfficiencyReport;
}

/** The trace and its report; undefined when the run carried no spans. */
export function runEvidenceOf(state: RunState): RunTraceEvidence | undefined {
  const trace = runTraceOf(state);
  return trace ? { trace, efficiency: analyzeRunTrace(trace) } : undefined;
}

/** The error-severity findings of a report, as the run event names them (rule and location only). */
export function failedEfficiencyRules(report: EfficiencyReport): { ruleId: string; location: string }[] {
  return report.findings.filter((f) => f.severity === 'error').map((f) => ({ ruleId: f.ruleId, location: f.location }));
}
