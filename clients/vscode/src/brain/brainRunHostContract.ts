/**
 * The run host's CONTRACT — what the editor supplies a run (`BrainRunHostPorts`) and what
 * the host offers the panels (`BrainRunHost`). Split from `brainRunHost.ts`, which is the
 * implementation; that module re-exports every name here, so importers are unchanged.
 * Types, plus the owner's display name.
 */

import type { PrefetchPort } from "@builderforce/prefetch";
import type { LocalAgentRunStart } from "../agents/localAgentWebviewRun";
import type { AutoApproveState } from "../agents/autoApproveState";
import type { RunOutcomeRequest } from "@builderforce/learned-routing";
import type {
  AvoidedRunCall,
  BrainRunOutcome,
  BrainRunPersistence,
  BrainStreamFn,
  ChatInputAttachment,
  SteerTurn,
  EvermindRunHooks,
  ModelFallbackEvent,
  ModelPreflightResult,
  OnDeviceTasks,
  RunStopHook,
  ServedRead,
} from "@seanhogg/builderforce-brain-embedded";
import type { LocalModel, LocalRuntimeProbe } from "@seanhogg/builderforce-local-inference";
import type { RunDeltaCardPayload, RunDeltaSummary } from "@builderforce/agent-tools/run-delta";
import type { Prediction } from "@builderforce/agent-tools/run-delta/predict";
import type { PolicyGate } from "@builderforce/agent-tools";
import type { FinishedRun } from "@builderforce/agent-run/memory";
import type { EventSink, RecallSource } from "@builderforce/agent-run";
import type { ToolDef } from "../tools/fileTools";
import type { NativeRunLabels } from "../native/nativeRunTypes";
import type { RunDirectives } from "../hooks/runHooks";
import type { RunHostMessage, RunSink, WebviewRunStart } from "./brainRunHostProtocol";
import type { ChildControls, ChildOwner } from "../child/childRunContract";
import type { ChildApprover } from "../child/childApprovalRelay";
import type { ChildLedger } from "../child/childLedger";
import type { EditorRunSettings } from "../models/stageModels";
import type { ShipPorts, ShipPortsRun } from "../verify/shipPorts";
import type { BrainRunRequest, FailoverSettings, HostModelStreamInput, RunOutcomeReport } from "@seanhogg/builderforce-brain-embedded";

/** The shared stream's per-call failover policy (PRD 51 D3) — the seam `createHostModelStream` asks. */
export type HostFailoverPolicy = NonNullable<HostModelStreamInput["failoverPolicy"]>;
import type { RunIdentity } from "./runIdentity";
import type { PlatformChatIdentity } from "../platform/platformTools";
import type { EffectiveModelChoice as ModelChoice } from "../models/modelState";

/** The top-level owner's name, as the chat shows it (a brand, not translated). */
export const OWNER_NAME = "BuilderForce";

/** How a settled run's note is committed: the chat's Memory switch, and the project the
 *  run STARTED in — so switching projects mid-run does not move its memory. */
export interface RunNoteOptions {
  memory: boolean;
  projectId?: number;
  runId?: string;
  /**
   * False when the run did not complete (failed, stopped): its note and code map still write, but nothing is LEARNED from it —
   * the kernel path's rule. Absent means learn.
   */
  learn?: boolean;
}

export interface ToolRunInfo {
  chatId: number;
  name: string;
  args: Record<string, unknown>;
  mutating: boolean;
  remote: boolean;
  ok: boolean;
}

