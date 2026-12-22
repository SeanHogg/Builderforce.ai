/**
 * Derive {@link BrainDiagnostics} from a recorded trace (split out of `brainTriage.ts`, which re-exports every name here).
 * Pure — no clock, no I/O — so both the web report and the VS Code transcript compute the identical block.
 */
import { classifyRequest, hasExplicitQuestionIntent } from '@builderforce/agent-stall';
import { summarizeAttempts, workflowAttempts } from '@builderforce/agent-run';
import { workflowMetricsIn } from './workflowDiagnostics';
import { executionPathFromAttempts } from './executionPath';
import { turnInterruption } from './finishReason';
import type { StreamFailureDetail } from './streamFailureDetail';
import type { BrainMessage } from './types';
import { computeRunProgress } from './runProgress';
import { spunEarlier } from './runProgressReport';
import { modelScorecard, modelTurnLog } from './modelScorecard';
import { routingByRole } from './routingByRole';
import { sessionShippedInTrace, sessionWorkInTrace, staffingSummaryInTrace } from './staffingSummary';
import { STOPPED_TURN_STEP } from './stoppedTurn';
import { splitRuns } from './runSlices';
import { detectRunFindings } from './runFindings/detectRunFindings';
import { READ_FILE_TOOL } from './toolResultBudget';
import { providerFailureInTrace } from './providerFailureCause';
import {
  CONTEXT_PROMPT_PEAK,
  LARGE_LOSSY_RESULT_BYTES,
  decideLikelyCause,
  isHealthyRun,
  recoveredFailuresInTrace,
} from './brainVerdict';
import { toolExposureInTrace } from './toolExposure';
import type { BrainTraceEvent } from './brainTraceEvent';
import type { BrainDiagnostics, BrainDiagnosticsContext } from './brainDiagnosticsTypes';
import { detectAnnouncedButUnmadeToolCall } from './brainClaimDetectors';
import {
  answeredInProseInTrace,
  isEvermindModel,
  memoryAnswersInTrace,
  memoryUsageInTrace,
  modelFailoversInTrace,
  modelsUsedInTrace,
  narratedUnadvertisedInTrace,
  stallRecoveredInTrace,
  stallRecoveriesInTrace,
  stallUnrecoveredInTrace,
  streamRetriesInTrace,
  unresolvedAppFailuresInTrace,
} from './brainTraceReaders';

/**
 * The remediation for a role-gate refusal, stated once here so the report and every
 * surface agree on the advice.
 */
export const ROLE_GATE_REMEDIATION =
  'Re-select the workspace or ask a manager to raise your role.';

/**
 * Parse a `BuiltinToolForbiddenError` message — the API's role gate for mutating
 * built-in tools throws exactly one shape
 * (`'tasks.create' changes workspace data and requires at least the 'developer' role (caller has 'contributor')`
 * — `api/.../builtinToolAuthority.ts`), but nothing about it was STRUCTURED, so a run
 * that died on a role gate read as an unexplained refusal. Returns both roles, or nulls
 * for any other message — a parser that guesses on unrelated text manufactures causes.
 */
export function parseRoleGateRefusal(message: string | null | undefined): {
  requiredRole: string | null;
  callerRole: string | null;
} {
  const m = typeof message === 'string'
    ? message.match(/requires at least the '([^']+)' role \(caller has '([^']+)'\)/)
    : null;
  return { requiredRole: m?.[1] ?? null, callerRole: m?.[2] ?? null };
}

/** How many failing steps the report names before it stops listing them. */
const MAX_REPORTED_ERRORS = 5;

/** Longest error message quoted per failing step. */
const MAX_ERROR_CHARS = 240;

/**
 * The message a failed step actually returned. Tool failures carry it as
 * `{ error }` or `{ ok: false, output }`; a thrown step puts it straight in
 * `result`. Falls back to a compact serialization so a failure is never reported
 * as an empty string.
 */
