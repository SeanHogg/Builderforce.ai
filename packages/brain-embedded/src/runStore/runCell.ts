/**
 * One chat's run CELL — the state a run lives in, hoisted out of React so it survives
 * the unmount of the panel that started it (see `brainRunStore.ts`). The shape and its
 * empty values only; the registry and every write live in `runCells.ts`.
 */

import type { BrainMessage } from '../types';
import type { ChatCompletionMessage } from '../streamChatCompletion';
import type { BrainTraceEvent } from '../brainTriage';
import type { ChatErrorAction } from '../chatError';
import type { BrainRunActivity } from '../runActivity';
import type { CompactMemo } from '@seanhogg/builderforce-memory/working';
import { emptyRunUsage, type RunUsageTally } from '../memorySavings';
import type { BrainRunRequest } from './runTypes';
import type { BrainRunSnapshot, RunChild, RunServedBy, RunTurn } from './runSnapshotTypes';
import type { PendingTurn } from '../usePendingTurns';
import type { PendingGateOutcome } from './prefetchGate';
import type { RunClaim } from './runClaim';
import type { PublishHold } from './publishHold';
import type { RequestContext } from '@builderforce/agent-stall';
import type { RunOutcomeTrace } from '@builderforce/learned-routing';
import { DEFAULT_SHIP_POLICY, type ReviewVerdict, type ShipPolicy } from '@builderforce/agent-tools/run-guards';
import { createPauseGate, type PauseGate } from '@builderforce/agent-loop';

/** The completion streaming right now — and, once the gateway names it, the model serving it. */
export interface LiveTurn {
  model?: string;
  account?: string;
}

/**
 * One timestamped config entry on a chat's run cell — a value of the model or the run
 * mode in force at a moment of the chat (`configLog.ts`). Seeded at run start; a change
 * appended mid-run also lands on the run trace as `run.config_change`.
 */
export interface ConfigEntry {
  ts: string;
  kind: 'model' | 'runMode';
  from?: string;
  to: string;
}

/** What a user Stop cut off, held until the run unwinds and can persist it. */
export interface StoppedTurn {
  /** What the model had streamed when Stop was pressed. */
  text: string;
  source: LiveTurn;
  /** The `agent.stopped` step — already on the live trace, persisted with the reply. */
  event: BrainTraceEvent;
}