/** What the editor supplies to a run; every member is host-side, none needs the panel. */
export interface BrainRunHostPorts {
  /**
   * Local file tools + cognition + the gateway's platform catalog, for a project.
   *
   * `children` is THIS run's handle on its sub-agents and `signal` its Stop — built here
   * (not by the port) because only the run knows who it is: its key, its chat, its depth.
   */
  tools(projectId: number | undefined, children: ChildControls, signal: () => AbortSignal | undefined, opts: { memory: boolean; onCatalogCache?: (hit: boolean) => void; audit?: { auditId: string; runId: string }; chatIdentity?: PlatformChatIdentity; ownerModel?: string }): Promise<readonly ToolDef[]>;
  /** Workspace root the local tools resolve against; '' when no folder is open. */
  workspaceRoot(): string;
  /**
   * The DOOR every run this host starts after the first opens through - a sub-agent, a resumed child, an idle owner's wake. The
   * editor binds the host's gated start here (`gateStarts`: change-set identity, the run journal's start, delta capture), so a
   * child gets what its owner gets. Absent: the host's own inner start (a host with no gate, as in tests).
   */
  startThrough?(spec: WebviewRunStart): Promise<void>;
  holdDescendantStop?(key: number): void;
  startPending?(key: number): boolean;
  /**
   * Run a sub-agent ON an installed local ACP agent (`LocalAgentRuns.start`), on the child's run key. Resolves, once the turn
   * settles, with the failure to report, or undefined. Absent: a child that named a local agent runs as a clone.
   */
  startLocalAgent?(spec: LocalAgentRunStart): Promise<string | undefined>;
  /** A reviewer sub-agent was pinned to the model that made the change: tell the person (localized) it is not a second opinion. */
  sameModelReview?(model: string): void;
  /**
   * The transport-bound streamer for the CURRENT route (gateway or on-device).
   * `onFallback` is told when Hybrid's pick failed and the turn was answered with Auto. `run` is handed to a sub-agent's stream
   * only: its spawn index, the host's ONE numbering (`hostEventSeam.ts`), the same index {@link decorateEvents} is handed.
   * Production ignores it.
   */
  stream(onFallback?: (event: ModelFallbackEvent) => void, choice?: ModelChoice, failoverPolicy?: HostFailoverPolicy, run?: { child: number }): Promise<BrainStreamFn>;
  /**
   * Seam: observe each run's event sink before the run binds it (`BrainRunRequest.decorateEvents`, bound per run by
   * `hostEventSeam.ts`): an owner's (`child` undefined) and each sub-agent's (`child`: its spawn index, the host's ONE numbering,
   * also handed to its {@link stream}), as on-prem's `OnPremRunParams.decorateEvents`. The pipeline bench records the calls.
   * Omitted (production) ⇒ every sink as it is.
   */
  decorateEvents?(events: EventSink, child?: number): EventSink;
  /**
   * The model a top-level run asks for, decided ONCE here (the webview posts its raw pick and the persona's model as data): the run's
   * request and its `stream` both take this one choice. Omitted ⇒ the request's own `model` / `modelStrict` / `routingMode` stand.
   */
  modelChoice?(personaModel?: string): Promise<ModelChoice>;
  /**
   * The person's failover preference (PRD 51 D3), read per run from the one per-user
   * setting the web chat reads too. Omitted ⇒ the default: off, empty list.
   */
  failoverSettings?(): Promise<FailoverSettings>;
  /** The last failover value read or written, however old - what a run uses when `failoverSettings` is too slow. */
  lastFailoverSettings?(): FailoverSettings | undefined;
  /** The live on-device runtimes, asked only when a turn moves onto a local model so the
   *  window gate packs for that runtime's real window. Omitted ⇒ the catalog row. */
  localProbes?(): Promise<readonly LocalRuntimeProbe[]>;
  /** The local rows this host already holds, read synchronously — a declared runtime's
   *  (Kimi Code's, with its `max_context_size`), which no probe reports. Feeds both the
   *  window gate and the agent's sync `window()`. Omitted ⇒ probes and the catalog only. */
  localModels?(): readonly LocalModel[];
  /** The editor's on-device task port (`modelRouting.ts`): a run's summaries try it before
   *  the run's model (PRD 42 · C2). Omitted ⇒ they go through `stream` as before. */
  onDeviceTasks?: OnDeviceTasks;
  /** The same port bound to ONE run's chat, so each served task call lands in that chat's usage
   *  ledger as a `utility` row (PRD 42 · Part F). Preferred over {@link onDeviceTasks} when present. */
  onDeviceTasksFor?(run: { chatId: number; runKey: number }): OnDeviceTasks;
  /** Where the loop persists its turns — the same Brain store the panel reads. */
  persistence: BrainRunPersistence;
  /**
   * PRD 36: which SERVER chat a run's local chat is — binding it first when signed in —
   * and its client id. `serverChatId: null` = unbound: no chat id leaves the machine.
   * Omitted ⇒ the run's chat id is itself a server chat.
   */
  chatIdentity?(chatId: number): Promise<RunIdentity>;
  /**
   * PRD 36: an upper bound (ms) on how long a run awaits the identity bind before it
   * degrades to the UNBOUND identity (local path). A slow/unreachable identity endpoint
   * must not hold the run. Omitted ⇒ the default (see `CHAT_IDENTITY_TIMEOUT_MS`).
   */
  chatIdentityTimeoutMs?: number;
  /** PRD 36: wrap the run's streamer so every call lands in the chat's usage ledger. */
  recordUsage?(stream: BrainStreamFn, run: { chatId: number; runKey: number; mode?: "chat" | "work" }): BrainStreamFn;
  /** The editor's per-run settings — stage models, pipeline routing, the USD cap
   *  (`editorRunSettings.ts`) — and the run's project's ship policy (PRD 48). Read once
   *  per run; omitted ⇒ none apply. */
  runSettings?(projectId?: number): Promise<EditorRunSettings>;
  /** PRD 36 / WS-R: how a run ended, under the id its usage rows carry — beside the
   *  chat's usage ledger, for the pipeline route report — and, later, whether the run's
   *  PreFetch decision was accepted (the report's gate accuracy). */
  recordRunOutcome?(run: { chatId: number }, end: RunOutcomeReport): Promise<void>;
  /** Project-Evermind hooks for a project (recall, memory-first answer, cache), tiered on
   *  the conversation when it has a server chat (`null` = none). */
  evermind(projectId: number, serverChatId: number | null): EvermindRunHooks | undefined;
  /**
   * The api-assembled platform context for this turn — strategy / PRD / governance /
   * the project's durable memory (facts) / prior Evermind lessons — rendered as a
   * system-prompt section, or '' when there is none. Fetched once per run at loop
   * start with the user's request as the recall query. This is the block the native
   * participant already carried and the webview run did not: without it a run in the
   * panel started every task with no memory of what earlier runs had learned.
   */
  runContext?(projectId: number, serverChatId: number | null, query: string): Promise<string>;
  /**
   * The tenant's effective governance gates for a run — the same compiled rows the
   * cloud and on-prem loops enforce. Resolved once per run at loop start; a throw
   * refuses the run (fail-closed, as the server is). Omitted ⇒ no gates.
   */
  policyGates?(projectId: number | undefined): Promise<readonly PolicyGate[]>;
  /**
   * The workspace's committed rules + hooks (`.builderforce/rules.md`, `hooks.json`) for
   * ONE run — fresh per run, since the hooks hold the run's state. A sub-agent asks with
   * `subagent` and gets the tool hooks only. Omitted ⇒ none.
   */
  directives?(scope: "run" | "subagent", chatMode?: string): Promise<RunDirectives | undefined>;
  /** The FIX TURN's code-health stop for ONE top-level run `runId` over `root` (`runDelta/codeHealthStopFor.ts`); the finish policy asks it (`BrainRunRequest.codeHealth`), it is never an `onStop` hook. Omitted ⇒ none. */
  codeHealth?(root: string | undefined, runId: string | undefined): NonNullable<BrainRunRequest["codeHealth"]>;
  /** The GROUNDING stop hook for ONE top-level run over `root`: cited paths and symbols must resolve (`runDelta/groundingStopFor.ts`). Omitted ⇒ none. */
  groundingStop?(root: string | undefined): RunStopHook;
  labels: Pick<NativeRunLabels, "blockedByPolicy" | "pausedEvenInAuto">;
  /** The Auto switch's host state; the editor passes `hostAutoApprove` (`agents/autoApproveState.ts`), shared with the local-agent runner. Omitted ⇒ a private one. */
  autoApprove?: AutoApproveState;
  /** A chat gained a turn — refresh the Sessions tree. */
  onChatsChanged?(): void;
  /** A tool call finished (local or platform) — refresh what it may have changed. */
  onToolRun?(info: ToolRunInfo): void;
  /** The set of live runs changed — feed the Sessions tree's status overlay. */
  onRunsChanged?(state: { running: number[]; awaiting: number[] }): void;
  /**
   * A run finished with local activity — write its `.builderforce/` note and, when the
   * chat's Memory switch is on (`memory`), what it learned and the code map of what it
   * found into the project's facts.
   */
  sessionNote?(chatId: number, run: FinishedRun, opts: RunNoteOptions): Promise<void> | void;
  /**
   * What recent runs in this workspace did, read NOW. The panel builds its system
   * prompt once, when it opens; without this every later run in that panel started
   * from the notes of the runs before the panel opened, never from the run that just
   * finished. Joined to the run-context block — the volatile per-run seam — so the
   * system prompt itself stays a stable, cacheable prefix. `chatId` is the run's own chat, whose notes are marked
   * "(this chat)" while every other session's stay labelled foreign. Omitted ⇒ none.
   */
  recentActivity?(chatId?: number): Promise<string>;
  /**
   * PRD 35 E2: the task context pack — the files the request names, the chat's tickets
   * and runs, git state per checkout and the matching `codemap:` facts — built once
   * before turn 1 with no model call (`contextPack/buildContextPack.ts`). Its block is
   * ALWAYS the run's volatile turn context; its hint widens the Evermind recall; the files
   * it inlined whole are the run's reads already. Omitted ⇒ none.
   */
  contextPack?(input: { projectId?: number; /** The run's own (local) chat, whose already-changed files the pack separates from pre-existing dirt. */ chatId?: number; serverChatId: number | null; request: string; memory: boolean }): Promise<RunContextPack | undefined>;
  /**
   * The deterministic-first PreFetch port (`prefetch/vscodePrefetchPort.ts`): the run's
   * gate ANSWERS a request the workspace settles without a model ("where is X defined?"
   * from the symbol index) and PREFETCHES facts into the volatile turn context. Omitted ⇒
   * every request goes to the model as before.
   */
  prefetch?: PrefetchPort;
  /**
   * The run's knowledge recall port (OWN-G010, `BrainRunRequest.recall`): the workspace's knowledge index
   * with the loaded packs (`contextPack/editorRecallSource.ts`), read into the run's context pack once,
   * before turn 1. Omitted ⇒ the pack carries the memory capability's recall alone.
   */
  recall?: RecallSource;
  /** Record a model call a PreFetch ANSWER avoided, beside the chat's usage ledger. Omitted ⇒ none. */
  recordAvoidedCall?(run: { chatId: number }, call: AvoidedRunCall): Promise<void>;
  /** Every sub-agent's brief, commands and outcome, persisted with its parent run's journal record
   *  (`childLedger.ts` + `childRunJournal.ts`) so a resumed run learns its children. Omitted ⇒ in memory only. */
  childLedger?: ChildLedger;
  /**
   * PRD 35 E7: the BYO health check before turn 1 — unresolved accounts in the gateway
   * header's `provider:reason` form, shown on the run's banner before any work.
   */
  modelPreflight?(): Promise<ModelPreflightResult | undefined>;
  /**
   * The workspace's SHAPE as it is NOW — scan map, repo map, symbol index; never the run
   * notes (those ride {@link recentActivity}). The panel builds its prompt once, when it
   * opens, often before indexing finished; swapping the block per run gives each run the
   * current map, and the prompt's bytes change only when the workspace was rescanned, so
   * it stays a cacheable prefix. Omitted ⇒ the prompt's own copy is used as sent.
   */
  grounding?(): Promise<string | undefined>;
  /**
   * PRD 45 §4.4 / PRD 46 §3.6: the ship-gate ports (`verifier`, `git`, `reviewer`) for ONE run,
   * spread onto its request next to `needsConfirm` (`verify/shipPorts.ts`). Omitted ⇒ every
   * gate stays inert, exactly as a host that binds none.
   */
  shipPorts?(run: ShipPortsRun): ShipPorts;
  /** The review transport resolves the reviewer model independently of the author's route. */
  reviewStream?: BrainStreamFn;
  /** Report a settled code-changing run's outcome to learned routing. Best-effort. */
  reportOutcome?(outcome: BrainRunOutcome): Promise<unknown>;
  /** The uniform §8.2 record of a run that made no coder grade (recorded, never taught to routing); the same door as {@link reportOutcome}. */
  reportRunRecord?(record: RunOutcomeRequest): Promise<unknown>;
  /**
   * PRD 35 E3: the run's default checkout when the open folder CONTAINS checkouts —
   * resolved ONCE per run from the request, the project's repositories and the
   * checkouts on disk (`runDefaultRepo.ts`). Never throws into the run; undefined ⇒ none.
   */
  defaultRepo?(input: { projectId?: number; request?: string }): Promise<string | undefined>;
  /**
   * A run SETTLED — finished, failed or stopped: release what it held outside the loop
   * (its background shell jobs — a dev server must not outlive the run). Never throws.
   */
  settleRun?(runKey: number): void;
}