function errorMessageOf(e: BrainTraceEvent): string {
  const r = e.result;
  let text: string;
  if (typeof r === 'string') text = r;
  else if (r && typeof r === 'object') {
    const o = r as Record<string, unknown>;
    text = typeof o.error === 'string' && o.error
      ? o.error
      : typeof o.output === 'string' && o.output
        ? o.output
        : JSON.stringify(r);
  } else text = String(r ?? '(no message)');
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > MAX_ERROR_CHARS ? `${flat.slice(0, MAX_ERROR_CHARS)}…` : flat || '(no message)';
}

/** Byte length of a JSON-serialized value (UTF-16 length is a fine proxy here). */
function byteLen(v: unknown): number {
  const s = typeof v === 'string' ? v : JSON.stringify(v ?? '');
  return s.length;
}

export function computeBrainDiagnostics(
  events: BrainTraceEvent[],
  requestedModel?: string,
  messages: BrainMessage[] = [],
  ctx: BrainDiagnosticsContext = {},
): BrainDiagnostics {
  const llm = events.filter((e) => e.category === 'llm');
  const toolEvents = events.filter((e) => e.category === 'tool');
  const errors = events.filter((e) => e.isError || e.category === 'error');
  const loopExhausted = events.some((e) => e.label === 'agent.loop' && e.isError);

  let promptTokenPeak = 0;
  let completionTokenTotal = 0;
  let lastPromptTokens = 0;
  let tokensMeasured = false;
  let emptyOrLengthFinishes = 0;
  let downgradeEvents = 0;
  const req = (requestedModel && requestedModel !== 'default') ? requestedModel : undefined;

  for (const ev of llm) {
    const u = ev.usage;
    if (u) {
      tokensMeasured = true;
      if (typeof u.prompt === 'number') {
        promptTokenPeak = Math.max(promptTokenPeak, u.prompt);
        lastPromptTokens = u.prompt;
      }
      if (typeof u.completion === 'number') completionTokenTotal += u.completion;
    }
    const emptyText = typeof ev.textChars === 'number' && ev.textChars === 0;
    // A "no-op" turn (empty text but tool calls requested) is normal; only count
    // a turn as degenerate when the model was INTERRUPTED — truncated by the output
    // ceiling, or its tool call was unparseable — or it produced nothing AND asked
    // for no tools. Interruption is read through the shared classifier so a vendor
    // that spells truncation `max_tokens` is not counted as a healthy turn.
    const toolCallsThisTurn = (ev.args as { toolCalls?: unknown } | undefined)?.toolCalls;
    const askedNoTools = typeof toolCallsThisTurn === 'number' ? toolCallsThisTurn === 0 : true;
    if (turnInterruption(ev.finishReason) || (emptyText && askedNoTools)) emptyOrLengthFinishes += 1;
    // A DOWNGRADE is the gateway answering with a model we did not ask for on THAT
    // turn — a context-exhaustion symptom. Compare against the per-turn
    // `requestedModel` the loop records, not the run's original ask: when the loop
    // deliberately fails over (a model that would not emit tool calls), every
    // subsequent turn differs from the original ask and used to be counted as a
    // silent gateway downgrade — so a run the loop successfully RESCUED reported
    // "likely context exhaustion". Falls back to the run-level ask for older traces
    // that predate the per-turn field.
    const a = ev.args as { model?: unknown; requestedModel?: unknown } | undefined;
    const asked = typeof a?.requestedModel === 'string' && a.requestedModel !== 'default'
      ? a.requestedModel
      : req;
    const resolved = a?.model;
    if (asked && typeof resolved === 'string' && resolved && resolved !== 'default' && resolved !== asked) downgradeEvents += 1;
  }

  let toolResultBytes = 0;
  let truncatedToolResults = 0;
  let pagedReadWindows = 0;
  let largestLossyResultBytes = 0;
  let largestToolResult: { label: string; bytes: number } | null = null;
  for (const ev of toolEvents) {
    const bytes = typeof ev.resultBytes === 'number' ? ev.resultBytes : byteLen(ev.result);
    toolResultBytes += bytes;
    // A `read_file` result is PAGED, not lost: the trim hands the model the exact offset
    // that continues it, and its `bytes` is the whole FILE, not what the model received.
    // Counted as truncation, every read of a large file was a context-exhaustion signal
    // ("14 truncated", "largest read_file 182 KB") on a run whose context was fine.
    const paged = ev.label === READ_FILE_TOOL;
    if (ev.truncated) {
      if (paged) pagedReadWindows += 1;
      else truncatedToolResults += 1;
    }
    if (!paged && bytes > largestLossyResultBytes) largestLossyResultBytes = bytes;
    if (!largestToolResult || bytes > largestToolResult.bytes) largestToolResult = { label: ev.label, bytes };
  }

  // WHAT failed, not just how many. Newest first: the last failure is usually the
  // one that ended the run. A failure a later retry recovered is marked as such.
  const recovered = recoveredFailuresInTrace(events);
  const errorSteps = errors
    .slice(-MAX_REPORTED_ERRORS)
    .reverse()
    .map((e) => {
      const model = (e.args as { model?: unknown } | undefined)?.model;
      const failure = (e.args as { failure?: StreamFailureDetail } | undefined)?.failure;
      const message = errorMessageOf(e);
      const gate = parseRoleGateRefusal(message);
      return {
        label: e.label,
        message,
        ...(typeof model === 'string' && model !== 'default' ? { model } : {}),
        ...(failure && typeof failure === 'object' ? { failure } : {}),
        ...(gate.requiredRole ? { requiredRole: gate.requiredRole, remediation: ROLE_GATE_REMEDIATION } : {}),
        ...(gate.callerRole ? { callerRole: gate.callerRole } : {}),
        ...(recovered.has(e) ? { recovered: true } : {}),
      };
    });

  const modelsUsed = modelsUsedInTrace(events);
  const modelScores = modelScorecard(events);
  const modelTurns = modelTurnLog(events);
  const routing = routingByRole(modelTurns, events);
  const evermindUsed = modelsUsed.filter(isEvermindModel);
  const memoryAnswers = memoryAnswersInTrace(events);

  // Coverage check. Tool steps are persisted durably; `llm` turns only became so
  // later — so a chat from before that (or one reopened mid-run) recovers its tool
  // chain from history with no turns to match. Reporting both as one run's totals
  // is how "Turns: 2 · Tool calls: 44" happens.
  const recoveredToolEvents = toolEvents.filter((e) => e.recovered).length;
  const recoveredTurns = llm.filter((e) => e.recovered).length;
  const turnCoveragePartial = recoveredToolEvents > 0 && recoveredTurns === 0;

  // Verdict. Context-exhaustion signals: big prompt tokens, truncated tool
  // results, or a model downgrade/length-finish. Degradation signals: an
  // Evermind model answered, tokens stayed low, and a turn was empty/failed.
  // PRESSURE is what the numbers show; EXHAUSTION is pressure that cost the run
  // something. Pressure alone used to be the verdict, and it named a cause on runs
  // where nothing failed: chat #113's report opened "Likely CONTEXT EXHAUSTION (case
  // A) — the prompt peaked at 90,129 tokens; 14 tool result(s) were cut" on a turn that
  // completed, wrote the file it set out to write, and lost nothing — those 14 cuts
  // being the tool-result budget doing its job.
  const contextPressure =
    promptTokenPeak >= CONTEXT_PROMPT_PEAK || truncatedToolResults > 0 || downgradeEvents > 0 ||
    largestLossyResultBytes >= LARGE_LOSSY_RESULT_BYTES;
  // The CONSEQUENCE: a turn cut short by the output ceiling or returned empty, a
  // gateway downgrade to a smaller window, a loop that ran out of budget, or a
  // completion that failed outright. Without one of these, nothing was exhausted.
  const contextConsequence =
    emptyOrLengthFinishes > 0 || downgradeEvents > 0 || loopExhausted ||
    errors.some((e) => e.label === 'llm.complete');
  const contextSignal = contextPressure && contextConsequence;
  /** Pressure the reader should KNOW about, on a run it did not break. Reported as an
   *  advisory line, never as a verdict. */
  const contextPressureOnly = contextPressure && !contextConsequence;
  const degradationSignal =
    evermindUsed.length > 0 && emptyOrLengthFinishes > 0 &&
    (!tokensMeasured || promptTokenPeak < CONTEXT_PROMPT_PEAK) && truncatedToolResults === 0;
  // Nothing went wrong: no errors, no aborted loop, no truncated/empty turn, and
  // no context pressure. There is no failure to attribute — say so rather than
  // implying an unresolved one. (A run that did NOTHING is not evidence of health,
  // so require it to have actually produced work.)
  const didWork = toolEvents.length > 0 || completionTokenTotal > 0 || llm.length > 0;
  // A run that narrated its tool calls instead of emitting them produces NO errors,
  // NO truncation and NO context pressure — it scored "healthy" while accomplishing
  // nothing. It outranks the other verdicts because it explains the whole run.
  const announcedUnmadeToolCall = detectAnnouncedButUnmadeToolCall(events, messages);
  // How the loop responded to the stall, and what the model could actually see. These
  // three are the difference between "the model is broken" and "we handed it nothing".
  const stallRecoveries = stallRecoveriesInTrace(events);
  const modelFailovers = modelFailoversInTrace(events);
  const stallUnrecovered = stallUnrecoveredInTrace(events);
  const stallRecovered = stallRecoveredInTrace(events);
  const streamRetries = streamRetriesInTrace(events);
  const exposure = toolExposureInTrace(events);
  const narratedUnadvertisedTools = narratedUnadvertisedInTrace(events);
  // A turn that WAS offered tools but answered in prose (zero structured calls) did
  // nothing, yet reads clean on every other signal — no error, no truncation, no
  // pressure. Without this it scored "healthy" while accomplishing nothing.
  // The gate matters: a run that made its tool calls and then SUMMARISED the result in
  // prose (the normal, healthy shape — see `healthy-baseline`) also has a prose-only
  // turn, and must NOT read as a fault. Only a run that accomplished no tool work at
  // all is flagged — the same "did anything execute?" test the announced-call twin
  // (`detectAnnouncedButUnmadeToolCall`) applies.
  const answeredInProse = toolEvents.length === 0 && answeredInProseInTrace(events);
  // A turn offered ZERO tools cannot emit one. That is a configuration/catalog failure
  // (the MCP catalog fetch failed, or nothing was registered), never a model fault.
  const noToolsAdvertised = exposure.min === 0 && toolEvents.length === 0;
  // A run whose ONLY turn came from memory never called a model at all. Every
  // model-fault verdict below is inapplicable to it (there is no model to blame and
  // no tool call it could have emitted), so this outranks them — but only when NO
  // llm turn ran, so a run that answered from memory once and used the model for the
  // rest still gets triaged on its real turns.
  const memoryOnlyRun = memoryAnswers.length > 0 && llm.length === 0;
  // Repetition / reach / effect / timing. A run can clear every signal above and
  // still have accomplished nothing by re-reading the same file until its budget
  // was gone — see `runProgress.ts`. A run captured mid-flight is exempt from the
  // "no effect" half: it has not declined to act, it is still acting.
  const progress = computeRunProgress(events, messages);
  // The picture is the LATEST run's; an earlier run of the chat that spun is still the finding (`runSlices.ts`).
  const noProgress = progress.spinning || spunEarlier(progress) !== null || (progress.noEffect && !ctx.running);
  // Filed versus staffed — the outcome question no other signal here asks.
  const staffing = staffingSummaryInTrace(events);
  const sessionShipped = sessionShippedInTrace(events);
  const sessionWork = sessionWorkInTrace(events);
  const memoryUsage = memoryUsageInTrace(events);
  // A session that wrote and shipped the change is not an unstaffed ticket. Filing
  // tickets and then doing the work locally is the editor path, not a stuck board.
  const workFiledNotStaffed =
    sessionWork === 0
    && (staffing.verdict === 'filed-not-staffed' || staffing.verdict === 'staffing-refused');
  const unresolvedAppFailures = unresolvedAppFailuresInTrace(events);
  const running = ctx.running === true;
  // The latest run ENDED on the provider (a failed completion it did not recover from) — never read as a tool-exposure fault.
  const providerFailure = running ? null : providerFailureInTrace(events, messages);
  const latest = splitRuns(events, messages).at(-1)!;
  const validation = latest.events.filter((event) => event.label === 'run.spec_validation').at(-1)?.args;
  const specValidation = validation as Partial<NonNullable<BrainDiagnostics['specValidation']>> | undefined;
  const stopped = latest.events.some((event) => event.label === STOPPED_TURN_STEP);
  const answered = latest.messages.some((message) => message.role === 'assistant' && message.content.trim());
  const outcome = running ? undefined : stopped ? 'stopped' as const
    : answered ? 'answered' as const
    : hasExplicitQuestionIntent(classifyRequest(latest.ask)) && latest.events.some((event) => event.label === 'llm.complete') ? 'unanswered-question' as const
    : undefined;
  const findingKinds = detectRunFindings(latest.events, latest.messages).findings
    .filter((finding) => finding.severity !== 'info').map((finding) => finding.kind);
  const likelyCause = decideLikelyCause({
    running,
    workspaceParked: ctx.workspaceParked === true,
    specValidationIncomplete: specValidation?.incomplete === true,
    specValidationFailed: (specValidation?.failed ?? 0) > 0,
    memoryOnlyRun,
    providerFailure: providerFailure !== null,
    noToolsAdvertised,
    narratedUnadvertised: narratedUnadvertisedTools.length > 0,
    announcedUnmadeToolCall,
    answeredInProse,
    noProgress,
    outcome,
    findingKinds,
    contextSignal,
    degradationSignal,
    unresolvedAppFailures,
    workFiledNotStaffed,
    healthy: isHealthyRun({
      errors: errors.length,
      recoveredFailures: recovered.size,
      loopExhausted,
      emptyOrLengthFinishes,
      contextSignal,
      announcedUnmadeToolCall,
      answeredInProse,
      noProgress,
      unresolvedAppFailures,
      didWork,
    }),
  });

  const attempts = workflowAttempts(workflowMetricsIn(events));
  const executionPath = executionPathFromAttempts(attempts);
  return {
    ...(outcome ? { outcome } : {}),
    workflow: summarizeAttempts(attempts),
    ...(executionPath ? { executionPath } : {}),
    findingKinds,
    turns: llm.length,
    toolCalls: toolEvents.length,
    errors: errors.length,
    errorSteps,
    recoveredFailures: recovered.size,
    running,
    loopExhausted,
    tokensMeasured,
    promptTokenPeak,
    completionTokenTotal,
    lastPromptTokens,
    toolResultBytes,
    truncatedToolResults,
    pagedReadWindows,
    largestToolResult,
    modelsUsed,
    modelScores,
    modelTurns,
    routing,
    evermindUsed,
    downgradeEvents,
    emptyOrLengthFinishes,
    announcedUnmadeToolCall,
    stallRecoveries,
    modelFailovers,
    stallUnrecovered,
    stallRecovered,
    streamRetries,
    advertisedToolsLastTurn: exposure.lastTurn,
    advertisedToolsMin: exposure.min,
    catalogTools: exposure.catalog,
    narratedUnadvertisedTools,
    answeredInProse,
    memoryAnswers,
    turnCoveragePartial,
    progress,
    contextPressureOnly,
    staffing,
    sessionShipped,
    sessionWork,
    ...(typeof specValidation?.completed === 'number' && typeof specValidation.failed === 'number' && typeof specValidation.pending === 'number'
      ? { specValidation: { completed: specValidation.completed, failed: specValidation.failed, pending: specValidation.pending, unverified: specValidation.unverified ?? 0, incomplete: specValidation.incomplete === true } }
      : {}),
    memoryUsage,
    unresolvedAppFailures,
    providerFailure,
    likelyCause,
  };
}
