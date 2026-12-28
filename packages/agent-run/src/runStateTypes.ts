/**
 * runStateTypes — the plain-JSON state a run carries across a step boundary (PRD 35 §3.2). The types that already
 * have a home are REUSED, never redefined: `RunPolicyState` (`@builderforce/run-policy`), `RunKnowledgeState`
 * (`@builderforce/agent-tools`), the progress detector's and read guard's state (`@builderforce/agent-tools/run-guards`), the
 * finish counters (`policy/finish`). The guard state is named here because it gathers several owners' shapes into
 * the one slice a step boundary carries.
 */
import type { RunKnowledgeState } from "@builderforce/agent-tools";
import type { CascadeState, RunPolicyState } from "@builderforce/run-policy";
import type { CoveredRead, ProgressDetectorState, ReadsWithoutSpawnState } from "@builderforce/agent-tools/run-guards";
import type { ContextPack } from "./contract.js";
import type { FinishGateState } from "./policy/finish/gates.js";
import type { ForcedLadderState } from "./policy/guards/forced/types.js";
import type { TaskState } from "./policy/tools/taskState.js";
import type { ServedStreakState } from "./policy/tools/cacheServedStreak.js";
import type { RunTally } from "./telemetry/runTally.js";

/**
 * A3's progress detector, D1's cascade and D7's checks note — the guard state a run
 * carries across a step boundary.
 *
 * Mirrors the guard state the cloud's retired per-tick `LoopGuards` persisted, field for field: WS2d
 * ports that module into `policy/guards` and deletes the API copy, so this becomes the
 * only definition rather than a copy of one.
 */
export interface LoopGuardState {
  /** Tool rounds spent gathering evidence for a question. */
  answerTurns?: number;
  /** A3: the progress detector's tallies and trip count. */
  progress?: ProgressDetectorState;
  /** D1: the cascade's units, the first tick's action type, the seed's softness. */
  cascade?: CascadeSessionState;
  /** A3: the run's `finish` — the next turn is its final report, with no tools. (A `pendingPause` key in
   *  older saved state is ignored: A3 no longer parks a run on a human question.) */
  finishDue?: true;
  /** One opportunity to submit a blocker on the generic A3 ladder, persisted across durable ticks. */
  blockerTurn?: "due" | "spent";
  /** D7: the sandbox checks' failures, for the NEXT turn's tail. */
  checksNote?: string;
  /** A3's forced-turn ladder (a surface that binds `GuardPorts.progress.turns`): the trip a later menu acts on, the deferral, the finish. */
  forced?: ForcedLadderState;
  escalations?: number;           // A3 + D1: moves up the tier ladder this run — §8.2 escalations
  /** The request asks a question, decided once at the run's first guards build: a resume never re-classifies it. */
  question?: true;
  /** D7: what the turn's post-edit checks give the D1 cascade at endTurn, not yet folded in (a tick that ends mid-turn
   *  carries it): the edits checked and their verifier errors. */
  turnEdits?: TurnEditsState;
}

/** The turn's post-edit checks as the D1 code unit's verifier reads them: how many edits were checked, and their errors. */
export interface TurnEditsState {
  count: number;
  errors: import("./policy/guards/sourcePolicy.js").VerifyError[];
}

/** What the cascade persists across durable ticks (`policy/guards` `CascadeSession`). */
export interface CascadeSessionState {
  /** The cascade's own state (`@builderforce/run-policy`). */
  cascade?: CascadeState;
  /** The task's action type, resolved on the first tick (later ticks only have `other`). */
  actionType?: string;
  /** Whether this run's seed is soft (the cascade may move it). */
  soft?: boolean;
  /** The steer the next turn shows, until that turn ends. */
  steer?: string;
  /** The current turn's request already carried {@link steer}: the turn's end clears it (persisted, so a resumed run does the same). */
  steerShown?: true;
  /** The tenant's prior weak pass rate, read once on the first tick. */
  priorWeakPassRate?: number;
  /** Whether that read happened (a cold tenant has no rate, and must not re-ask). */
  priorRead?: boolean;
}

/**
 * What compaction carried out. WS1 names the type (there is no home for it today);
 * WS2a owns its behaviour in `policy/compaction`.
 */
export interface CompactionState {
  /** How many times the transcript has been compacted this run. */
  compactions: number;
  /** The step the last compaction happened at. */
  lastCompactedStep?: number;
  /** The tokens reserved for the answer when compacting. */
  reserveTokens?: number;
  /** How many messages the last compaction dropped. */
  droppedMessages?: number;
}

/**
 * The windows the model was SERVED, plus the read-without-spawn count.
 *
 * The served windows reuse `@builderforce/agent-tools/run-guards`' `CoveredRead` — the read guard
 * already owns what "the model has seen these lines" means — and the delegation
 * counter reuses its `ReadsWithoutSpawnState`. WS2f owns the behaviour in `policy/tools`.
 */
export interface ReadCoverageState {
  /** The windows served this run, by the read's canonical key. */
  served: Record<string, CoveredRead>;
  /** Read calls made while no spawn had been attempted — the delegation nudge's counter. */
  readsWithoutSpawn: ReadsWithoutSpawnState;
  stubCount?: number;  // reads answered from coverage (a stub or a replay), never dispatched — §8.2 coveredReadStubs
  servedStreak?: ServedStreakState;  // the no-progress breaker's count: consecutive calls the cache answered (`policy/tools/cacheServedStreak`)
}

