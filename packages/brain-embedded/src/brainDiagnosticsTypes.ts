/**
 * The shapes of the structured Brain run diagnostics (split out of `brainTriage.ts`, which re-exports every name here).
 * Types only — `brainDiagnosticsCompute.ts` derives them from a trace.
 */
import type { ComputeUseSummary, WorkflowSummary } from '@builderforce/agent-run';
import type { ExecutionPathReport } from './executionPath';
import type { StreamFailureDetail } from './streamFailureDetail';
import type { RunProgress } from './runProgress';
import type { ModelScore, ModelTurn } from './modelScorecard';
import type { RoutingByRole } from './routingByRole';
import type { StaffingSummary } from './staffingSummary';
import type { RunFindingKind } from './runFindings/types';
import type { ProviderFailureFinding } from './providerFailureCause';
import type { LikelyCause } from './brainVerdict';
import type { MemoryAnsweredTurn, MemoryUsageSummary } from './brainTraceReaders';

/**
 * Structured run diagnostics derived from the trace — the numbers a reader needs
 * to tell WHY a Brain run died, without eyeballing a wall of JSON.
 *
 * The two failure modes we discriminate:
 *  - **context-exhaustion** (case A): prompt tokens climb turn over turn (big
 *    tool dumps in the transcript), the gateway fails over to a smaller-window
 *    model, and a turn ends on `finish_reason: length` or empty. The context
 *    starved the model.
 *  - **model-degradation** (case B): a tenant Evermind/SSM model answered and a
 *    turn came back empty/failed while token counts stayed LOW — the model
 *    itself produced nothing, not the context.
 */
