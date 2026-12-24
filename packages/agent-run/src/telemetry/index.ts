/**
 * telemetry — the uniform outcome row (PRD 35 §8.2, WS6).
 *
 * Two pure pieces: the {@link RunTally} the driver feeds as the run goes (carried on
 * `RunState.telemetry`, so it sums across ticks) and {@link buildOutcomeRow} which turns
 * the run's terminal state into the one row every entry point writes. All plain JSON
 * in / plain row out, so a cloud tick, a Worker invocation and a VS Code host build the
 * identical row.
 */

export { buildOutcomeRow, type OutcomeRowInput } from "./outcomeRow.js";
export { outcomeSourceOf, outcomeTerminalStatus, runOutcomeRequestOf, withinRunOutcomeBodyLimit, type RunOutcomeScope } from "./runOutcomeRequest.js";
export { freshTally, resumeTally, tallyCall, tallyDispatchStarted, tallyRetriedRequest, tallyTurn, tallyTurnAsked, tallyVerify, turnScopeCount, bumpMutations, type RunTally } from "./runTally.js";
export { appendSpan, collectSpans, compactSpanFrom, type SpanCollection } from "./spanCollector.js";
export { analyzeRunTrace, failedEfficiencyRules, runEvidenceOf, runTraceOf, runTraceOfMetrics, stepScopeCount, stepsEntered, type RunTraceEvidence, type TraceCounts } from "./runTrace.js";
export { isModelSpan, operationScopeOf } from "./workflowRegistry.js";
export { runEfficiencyPortOf } from "./efficiencyTool.js";
