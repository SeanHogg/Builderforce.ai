/**
 * efficiency/contract.ts — the run-efficiency tier's input and output shapes: the pipeline analyzing its OWN execution
 * (one run's spans, counters and CPU profile) for wasted work, by registry rows (`registry.ts`). Pure types.
 *
 * The inputs are STRUCTURAL on purpose: agent-run (which depends on this package) supplies them from its workflow spans
 * (`WORKFLOW_STAGES` / `WORKFLOW_OPERATIONS`); this package never imports agent-run. Every count is optional, and an
 * absent count means NOT MEASURED — never 0. A rule that needs an absent input reports `unmeasured`, never a pass.
 */

import type { FindingIdentity } from '@seanhogg/builderforce-memory/knowledge';
import type { RuleFinding, Severity } from '../contract.js';

/**
 * How often an operation may run within one run: exactly once per whole run (work planning, opening, settle, grade, outcome),
 * once per HOST INVOCATION (a durable host re-enters the run: start/compose run once per `prepareAgent`, the cloud resumes
 * once per DO alarm), once per step, per model turn, per tool call, or `unbounded` (no limit; e.g. an operation that
 * legitimately repeats with input size).
 */
export type OperationScope = 'run' | 'invocation' | 'step' | 'turn' | 'call' | 'unbounded';

/** One closed span of the run. */
export interface TraceSpan {
    /** The pipeline stage (`start`, `compose`, `kernel`, …). */
    stage: string;
    /** The operation within the stage (`model_request`, `store_save`, …). Absent ⇒ the stage's own (top-level) span. */
    op?: string;
    ms: number;
    startedAt?: number;
    turn?: number;
    step?: number;
    /** True when the span is model-request time (not orchestration). */
    model?: boolean;
}

export interface RunTrace {
    spans: readonly TraceSpan[];
    /** Closed spans the host counted but could not keep. Above 0, a sum over `spans` is a partial one. Absent ⇒ none. */
    spansDropped?: number;
    /** Steps (checkpoint ticks) the run took. Absent ⇒ not measured. */
    steps?: number;
    /**
     * Step ATTEMPTS: how many times the host entered a step, counting a step re-entered after a tick ended before the step
     * advanced (a resumable-error retry). Never fewer than `steps`. A `step`-scoped operation is allowed this many runs; `steps`
     * stays the run's real step count. Absent ⇒ the step scope falls back to `steps`.
     */
    stepAttempts?: number;
    /** Model turns. Absent ⇒ not measured. */
    turns?: number;
    /** Tool calls. Absent ⇒ not measured. */
    calls?: number;
    /**
     * Telemetry sink writes (DB rows / requests) the host made to persist this run's telemetry: its spans and its outcome.
     * Only telemetry/span persistence counts. A checkpoint save (`settle.store_save`, the run's state) is NEVER a
     * telemetry write, however many ticks the run took. Absent ⇒ not measured.
     */
    telemetryWrites?: number;
    /** Host invocations the run spanned (1 for a run that never re-entered its host). Absent ⇒ not measured. */
    invocations?: number;
}

/**
 * The declared scope of each operation, supplied by the host. KEY FORM: a top-level span (no `op`) is keyed by its
 * `stage` (`compose`); an operation span by `stage.op` (`settle.store_save`). See {@link operationKey}.
 */
export type OperationScopes = Readonly<Record<string, OperationScope>>;

/** The span's key in {@link OperationScopes}: `stage`, or `stage.op` for an operation span. */
export const operationKey = (span: Pick<TraceSpan, 'stage' | 'op'>): string => span.op ? `${span.stage}.${span.op}` : span.stage;

export interface EfficiencyBudgets {
    /** Orchestration (non-model) ms a run may spend at p50. Absent ⇒ `efficiency.orchestration-share` is not measured. */
    orchestrationP50Ms?: number;
    /** Telemetry writes a run may make. Default {@link DEFAULT_TELEMETRY_WRITES_PER_RUN} (one per RUN; see that constant). */
    telemetryWritesPerRun?: number;
    /**
     * Module path prefix (`packages/agent-run/`) → the largest TOTAL CPU self-time share (0..1) the modules assigned to it
     * (by longest matching prefix) may hold together.
     */
    hotspotSelfShare?: Readonly<Record<string, number>>;
}