export interface RunCell {
  /** Rich working transcript (user + assistant tool-call turns + tool results). */
  transcript: ChatCompletionMessage[];
  /**
   * The earlier turns' tool work the transcript was seeded WITHOUT
   * ({@link BrainRunRequest.priorResearch}). Set when the transcript is seeded and kept
   * for the chat's later runs this session: the tool rows it summarises never enter
   * the transcript, so dropping it on the next run would lose them a second time.
   */
  priorResearch: string | null;
  /** What the reply above the run's own request says of it (`requestContextAt`), set once in the preamble: every run-side classifier of that request (change budget, progress, outcome grade, ship gate) reads this one fact. Absent ⇒ unknown. */
  requestContext?: RequestContext;
  trace: BrainTraceEvent[];
  /** Workflow stage spans of the chat's runs (`pushWorkflowSpan`): measurement beside the trace, never persisted as steps. */
  workflow: BrainTraceEvent[];
  /** The kernel's settled trace of THIS run (its outcome row's `trace`), read back by a bench driver; cleared as a run begins. */
  deliveredTrace?: RunOutcomeTrace | undefined;
  running: boolean;
  streamingText: string;
  error: string;
  /** Actionable verdict for {@link error} — see BrainRunSnapshot.errorAction. */
  errorAction: ChatErrorAction | null;
  /** `evidence`: the ship gate's verdict line for a gated publish (PRD 45 §4.5), shown on the prompt. */
  pendingConfirm: { name: string; args: unknown; evidence?: string } | null;
  /**
   * A question the run SETTLED on but nobody has answered yet — the terminal `ask_user`
   * that ended the run (the chat is then in neither `running` nor `pendingConfirm`, so
   * without this the cross-chat indicator cannot see it). Cleared the moment the user
   * answers (the answer posts as the next user turn) or a new run begins.
   */
  pendingQuestion: { messageId: number } | null;
  confirmResolver: ((ok: boolean) => void) | null;
  appended: BrainMessage[];
  messagesEpoch: number;
  listeners: Set<() => void>;
  /** A pending coalesced repaint for streamed tokens — see {@link emitStreaming}. */
  emitTimer: ReturnType<typeof setTimeout> | null;
  /**
   * Abort handle for the run currently in flight. Created fresh in `startRun` and
   * used to (a) cancel the streaming LLM fetch and (b) let the loop unwind
   * cleanly when the user hits Stop. Null while idle. A fresh controller per run
   * means a stale aborted one never bleeds into the next run.
   */
  abort: AbortController | null;
  /**
   * The run's Pause / Resume (`runPause.ts`): the kernel waits on it at each step boundary. One per cell, kept across runs;
   * every run's settle and every Stop open it, so a pause never outlives its run.
   */
  pause: PauseGate;
  /**
   * A kernel run holds this cell (`startRun`), or the run a mirror shows does: only such a run waits on {@link pause}. False
   * while idle and for an engine-hosted run (a local ACP agent), which no step boundary of ours can hold.
   */
  pausable: boolean;
  /** The in-flight step (see BrainRunSnapshot.activity). Null while idle. */
  activity: BrainRunActivity | null;
  /** Connected-but-unresolved BYO providers accumulated across this run's turns. */
  byoUnresolved: string[];
  /** BYO providers that hit a capacity/usage cap accumulated across this run's turns. */
  providerCap: string[];
  /** The engine turn being narrated (see BrainRunSnapshot.turn). */
  turn: RunTurn | null;
  /**
   * Backstop bookkeeping for the current run (reset each {@link startRun}): whether a
   * workspace code-change tool succeeded, whether the model itself recorded a ticket
   * (from_delta / link / review), and the files it touched — so a code-changing run
   * that never linked its work gets a ticket minted for it. IDE-only in practice.
   */
  codeChanged: boolean;
  /** The model that made this run's code changes — what its outcome grades as a coder. */
  codeModel: string | null;
  /** The execution's shared identity across model usage, steps and outcomes. */
  runId: string;
  ticketRecorded: boolean;
  touchedFiles: string[];
  /**
   * The ticket this run opened for its own code change, the MOMENT it made the first
   * one — not at the end.
   *
   * Traceability that only happens in the `finally` block is traceability that a long
   * run does not get: the finally is skipped on a user Stop, and never reached at all
   * if the surface is closed or reloaded mid-run. A measured run edited files for
   * thirteen hours and ended with nothing on the board, because the one moment it would
   * have recorded anything was a moment it never reached. Opening the ticket on the
   * FIRST edit means the work is visible and linked to the chat from the first edit
   * onward, whatever happens to the rest of the turn; the end-of-run pass then attaches
   * the remaining files to THIS id rather than minting a second ticket.
   */
  deltaTicketId: number | null;
  /** Files already attached to {@link deltaTicketId}, so the settle pass only sends what
   *  is new (and sends nothing when the first edit was the only one). */
  deltaRecordedFiles: string[];
  /**
   * The `open` capture was refused for a reason that will not change within the run —
   * the caller's role may not mint a ticket (`requires at least the 'developer' role`).
   * When set, the settle pass skips its retry: a contributor's run otherwise fires
   * `from_delta` twice (open + settle) and traces two identical 403 failures.
   */
  deltaCaptureRefused: boolean;
  /**
   * The file-count the delta ticket's TITLE was minted with (PRD 45 §4.7 B9). The title
   * is built at mint-time from the files recorded THEN; at ship the count is recomputed
   * from the run's final `touchedFiles` and, when it differs, the ticket is re-titled.
   * Null until a mint with files happened this run.
   */
  deltaTitleCount: number | null;
  /**
   * The verdict the run's ONE close-out left (`deterministicFinish.ts` `closeOutPort`, run by the kernel's finish policy):
   * whether the finish condition held (shipped, verified, no placeholder, a linked ticket). The settle reads it - an
   * empty-ask continuation must not start when it is true - and never closes out itself. Reset as a run begins.
   */
  closeOutFinished: boolean;
  /**
   * Index in `trace` of the CURRENT run's first event. The trace is a per-CHAT sliding
   * window that spans every run in the session, so any question about "what did THIS run
   * do" must be asked of {@link runTrace}, never of `trace` — reading the whole window let
   * an earlier run's push-to-main close a later run's unshipped ticket. An index, kept
   * true as the window splices from the front ({@link pushTrace}), rather than a start
   * timestamp: at millisecond resolution a run that starts in the same millisecond as
   * the previous run's last step inherited that step.
   */
  runTraceFrom: number;
  /**
   * Where THIS run's trace events are made durable — set by `startRun` for the run's
   * lifetime and cleared when it ends. Every event {@link pushTrace} records while it is
   * set becomes a step row, so the trace and its durable copy cannot drift: there is one
   * writer and one store. Null outside a run — a mirrored run (`applyRemoteRun`) is
   * persisted by the host that actually runs it, never twice.
   */
  persistStep: ((ev: BrainTraceEvent) => void) | null;
  /**
   * Cached compressed-memory of the transcript's older part. When the transcript exceeds
   * the working-transcript token budget (`HISTORY_TOKEN_BUDGET`, `@seanhogg/builderforce-memory/working`)
   * the loop SUMMARIZES `transcript[0, coveredEnd)` into this
   * note (instead of dropping it, which made a weak model re-read and thrash into "LOOP
   * EXHAUSTED") and sends every message from `coveredEnd` on verbatim. Re-folded
   * incrementally only once that remainder no longer fits (see `buildWorkingTranscript`).
   * Null until the first overflow / reset.
   */
  compactMemo: CompactMemo | null;
  /**
   * Which persisted message each known transcript entry is (transcript index → message
   * id): the seeded history and every run's user turn. A fold persists its note as an
   * auto consolidation marker that keeps from the first message it did not cover
   * (`foldKeepFromId`), so the next run — after a reload, on another surface — starts
   * from the note instead of summarizing the whole history again (`runFoldMarker.ts`).
   */
  transcriptAnchors: Array<{ index: number; id: number }>;
  /**
   * The lowest id of a persisted message this run's history holds that the cell's
   * transcript does NOT (another surface's turn, an @agent reply, a teammate's message —
   * persisted between runs, never seen by this cell). A fold's note cannot cover it, so
   * the marker keeps from no later than here. Undefined when the transcript holds it all.
   */
  unseenFromId: number | undefined;
  /** This run's summed usage — what its answer is cached with (`memorySavings.ts`). */
  runUsage: RunUsageTally;
  /** The model that last served a call in this chat — what a memory answer is priced
   *  against when this run has not called a model yet. Survives across runs. */
  lastServedModel: string | null;
  /** The PreFetch gate's last acted decision, settled (accepted / re-asked) by this
   *  chat's next request (`prefetchGate.ts`). Survives across runs. */
  pendingGate: PendingGateOutcome | null;
  /**
   * The completion in flight ({@link asLiveTurn}), null between completions. The only
   * record of which model a Stop cut off: an aborted stream never returns its result.
   */
  liveTurn: LiveTurn | null;
  /**
   * The model that served the run's latest turn - set the moment its stream names the model
   * and kept through the tool steps between turns; reset as a run begins (`beginRun`). What
   * the live row names and what a reply settled without a recorded result is attributed to.
   */
  servedBy: RunServedBy | null;
  /**
   * The turn the person just SENT on this run — the optimistic bubble a surface draws
   * until the turn's own row lands in the transcript. Set through
   * {@link setPendingRunTurn} (a host with no conversation hook); closed by
   * {@link beginRun} (the run starts only after the row was appended) and on any
   * failure path that gives the turn back. Null while nothing is pending.
   */
  pendingTurn: PendingTurn | null;
  /** The request this chat last ran with: what a turn handed to it later runs with (`continueChat.ts`). */
  lastRequest: BrainRunRequest | null;
  /**
   * The model + run mode in force during this chat, seeded at run start and appended on
   * change (`configLog.ts`). The settings are GLOBAL (host-level), so a change is a global
   * event attributed to whichever chat is active when it happens — the host surfaces it
   * through {@link BrainRunRequest.configChange} and the run records it here.
   */
  configLog: ConfigEntry[];
  /**
   * How many times this chat was told to Stop - counted even when nothing was running. A turn
   * being made from direction (`continueChat.ts`) compares it with the count it started at: a
   * Stop pressed in between must not be outrun by a run that starts after it.
   */
  stopEpoch: number;
  /**
   * The claim on this chat's NEXT run (`runClaim.ts`): a continuation is being made - words saved, the
   * host's run-time parts prepared - and no other launch may take the chat meanwhile. The cell counts
   * as live while it is held, so a person's message steers into the claimed run instead of racing it.
   */
  claim: RunClaim | null;
  /** What the last Stop cut off, until the unwinding run persists it ({@link keepStoppedTurn}). */
  stoppedTurn: StoppedTurn | null;
  /**
   * This chat's PUBLISH HOLD ({@link publishHold}), derived once per run in the preamble
   * from the transcript's person turns: non-null while a real user turn has declined
   * shipping and no later person turn has explicitly asked to ship. While set,
   * `callPreflight` refuses every commit/push/PR publish call before the confirm gate.
   * A child reads its ROOT chat's hold (the run's own transcript IS the root's when it
   * is seeded), so a child can never lift its owner's hold.
   */
  publishHold: PublishHold | null;
  /**
   * The run's SHIP POLICY (PRD 48), resolved beside {@link publishHold} in the preamble: the
   * request's policy (or the default), `leave_uncommitted` for a sub-agent, narrowed by the
   * hold. `callPreflight` refuses every publish it does not allow, before the confirm gate.
   */
  shipPolicy: ShipPolicy;
  /**
   * PRD 45 OD-1: the models that AUTHORED this run's code changes — the review gate
   * refuses a reviewer on an author model. Fed by the runner as edits land.
   */
  authorModels: Set<string>;
  /**
   * PRD 45 OD-1: review-gate-APPROVED verdicts this run has recorded, newest last. The
   * `complete` review-record and the push gate match one to the current diffHash.
   */
  shipReviews: Array<ReviewVerdict & { capped?: true }>;
  /**
   * Per-REPO review-gate rounds this run has returned, approved and changes_requested,
   * newest last — including rounds the gate refused. `shipReviews` stays approved-only.
   * Keyed by the repo the review ran against (empty string when unnamed), so one repo's
   * round count never leaks into another's: `runReviewGate` computes the repo's NEXT round
   * from these, and the cap checks the deduped union of the repo's earlier blocking
   * findings. A successful gated push of the repo REMOVES its entries — the rounds reset.
   * A port refusal (`{ refused }`) is not a verdict and is not stored here.
   */
  shipReviewRounds: Array<{ repo: string; round: number; verdict: ReviewVerdict }>;
  /**
   * The diff hash the last base-branch publish gate PASSED on, awaiting the publish result
   * (`runStore/shipReviews.ts`). Moved to `shippedDiffHashes` when the push succeeds, dropped otherwise.
   */
  gatedPublishDiffHash: string | null;
  /**
   * The hashes of the diffs this run actually SHIPPED (successful gated base-branch pushes). After a push the
   * outgoing diff is empty, so "was the shipped change reviewed" is read against THESE, never the outgoing diff.
   */
  shippedDiffHashes: string[];
  /** The children this run delegated (see BrainRunSnapshot.children); a new array on every change. */
  children: readonly RunChild[];
  /** Cached immutable snapshot; identity changes only when something changed. */
  snapshot: BrainRunSnapshot;
}