/**
 * The stall policy's re-prompt budget — the count the cloud loop kept on its durable
 * model state (`CloudRunModelState.stallRecoveries`), keyed by the model it was spent
 * against so a model change starts the new one with a full budget. WS2b owns it.
 */
export interface StallState {
  /** The model the re-prompts below were spent against. */
  model?: string;
  /** Re-prompts already spent against `model`. */
  recoveriesUsed: number;
  recoveriesTotal?: number;  // every re-prompt this run spent, never reset — §8.2 stallRecoveries
  rungs?: Record<string, number>;  // the delivery ladder's re-statements spent per rung (`DeliveryLedger`); reset when the turn moves to another model
  said?: string[];                 // rung ids whose one-time note was already said
}

/** Plain JSON. Everything any policy needs across a step boundary. */
export interface RunState {
  improvement?: import("./policy/verify/improvement.js").ImprovementState;
  specValidation?: import("./policy/verify/specValidation.js").SpecValidationState;
  /** Latest completed native package checks for the current workspace revision. */
  nativeChecks?: Partial<Record<"test" | "typecheck", number>>;
  /** The routing decision made at admission. Null represents a child or another unscored run. */
  pipeline?: { route: "quick" | "full"; score: number } | null;
  work?: import("./workPlan.js").WorkLedgerItem[];
  workObservations?: Record<string, import("./workPlan.js").WorkLedgerItem[]>;
  workHolds?: number;
  messages: unknown[]; step: number;
  /** Pending verified result is consumed after checking steering at the next step. */
  verifiedReply?: string;
  /** A provider retry must replay the forced menu without advancing the ladder twice. */
  retryForced?: import("./policy/guards/forced/types.js").ForcedTurnResult;
  budgetNotices?: { warned?: boolean; unpricedSaid?: boolean };
  continuation?: Pick<import("./runContext.js").TurnFacts, "retries" | "finalTruncations" | "finalContinue">;
  failureStreak?: number;          // consecutive failed tools, absent on older checkpoints or after success
  guards: LoopGuardState;          // progress, cascade, finishDue, checksNote — WS1 names this type; the guards (`policy/guards`) snapshot into it
  finish: FinishGateState;         // placeholder / CI-pending / no-deliverable counters, signoff recorded — reuse cloudAgent/finishGates.ts:55, do not redefine
  model: RunPolicyState;           // @builderforce/run-policy — pins, tried/broken/proven models, failovers, turnRetries
  memory: RunKnowledgeState;       // working memory + tool tally — reuse @builderforce/agent-tools run-knowledge.ts:96, do not redefine
  compaction: CompactionState;
  writtenPaths: string[];
  /** Every path the run changed: written, edited, DELETED, or reported changed by a command or delegation result (`changedFiles`). Code health measures these; `writtenPaths` is what the run still delivers. */
  changedPaths?: string[];
  askedGates: string[];
  reads: ReadCoverageState;        // the windows the model was SERVED (post-trim), plus the read-without-spawn count
  context?: ContextPack;           // the pack built once before turn 1 (§6.10); a resumed tick renders the same turn-context tail from it
  stall?: StallState;              // WS2b: the re-prompt budget, keyed by model
  preparedFor?: string;            // WS2a: the model the last turn's context was prepared for - a change of model is a hand-off
  tailTokens?: number;             // WS2a: what the last request's volatile tail cost (`turnTail.ts`) - a hand-off charges it; absent = 0
  preflight?: string;              // WS2g: the model preflight's verdict — ok | refreshed | degraded:<reason> (§8.2 modelPreflight)
  downgrades?: string[];           // WS2g: auto-routed models already ANNOUNCED by llm.model_downgrade (once per served model) - the announcement dedupe, not the row's fact
  degradedBy?: string[];           // the served models that were WEAKER than the run asked for (a failover from a requested model onto a worse tier; an auto-routed turn asked for nothing): what makes the row `degraded`
  telemetry?: RunTally;            // WS6: the per-run counters the §8.2 row reads, summed across ticks
  taskState?: TaskState;           // WS2f (C3): the agent's structured task state — kept outside the transcript so compaction cannot summarise it away
  forceToolChoice?: "required";    // WS2b: a stall recovery's one-shot tool_choice for the NEXT request
  approvedCalls?: string[];        // WS2c: the `require-approval` calls a person APPROVED (one policyGateCallKey each)
  refusedCalls?: Record<string, string>; // an approval-gated call that was REFUSED this run (declined, timed out, stopped, no approver), by policyGateCallKey → what the model was told: the same call asked again is refused at once
  parkedCalls?: Record<string, string>; // WS2c: the `require-approval` calls the run parked on, by policyGateCallKey → the approval awaiting a decision
  advertisedSignature?: string;    // WS2f: the advertised tool set last reported on the timeline, so it is reported only when it CHANGES
  loadedTools?: string[];          // WS2f: tools a `tool_search` loaded beyond the role core set — they stay advertised for the rest of the run
  /** The run's own finished workflow spans (`telemetry/spanCollector.ts`): bounded, numbers and registry ids only, carried across every
   *  checkpoint and delivered ONCE in the final outcome payload. Absent ⇒ the host measures no spans (not measured, never empty). */
  spans?: import("@builderforce/learned-routing").CompactSpan[];
  spansDropped?: number;           // spans closed past the collector's cap: one is counted for each, the span itself or the operation whose place a stage span took
  spansStartedAt?: number;         // epoch ms the first span was measured against: each span's `at` is an offset from it
  invocations?: number;            // ticks this run spanned (a durable host's re-entries, an in-process host's continued ticks), counted with the spans
}