/**
 * ONE telemetry write per RUN, by design: the run's spans are carried with the run (across every checkpoint tick) and
 * delivered once, in the final outcome payload. Checkpoint saves are state persistence, not telemetry writes, so a
 * many-tick run still has a budget of 1.
 */
export const DEFAULT_TELEMETRY_WRITES_PER_RUN = 1;

/** One module's (normalized source path's) CPU self time. */
export interface ModuleSelfTime {
    module: string;
    /** Weight attributed to the module (samples, or µs when weighted by time). */
    samples: number;
    /** `samples` over the profile's total, 0..1. */
    share: number;
}

/** One function's CPU self time (`function` is `(anon)` for an anonymous function). */
export interface FunctionSelfTime extends ModuleSelfTime {
    function: string;
    /** 1-based source line of the function. */
    line: number;
}

export interface CpuProfileSummary {
    totalSamples: number;
    /** Sorted by `samples` descending, then `module`. */
    selfByModule: readonly ModuleSelfTime[];
    /** Sorted by `samples` descending, then `module`, `function`, `line`. */
    selfByFunction: readonly FunctionSelfTime[];
}

/** Everything the efficiency rules read; each rule names the fields it needs. */
export interface EfficiencyInput {
    trace?: RunTrace;
    scopes?: OperationScopes;
    budgets?: EfficiencyBudgets;
    profile?: CpuProfileSummary;
}

/**
 * One finding. A NARROW EXTENSION of {@link RuleFinding}, not RuleFinding itself: RuleFinding is one SIDE of a code change
 * (its evidence is `side: before|after` + a file path, and lineage is computed across the two sides), while an efficiency
 * finding is a fact about ONE run's execution with no side and no file. It keeps RuleFinding's `identity` (composed the
 * same way, `rules/support/identity.ts`), `severity`, `confidence` and `params`, and adds:
 *  - `ruleId`: the rule, which is also the message code the UI localizes (params are its arguments, as for delta rules);
 *  - `location`: the operation key ({@link operationKey}), module path, or `run` for a run-level finding.
 */
export interface EfficiencyFinding extends Pick<RuleFinding, 'severity' | 'confidence' | 'params'> {
    ruleId: string;
    identity: FindingIdentity;
    location: string;
}

/** Why a rule (or one location of it) was not measured: a stable reason code. */
export interface EfficiencyUnmeasured {
    ruleId: string;
    reason: string;
    /** Set when only this operation/module was not measured; absent ⇒ the whole rule. */
    location?: string;
    /** How much went unjudged (e.g. `efficiency.hotspot`'s unbudgeted self `share`), when the rule can say. */
    params?: Record<string, string | number>;
}

export interface EfficiencyReport {
    /** Sorted by `ruleId`, then `location`. */
    findings: EfficiencyFinding[];
    /** Rule ids that measured EVERYTHING they cover this run (no unmeasured entry), sorted. */
    measured: string[];
    /** Sorted by `ruleId`, `location`, `reason`. A rule listed here is never in `measured`, even when it also found something. */
    unmeasured: EfficiencyUnmeasured[];
}

/** A rule's raw output: its findings, plus what it could not measure. */
export interface EfficiencyRuleResult {
    findings: EfficiencyFinding[];
    unmeasured?: Omit<EfficiencyUnmeasured, 'ruleId'>[];
}

/** The input with the rule's needed fields known present. */
export type EfficiencyInputWith<K extends keyof EfficiencyInput> = EfficiencyInput & { [P in K]-?: NonNullable<EfficiencyInput[P]> };

/** One registry row (principle 5: a new check is one row plus its file). */
export interface EfficiencyRule<K extends keyof EfficiencyInput = keyof EfficiencyInput> {
    id: string;
    version: number;
    /** The severity of every finding the rule emits (data on the row, never a branch on the id). */
    severity: Severity;
    /** The inputs the rule cannot run without; any absent ⇒ the whole rule is `unmeasured` with `missing:<field>`. */
    needs: readonly K[];
    /** Pure. */
    derive(input: EfficiencyInputWith<K>): EfficiencyRuleResult;
}