export const EMPTY_SNAPSHOT: BrainRunSnapshot = {
  running: false,
  streamingText: '',
  error: '',
  errorAction: null,
  pendingConfirm: null,
  messagesEpoch: 0,
  appended: [],
  hasTrace: false,
  trace: [],
  activity: null,
  byoUnresolved: [],
  providerCap: [],
  turn: null,
};

export function makeCell(): RunCell {
  return {
    transcript: [],
    priorResearch: null,
    trace: [],
    workflow: [],
    running: false,
    streamingText: '',
    error: '',
    errorAction: null,
    pendingConfirm: null,
    confirmResolver: null,
    pendingQuestion: null,
    appended: [],
    messagesEpoch: 0,
    listeners: new Set(),
    emitTimer: null,
    abort: null,
    pause: createPauseGate(),
    pausable: false,
    activity: null,
    byoUnresolved: [],
    providerCap: [],
    turn: null,
    codeChanged: false,
    codeModel: null,
    runId: '',
    ticketRecorded: false,
    touchedFiles: [],
    deltaTicketId: null,
    deltaRecordedFiles: [],
    deltaCaptureRefused: false,
    deltaTitleCount: null,
    runTraceFrom: 0,
    persistStep: null,
    compactMemo: null,
    transcriptAnchors: [],
    unseenFromId: undefined,
    runUsage: emptyRunUsage(),
    lastServedModel: null,
    pendingGate: null,
    liveTurn: null,
    servedBy: null,
    pendingTurn: null,
    lastRequest: null,
    configLog: [],
    stopEpoch: 0,
    claim: null,
    stoppedTurn: null,
    publishHold: null,
    shipPolicy: DEFAULT_SHIP_POLICY,
    authorModels: new Set<string>(),
    shipReviews: [],
    shipReviewRounds: [],
    gatedPublishDiffHash: null,
    shippedDiffHashes: [],
    closeOutFinished: false,
    children: [],
    snapshot: EMPTY_SNAPSHOT,
  };
}