export interface BrainDiagnostics {
  workflow?: WorkflowSummary;
  /** On-device compute use of the run's model requests (p50 per field, `unmeasured` per field none reported); absent when no request reported any. */
  compute?: ComputeUseSummary;
  /** Each run's executor and timed hops (`executionPath.ts`); absent when no workflow span was measured. */
  executionPath?: ExecutionPathReport;
  turns: number;
  toolCalls: number;
  errors: number;
  loopExhausted: boolean;
  /** True when at least one llm step reported token usage. */
  tokensMeasured: boolean;
  /** Largest prompt-token count seen on any single turn. */
  promptTokenPeak: number;
  /** Sum of completion tokens across turns. */
  completionTokenTotal: number;
  /** Prompt tokens on the LAST turn (the one nearest any overflow). */
  lastPromptTokens: number;
  /** Total bytes of tool results returned this run (pre-trim). */
  toolResultBytes: number;
  /** Count of tool results trimmed to the per-result budget before hitting the model —
   *  LOSSY cuts only; a paged `read_file` window is counted in {@link pagedReadWindows}.
   *  A trim is the budget WORKING: it is evidence of pressure, never of a failure. */
  truncatedToolResults: number;
  /** `read_file` results handed over as one window of a larger file, with the offset
   *  that continues it. The budget working as designed, not lost context. */
  pagedReadWindows: number;
  /** The single largest tool result (label + pre-trim bytes). */
  largestToolResult: { label: string; bytes: number } | null;
  /**
   * The steps that FAILED, most recent first — label plus the message the tool
   * actually returned. `Errors: 1` on its own tells a reader that something went
   * wrong and nothing about what, so the only way to act on it was to scroll the
   * whole transcript hunting for the failure. Capped, because a run that fails
   * repeatedly should not push everything else out of the report.
   */
  errorSteps: { label: string; message: string; model?: string; failure?: StreamFailureDetail; requiredRole?: string; callerRole?: string; remediation?: string; recovered?: boolean }[];
  /** Of `errors`, the failed tool steps a later success on the same target recovered — see `brainVerdict.ts`. */
  recoveredFailures: number;
  /** True when the run was still executing at capture — the verdict is then `run-in-progress`. */
  running: boolean;
  /** Distinct models that actually answered, first-seen order. */
  modelsUsed: string[];
  /** What each of those models did with the turns it served — see `modelScorecard.ts`. */
  modelScores: ModelScore[];
  /** Each `llm.complete` in run order — which model produced which output. */
  modelTurns: ModelTurn[];
  /** Which model served each role, and how analysis ended — see `routingByRole.ts`. */
  routing?: RoutingByRole;
  /** Distinct Evermind/SSM artifacts among them. */
  evermindUsed: string[];
  /** Turns where the resolved model differed from what was requested. */
  downgradeEvents: number;
  /** Turns that ended on `length` or produced empty text. */
  emptyOrLengthFinishes: number;
  /**
   * True when a turn NARRATED a tool call ("I'll call the tool…", `builtin_…`) while
   * the run made none — the model isn't emitting structured `toolCalls`, so nothing
   * ever executes. See {@link detectAnnouncedButUnmadeToolCall}.
   */
  announcedUnmadeToolCall: boolean;
  /** How many times the loop re-prompted a model that announced a call without making one. */
  stallRecoveries: number;
  /** How many times the loop switched MODELS after one burned its whole stall budget. */
  modelFailovers: number;
  /** True when the stall survived every recovery and every failover — the run gave up. */
  stallUnrecovered: boolean;
  /** A tool step ran after the last re-prompt — see {@link stallRecoveredInTrace}. */
  stallRecovered: boolean;
  /** Models whose stream broke mid-turn and were retried on another — see {@link streamRetriesInTrace}. */
  streamRetries: string[];
  /** How many tools the model was offered on the last measured turn (null ⇒ not recorded). */
  advertisedToolsLastTurn: number | null;
  /** Fewest tools offered on any measured turn — a 0 explains a whole run by itself. */
  advertisedToolsMin: number | null;
  /** Size of the registered catalog the per-turn selection drew from. */
  catalogTools: number | null;
  /**
   * Tools the model named in prose on a call-less turn that it was never advertised.
   * Non-empty means the request was impossible as framed — see
   * {@link narratedUnadvertisedInTrace}.
   */
  narratedUnadvertisedTools: string[];
  /**
   * True when at least one TOOL turn was handed tools but answered IN PROSE with zero
   * tool calls — the model described the work instead of doing it, and nothing ran.
   * A run made only of these used to score "healthy" (no errors, no truncation, no
   * pressure) while accomplishing nothing. See {@link answeredInProseInTrace}.
   */
  answeredInProse: boolean;
  /**
   * Turns the memory-first short-circuit answered WITHOUT calling a model (see
   * {@link memoryAnswersInTrace}). A run made only of these has no turns, no tokens
   * and no tool calls — the exact shape of a "the model won't call tools" run, which
   * is why it must be named rather than left to inference.
   */
  memoryAnswers: MemoryAnsweredTurn[];
  /**
   * True when tool steps were RECOVERED from durable history but no `llm` turn
   * covers them — i.e. the chat predates durable turn records (or was reopened),
   * so the turn/token figures describe only this session while the tool figures
   * describe the whole conversation. Reported so the two aren't read as one run's
   * totals: "Turns: 2 · Tool calls: 44" is nonsense unless the mismatch is named.
   */
  turnCoveragePartial: boolean;
  /**
   * Repetition / reach / effect / timing for the run — see `runProgress.ts`. This
   * is what separates "every turn succeeded and nothing got done" from a genuine
   * context or model failure, and it is the only signal that fires on the most
   * common real-world stall: an agent re-reading one file until its budget is gone.
   */
  progress: RunProgress;
  /**
   * The run showed context PRESSURE (a big prompt, trimmed tool results) but nothing was
   * cut short by it — no truncated turn, no downgrade, no exhausted loop, no failed
   * completion. Reported as an advisory line so the numbers are still visible, while the
   * verdict stays whatever the rest of the run says (usually `healthy`).
   */
  contextPressureOnly: boolean;
  /**
   * What this run FILED versus what it STAFFED — see `staffingSummary.ts`. The signal
   * that separates "twelve tickets and a hundred green tool calls" from "somebody is
   * actually working on it": every other field here can read clean on a run that left
   * every ticket it created with nobody on it.
   */
  staffing: StaffingSummary;
  /**
   * Successful writes, commits and pushes this session made itself. A non-zero count
   * means "0 dispatched" is not "nobody is running the work" — the session did it.
   */
  sessionShipped: number;
  sessionWork: number;
  specValidation?: { completed: number; failed: number; pending: number; unverified: number; incomplete: boolean };
  /** Evermind + project-facts usage recorded in the trace. See {@link memoryUsageInTrace}. */
  memoryUsage: MemoryUsageSummary;
  /**
   * Build/runtime failures the run's LAST diagnostics read still reported — the app the
   * run was working on was broken when it stopped looking. 0 when no read reported any,
   * or a later read came back clean. See {@link unresolvedAppFailuresInTrace}.
   */
  unresolvedAppFailures: number;
  /** The LATEST run's last completion failed and was not recovered (`providerFailureCause.ts`); null when it did not. */
  providerFailure: ProviderFailureFinding | null;
  /** The LATEST run failed on a stale client build's chunk load — its error message (`clientBuildStaleCause.ts`); null/absent when it did not. */
  clientBuildStale?: string | null;
  /** Best-effort verdict — the header a triager reads first. Ordering: `brainVerdict.ts`. */
  likelyCause: LikelyCause;
  outcome?: 'stopped' | 'unanswered-question' | 'answered';
  findingKinds?: RunFindingKind[];
}

/**
 * Derive {@link BrainDiagnostics} from a recorded trace. Pure — no clock, no I/O
 * — so both the web report and the VS Code transcript compute the identical
 * block from the same events (single source of truth for A-vs-B triage).
 *
 * `messages` is the visible conversation. It is optional only so older callers keep
 * compiling; without it the narrated-tool-call verdict can't be reached, so every
 * surface should pass it.
 */
export interface BrainDiagnosticsContext {
  /**
   * True when the run was STILL EXECUTING at the moment the report was captured.
   * The trace cannot know this — it only holds settled steps — yet it changes how
   * every "and then nothing happened" signal should be read: a run captured
   * mid-flight has not failed to write the file, it has not reached the write yet.
   * Without it, copying a report while the agent is working reports the agent as
   * broken.
   */
  running?: boolean;
  /** The selected workspace is parked and the conversation ended on an error — see `VerdictSignals.workspaceParked`. */
  workspaceParked?: boolean;
}