/** What {@link BrainRunHostPorts.contextPack} hands a run. */
export interface RunContextPack {
  block: string;
  recallHint: string;
  /** The focus files the block inlined WHOLE — recorded as the run's reads. */
  servedReads?: readonly ServedRead[];
}

/** The panels' view of ONE run that an engine other than the Brain loop executes (a local ACP agent): its run key is watched until released. */
export interface EngineRunRelay {
  /** One message (`run.tool`, `run.settled`, `run.failed`) to every panel. */
  broadcast(message: RunHostMessage): void;
  /** Stop watching the run's cell, so the store may evict it. */
  release(): void;
}

export interface BrainRunHost {
  noteExecution?(key: number, runId: string): void;
  /** A start left the gate without claiming an executor. */
  gateSettled?(): void;
  /** Run one turn. Resolves when the loop has settled (like `startRun`). */
  start(payload: WebviewRunStart, runId?: string): Promise<void>;
  /** Relay a run hosted by another engine in the run store (`startEngineRun` on a chat key): its changes reach every panel exactly as a Brain run's do. */
  relayEngineRun(chatId: number): EngineRunRelay;
  /** The workspace's own id of the agent the run works as (`runAgentRef.ts`); undefined when it works as none. */
  agentRefOf?(runKey: number): string | undefined;
  /** One message to every panel, without watching any run. */
  broadcast(message: RunHostMessage): void;
  stop(chatId: number): void;
  /** Hold the run, with its live sub-agents, at its next step boundary (`pauseRun`): never mid tool call or mid stream. */
  pause(chatId: number): void;
  /** Let a held run go on from exactly where it stopped (`resumeRun`), releasing its sub-agents. */
  resume(chatId: number): void;
  /**
   * The chat was closed, deleted or archived: release what the host kept for every owner in its tree (the writers its reviewers avoid,
   * the notices told) now. An owner that never ends on this host (the native participant) or whose run was stopped with no child alive
   * would otherwise keep it until the host is disposed. Also STOPS the chat's own run first, whether or not it ever spawned.
   */
  chatClosed(chatId: number): void;
  /**
   * The chat's native session content was disposed: a SOFT close (its run may still be live). Its owners are marked ended and retire
   * once idle with nothing live or unreported; pending reviewer waits and writers are kept. Delete/archive use `chatClosed`.
   */
  chatDisposed(chatId: number): void;
  confirm(chatId: number, ok: boolean): void;
  clearError(chatId: number): void;
  /** The panel's copy of this run fell out of step: resend it whole (`runRelay.ts`). */
  resync(chatId: number): void;
  /**
   * The Auto-mode switch moved for ONE chat — the one whose panel it was flipped in.
   *
   * Deliberately per-chat, and the reason is the whole point of runs living out here:
   * several chats execute AT ONCE, and closing or switching away from a tab no longer
   * stops the work behind it. While this applied to every live run, "turn Auto on so
   * this refactor stops asking me" also silently answered YES to whatever a DIFFERENT
   * chat happened to be parked on — a delete, a push, a base-branch commit — in a tab
   * the user was not even looking at. A switch in one conversation must not approve an
   * action in another.
   *
   * Also called when a panel BINDS to a chat, not only when the switch is toggled: in
   * reuse mode one panel moves between chats, so a chat parked on a confirm must be
   * answered the moment the user comes back to it with Auto already on — otherwise the
   * per-chat scoping would strand exactly the run the user returned to unblock.
   */
  setAutoApprove(chatId: number, on: boolean): void;
  /** Put the person's words in front of a RUNNING run's next turn — the chat's own run
   *  (instead of queueing behind it) or one of its sub-agents. A run that is no longer
   *  running takes them as its next turn instead: a message is never dropped. Image
   *  attachments ride along as vision parts of that turn. */
  steer(runKey: number, text: string, attachments?: ChatInputAttachment[]): void;
  /** SEVERAL turns said to a chat's run together (`BrainRunDriver.steer`): each heard as `steer` hears it, in order, and an idle chat
   *  takes all of them as ONE continuation. Idempotent by each turn's `eventKey`: a turn already heard is not heard again. */
  steerTurns(runKey: number, turns: readonly SteerTurn[]): void;
  /**
   * Sub-agent controls for a run this host did NOT start — the native chat participant.
   * Its children run here, as ordinary runs; it cannot be woken (its turn belongs to the
   * editor's chat view), so their reports wait in its inbox for its next turn. With
   * `approve`, its children's write prompts are asked through it (the native view cannot
   * render a run cell's confirm).
   */
  childControls(owner: ChildOwner, base: Omit<WebviewRunStart, "chatId">, approve?: ChildApprover): ChildControls;
  /**
   * Ask `approve` about every paused call of a chat's runs - the owner's own and its sub-agents' - where the surface cannot render
   * a run cell's confirm (the native chat view). Whichever surface answers first wins. Returns the UNREGISTER: the turn calls it when it
   * ends, so a later run on the chat answers on its own surface instead of popping this one's modal.
   */
  registerApprover(rootChatId: number, approve: ChildApprover): () => void;
  /** Is the run key claimed - setting up, running or unwinding? Another path (the native chat
   *  participant) asks before it starts a run of its own on the same key. */
  isBusy(runKey: number): boolean;
  /** Watch the runs from a panel. The panel is brought up to date immediately. */
  attach(sink: RunSink): () => void;
  /** The run list's interrupted rows (`interruptedRunsView.ts`): journal one as acknowledged (dismissed, or resumed by the webview through the composer). Idempotent. Absent on a host without a run journal. */
  acknowledgeInterrupted?(runId: string): Promise<void>;
  /**
   * The run delta cards of a run or of a chat (`run-delta/get`, PRD 41 §C14): the stored deltas, plus the `pending` /
   * `failed` card of a run this session is still measuring (or failed to). A computed card's `blocked`: the rules that held
   * the autonomous run at its finalize gate (§12.5). Absent on a host that records none.
   */
  runDeltas?(query: { runId?: string; chatId?: number }): Promise<RunDeltaCardPayload[]>;
  /** A repository's stored run deltas as summaries, newest first (`run-delta/history`, PRD 41 §C11.3). Absent on a host that records none. */
  runDeltaHistory?(query: { repo: string; limit?: number }): Promise<RunDeltaSummary[]>;
  /**
   * A person's audited release of a run held at its finalize gate (`run-delta/release`, PRD 41 §12.5): `completed` with a
   * waiver, and its cards re-posted `released`. Rejects `run_delta_release_refused` for any run not held there. Absent on a
   * host without a run journal.
   */
  releaseHeldRun?(runId: string): Promise<void>;
  /** A run-delta card's Open code (`run-delta/open`): the confined absolute file, or undefined when refused. */
  openRunDeltaFile?(request: { runId: string; path: string }): Promise<string | undefined>;
  /** A run-delta card rendered a prediction (`run-delta/prediction-shown`, PRD 41 §4 `prediction.shown`). Absent on a host that predicts nothing. */
  predictionShown?(prediction: Prediction): void;
  /** Resolves once the durable writes this host queued (its sub-agent journal) have landed or been given up — awaited on deactivate so a child settling during close is not left `running`. */
  flush?(): Promise<void>;
  dispose(): void;
}
