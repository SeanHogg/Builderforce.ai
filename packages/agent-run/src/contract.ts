/**
 * contract — THE contract between the one agent and every entry point (PRD 35 §3.2).
 *
 * An adapter supplies PORTS and nothing else: where the model runs, what the surface
 * can do, where state lives, where events go, how people are reached, what the user
 * steered in, and the context pack. It never supplies a loop, a branch on behaviour or
 * a policy — that is the agent's job. `RunPolicy.entryPoint` is a telemetry label only,
 * NEVER a switch.
 *
 * Every type here is plain data. A run's state crosses a process boundary (a Durable
 * Object tick, a Worker invocation, a VS Code extension host restart) as JSON, so it
 * has to survive a round trip.
 *
 * The types that already have a home are REUSED, never redefined: `RunPolicyState`
 * (`@builderforce/run-policy`), `RunKnowledgeState` and `PolicyGate`
 * (`@builderforce/agent-tools`), `CostLeverId` (`@builderforce/cost-levers`).
 *
 * The finish-gate counters are owned by `policy/finish` (WS2d's port of
 * `cloudAgent/finishGates.ts`) and re-exported here, never restated. The guard state
 * is named here — WS2d's `policy/guards` snapshots into it — because it gathers several
 * owners' shapes (`@builderforce/agent-tools/run-guards`, `@builderforce/run-policy`) into the one
 * slice a step boundary carries.
 */

import type {
  CapabilityProvider,
  DeclaredToolEffect,
  ToolDefinition,
  PolicyGate,
  ToolSchema,
} from "@builderforce/agent-tools";
import type { CostLeverId } from "@builderforce/cost-levers";
import type { RunPolicyEvent, RunPolicyOptions, RunPolicyState, TurnRequest } from "@builderforce/run-policy";
import type { EntryPoint } from "@builderforce/learned-routing";
import type { ShipPolicy } from "@builderforce/agent-tools/run-guards";
import type { DeliveryLedger, PlatformTools } from "./surface.js";
import type { RunEvent } from "./runEvents.js";
import type { RunBlockerReport } from "./policy/guards/forced/blocker.js";
import type { RunRef } from "./runRef.js";
import type { RunState } from "./runStateTypes.js";
import type { ModelTransport, RunMessage, RunPart } from "./contractModel.js";

// The run's trace events and its state types live in their own modules; one import here gives a consumer the whole contract.
export * from "./runEvents.js";
export * from "./runStateTypes.js";
export * from "./contractModel.js";
export * from "./contractSpend.js";
import type { SpendMeter } from "./contractSpend.js";
import type { SamplingOverride } from "./policy/model/sampling.js";
import type { RecallSource } from "./policy/context/recallSource.js";
export { newBrainRunRef, type RunRef } from "./runRef.js";

// The reused types, re-exported so one import gives a consumer the whole contract.
export type { CapabilityProvider, PolicyGate, RunKnowledgeState } from "@builderforce/agent-tools";
export type { CostLeverId } from "@builderforce/cost-levers";
export type { RunPolicyState } from "@builderforce/run-policy";
export type { FinishGateState } from "./policy/finish/gates.js";

// ── The task ──────────────────────────────────────────────────────────────────

/** A file, image or document handed to the run. The adapter has already fetched it. */
export interface RunAttachment {
  /** The name the model sees. */
  name?: string;
  /** The MIME type when the surface knows it. */
  mimeType?: string;
  /** Inline content — text, or a data URL for an image. */
  content?: string;
  /** A location the surface can read, when the content is not inlined. */
  url?: string;
  /** The size in bytes, when the surface knows it. */
  bytes?: number;
}

export interface RunTask {
  runId?: RunRef;
  prompt: string;
  /** Explicit assignments from the scoped host. Conversation text cannot assign work by itself. */
  assignedWork?: readonly import("./workPlan.js").AssignedWork[];
  ticketId?: number; chatId?: number | string; projectId?: number;
  persona?: string;                // compiled persona brief
  request?: string;                // the user's own request, when `prompt` carries more than it (the stall gate reads this)
  agentName?: string;              // who the run answers as (the forced synthesis names it)
  attachments?: RunAttachment[];
  dispatch: { source: 'board-sweep' | 'lane-entry' | 'chat' | 'manual' | 'ceremony' | 'subagent'; approvalId?: string; parentRunId?: RunRef;
    /** A sub-agent's depth (1 = child of a top-level run). */ depth?: number;
    /** The owner's display label, for attribution. */ owner?: string };
  workspace?: { defaultRepo?: string; focusPaths?: string[] };  // resolved by the adapter (§6.10); git + shell default to defaultRepo
  /** Prepared history and task rows. Shared opening policy prepends governance and persona. */
  transcript?: RunMessage[];
}

// ── The policy ────────────────────────────────────────────────────────────────

export interface RunPolicy {
  entryPoint: EntryPoint;          // telemetry label only — NEVER branched on for behaviour; the list is the wire contract's (`@builderforce/learned-routing`)
  toolScope: 'ticket' | 'chat-reply' | 'chat-work' | 'canvas' | 'subagent';
  role: string;                    // tier ladder, verify phase
  levers: readonly CostLeverId[];   // @builderforce/cost-levers owns the ids — A3, C5, C7, D1, D7, D8 …
  budgets: {
    steps?: number;
    tokens?: number;
    /** Tokens held back for the reply when compaction sizes the transcript. Absent ⇒ the host-neutral floor (`compactionReserve`). A surface whose replies are bounded far below it says so here (≤ about a quarter of its smallest window). A run with `modelHandoff` ignores it: its reserve follows the serving model's window. */
    reserveTokens?: number;
    /** The reply size a surface that holds turns to a shared spend ledger assumes for a hold when the model policy names no `max_tokens` AND the transport does not know the model's own output ceiling (`ModelTransport.maxOutput`). It is NEVER sent: capping every reply would truncate a large tool-call answer. Absent ⇒ `reserveTokens`, else the ledger's expected reply. */
    replyTokens?: number;
    /** The run's spend cap in USD (priced turns only, `ModelUsage.pricedMc`): the model is told once at 80% to converge, and the run stops with a contained answer at the cap. Absent or 0 ⇒ no cap. */
    usd?: number;
  };
  /**
   * The tools that CHANGE code. The first call to one in an analysis (`plan`) turn is re-asked of the coding model with a brief
   * naming the change the planner was about to make, unless the model policy declines (a pin, a lock). Absent ⇒ no re-ask. Every
   * surface names the ONE shared set (`CODE_CHANGE_TOOLS`), so the phase moves on the same calls everywhere (pipeline-bench D4).
   */
  codeChangeTools?: readonly string[];
  pinnedModel?: string;
  /**
   * The run's sampling inputs: an operator's (a tenant model's stored params, a Run-now override, a runner's configured temperature)
   * outranks the model policy's role table on every role; a persona's temperature applies to the `chat` role only. The ONE rule is
   * `samplingFor` (`policy/model/sampling.ts`). Absent ⇒ the table alone.
   */
  sampling?: SamplingOverride;
  /**
   * Whether a steered message that IS a stop command ("stop", "cancel") ends the run (default: it does). A surface whose Stop is its own
   * control and whose composer never reads words as commands (the Brain's) sets `false`: the words reach the model like any steer.
   */
  stopWords?: false;
  inference: 'local-only' | 'hybrid' | 'specific';
  verify: 'declared-checks' | 'branch-ci' | 'none';
  /**
   * The run has no verify STAGE: a finish the gates block, or a rung that sends the answer back, does not move the run to the review
   * model / verify phase (a quick-routed run ends on its coding pass). `openRun` sets it from the route's `skipsVerify`.
   */
  skipVerifyStage?: true;
  signoff?: { roleKey: string; laneKey?: string };   // finish blocked until signed off
  approvalGates: PolicyGate[];                        // in-run acts needing an approver — reuse @builderforce/agent-tools spec.ts:118
  delegation: { requested: boolean; readsBeforeNudge: number };  // requested = asksForSubagents(prompt) unless declined; default nudge after 4 reads (`DEFAULT_READS_BEFORE_NUDGE`)
  /** How the model policy hands a run between models, where the surface's session has a say (routed-around models, strict failover). Absent ⇒ the policy's defaults. */
  modelOptions?: Pick<RunPolicyOptions, 'strictPin' | 'pinReleasable' | 'lockAfterFirstSuccess' | 'preferProvenFailover' | 'strictFailover' | 'excludeModels' | 'startPhase' | 'phaseModels'>;
  /**
   * How the run's model hand-off starts (additive, optional): whether `pinnedModel` is an explicit
   * pin (asked strictly) or a soft seed, the delegated role the phase rule reads, and the per-phase
   * models. Absent ⇒ a soft pin on a coding run, exactly as before.
   */
  /**
   * What a stall that has nothing left to try does: `finish` ends the run with what it said and the notice (whatever it
   * committed still ships; a surface that lands runs wants this), `fail` stops it unfinished, `note` records the notice in the
   * conversation and stops it, `settle` settles the run on what the model said, shaped as any accepted answer is, and leaves
   * the notice to the `stall.recovered` event (a conversation that shows the model's own reply and the reason beside it).
   * Default `fail`.
   */
  stallExhausted?: "finish" | "fail" | "note" | "settle";
  /**
   * The run's conversation outlives it and its session owns the folding (additive; absent => the agent compacts as it always did).
   * Present, the agent runs NO ordinary compaction: it re-packs the context ONLY when a stall fails the run over onto another model,
   * for the incoming model's window, and tells that model it took over. The run can land on ANY window, so its reply reserve follows
   * the model now serving - on-prem's floor within a quarter of that window - and the request names no `maxTokens` unless the window
   * forces one (`replyReserve` / `replyAsk`, policy/compaction/reserve). A provider's overflow is the session's to handle.
   */
  modelHandoff?: true;
  modelStart?: {
    strict?: boolean; delegatedRole?: string; phaseModels?: RunPolicyOptions["phaseModels"];
    /** The run-start model when it is a soft seed rather than `pinnedModel`. */
    model?: string;
    /** Start the hand-off as the plain policy (no lock after first success, no releasable pin) — an addressed reply's. */
    plain?: boolean;
    /** The phase a PLAIN start begins in: a delegated slice or a quick run starts coding, everything else plans. Absent ⇒ the policy's own. */
    startPhase?: RunPolicyOptions["startPhase"];
  };
  /**
   * What the run does with finished work (PRD 48): the project's ship policy (a project setting, read through the API on the
   * VSIX and at dispatch in the cloud) — narrowed for a sub-agent or a chat hold. Descriptive: the host's prompt states it and its publish gate enforces it.
   */
  ship?: ShipPolicy;
}

// ── The ports ─────────────────────────────────────────────────────────────────

/** Where the run's state lives. */
export interface RunStore {
  /** The state to resume from, or nothing for a fresh run. */
  load(): Promise<RunState | undefined> | RunState | undefined;
  /** Persist the state at a step boundary, so a later tick resumes from it. */
  save(state: RunState): Promise<void> | void;
  /**
   * `false`: the store keeps nothing it is handed. Its `save` discards the state and nothing reads it back, because the host holds
   * the run's state through the returned outcome. A settle that does NOT end the run (a yield, a pause, a resumable exception)
   * then takes no checkpoint and makes no save, so it records no `store_save` span, and the run stays in ONE kernel loop (`openRun`).
   * The terminal settle saves as on every store. Absent ⇒ durable: the run stops after every step, and every settle hands the store its
   * own checkpoint. Declare it ONLY on a store whose saved states nobody reads, never on one that keeps the last state it was handed.
   */
  durable?: false;
  /** The run-end write-back: the consolidated memory the run produced. */
  commitMemory?(consolidated: unknown): Promise<void> | void;
  /**
   * A row joined the transcript, the moment it did (the model's answer, a tool result, a nudge, a steer). A surface whose
   * conversation outlives the run keeps its own log from these: unlike the transcript, which compaction rewrites, the log is
   * append-only. Rows the compaction wrote are not announced.
   */
  appended?(row: RunMessage): void;
  /**
   * Whether an exception a port threw is a RESUMABLE interruption (a platform eviction the host re-arms the run after)
   * rather than the run's failure. Absent ⇒ never: the run fails terminal with its row, `run.finished` and code map. A
   * resumable one writes nothing terminal and the failed outcome carries it as `cause` for the host to re-throw.
   */
  isResumable?(err: unknown): boolean;
}

// The uniform outcome row (§8.2) lives with the telemetry that builds it.
export type { RunOutcomeRow } from "./telemetry/rowType.js";
import type { RunOutcomeRow } from "./telemetry/rowType.js";

/** Where the run's events go: the live trace, the timeline, the relay frames. */
export interface EventSink {
  /** Workflow measurements are separate from semantic RunEvents, preserving cross-adapter trace parity. */
  workflow?(metric: import("./telemetry/workflowMetrics.js").WorkflowMetric): Promise<void> | void;
  emit(event: RunEvent, meta?: { durationMs?: number }): Promise<void> | void;
  /** The run's outcome row, written once at the end. */
  outcome?(row: RunOutcomeRow): Promise<void> | void;
}

/** Why an approval was not granted: a person said no, nobody answered in time, the run was stopped while it waited, or no approver could be reached at all. Absent means declined. */
export type ApprovalRefusal = 'declined' | 'timed_out' | 'stopped' | 'unreachable';

/** What a human said, or that the run is waiting for one. */
export type HumanAnswer =
  | { kind: 'answered'; answer: string; approved?: boolean; refusal?: ApprovalRefusal }  // approved: the STRUCTURED decision of an approval (never read from the answer text); refusal: why it was not granted
  | { kind: 'paused'; approvalId?: string };  // approvalId: the record the surface parked the run on, when it created one

/** How people are reached: the tool-confirm gate, the approval bar, the relay ask. */
export interface HumanChannel {
  /** Ask a question. `paused` parks the run until the answer arrives. */
  ask(question: string, options?: readonly string[]): Promise<HumanAnswer>;
  /** Approve a gate. Optional: a surface with no approvals omits it. */
  approve?(gate: PolicyGate, call?: { tool: string; args: Record<string, unknown>; reason?: string; approvalId?: string }): Promise<HumanAnswer>;
}

/** One steered message, as a port that knows more than its text hands it over. */
export interface SteerInput {
  text: string;
  /** The person's own words — it interrupts the step in flight (§6.3, E10). */
  interrupt?: boolean;
  /** Attachments the message carried, as data. */
  attachments?: unknown;
  /** The pictures the message carried, as the parts of the row it becomes. */
  parts?: RunPart[];
}

/** What the user steered in since the last step. */
export interface SteeringSource {
  /** The messages since the last drain. Empty when nothing was steered. `env.step` is the kernel's step the drain serves (a surface that numbers what it records by step reads it). */
  drain(env?: { step: number }): Array<string | SteerInput> | Promise<Array<string | SteerInput>>;
  /** True while an interrupting message waits. Absent ⇒ steers only land between steps. */
  hasInterrupt?(): boolean;
  /**
   * Messages the person queued to be taken only once the run would otherwise stop (additive). The run continues on them instead of
   * finishing, each as a user turn. Absent or empty ⇒ the run finishes.
   */
  followUp?(): Array<string | SteerInput> | Promise<Array<string | SteerInput>>;
  /** Be told the moment an interrupting message arrives; returns the unsubscribe. */
  onInterrupt?(listener: () => void): () => void;
}

/** The context pack, built once before turn 1 with NO model call (§6.10). */
export interface ContextSource {
  /** The host supplies the gate and approval UI. Explicit false disables the opening shortcuts for model-only sessions. */
  prefetch?: false | ((request: string, hooks: {
    signal?: AbortSignal;
    adopt(candidate: { result: { text: string } }): Promise<boolean>;
  }) => Promise<{ tail: readonly string[] } | null>);
  /** Recall already rendered by the host. Never add these lines to the prompt twice. */
  recalledTexts?: readonly string[];
  /** Tokens left for pack recall after the host's own prompt memory, bounded by RECALL_TOKEN_BUDGET. */
  recallBudgetTokens?: number;
  /**
   * The tenant's BFKP knowledge, the ONE way knowledge reaches `ContextPack.recall` (OWN-G010,
   * `policy/context/recallSource.ts`). Absent ⇒ the pack carries the memory capability's recall alone.
   */
  recall?: RecallSource;
  pack(task: RunTask): Promise<ContextPack> | ContextPack;
  /**
   * Sections the surface adds to EVERY turn's volatile tail, rebuilt per request and never
   * persisted (the cloud's evolving affect block). Absent ⇒ the tail carries the pack and
   * the brief only.
   */
  turnSections?(): readonly string[];
}

/**
 * Tools the surface runs itself, beside the registry's (the cloud's curated platform tools,
 * an addressed reply's chat-scoped set). The agent advertises `schemas`, and dispatches a call
 * whose name `handles` to `dispatch` — the surface owns what the tool does, the agent owns
 * when it may be called (the same gates, caps and coverage as every other tool).
 */
export interface ToolExtension {
  /** The tools to advertise. */
  schemas(): readonly ToolSchema[];
  /** Whether this extension runs `name`. */
  handles(name: string): boolean;
  /** Run the call. A thrown error is the tool's failure, never the run's. */
  dispatch(name: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<{ data: unknown; isError?: boolean; control?: { kind: 'finish'; summary: string } }>;
  /**
   * A turn whose calls end the run before any of them dispatches (an addressed reply's `ask_user`): the output to
   * settle with, or nothing to let the calls run. `content` is what the turn said.
   */
  terminalTurn?(turn: { content: string }, calls: ReadonlyArray<{ name: string; args: Record<string, unknown>; malformed: boolean }>): string | undefined;
  /**
   * The model asked for these calls: told ONCE per turn with all of them, synchronously, before any is approved, gated or dispatched
   * (a spawn claims its writer here, so a reviewer asked in the same batch cannot be approved past it). Observation only.
   * Each call carries the model's `tool_call` id: a claim is keyed by it, so it survives a gate or directive rewriting the arguments.
   * The kernel stable-orders the batch first (`orderSpawnCalls`: writer spawns before review spawns), so `calls` is the dispatch order.
   * A hook that throws is traced (`run.extension_hook_failed`) and never breaks the turn.
   */
  requested?(calls: ReadonlyArray<{ id: string; name: string; args: Record<string, unknown> }>): void;
  /**
   * The call is about to be dispatched (its approval and gates passed): the one call the surface's `run` hears next. The tool that
   * took a claim at `requested` is matched to it by this id.
   */
  dispatching?(call: { id: string; name: string; args: Record<string, unknown> }): void;
  /**
   * The step's tool calls are over - every one ran, or was skipped (a refusal, a governance block, a Stop mid-batch, a terminal turn,
   * a parked approval) or the run failed: whatever `requested` claimed for these calls and no running call took is settled. Settled once
   * per call - early for a call answered without dispatch, otherwise at the step's end (or at run end for a held call); idempotent for
   * a surface that settles a claim twice.
   */
  settled?(calls: ReadonlyArray<{ id: string; name: string }>): void;
  /** Shape the result of a tool the REGISTRY ran (the surface saves a snapshot the model reads a summary of). Absent ⇒ as-is. */
  shape?(name: string, data: unknown): Promise<unknown> | unknown;
  /**
   * The surface's own word on a tool of this extension that the shared catalog does not classify (additive): `{ mutates: false }` for a
   * read. A governance class gate judges the call by the catalog, then by this, then as a mutation (fail closed).
   */
  declared?(name: string): DeclaredToolEffect | undefined;
}

/**
 * What a refused approval-gated call is remembered by, ACROSS the attempts of one run. `RunState.refusedCalls` lives and dies with one attempt's
 * state; a host that re-attempts a run (a profile rotation, a compaction retry) hands every attempt the same one of these, so the approver is not
 * asked again for a call it already refused.
 */
export interface RunRefusals {
  recall(key: string): string | undefined;
  remember(key: string, message: string): void;
}

export interface RunPorts {
  refusals?: RunRefusals;          // an approval refused earlier in the SAME run, across attempts (see {@link RunRefusals})
  model: ModelTransport;           // complete(request, signal) → completion
  /** Registry capabilities, or omitted when a closed native catalog runs the tools itself. */
  capabilities?: CapabilityProvider;
  store: RunStore;                 // load/save RunState; commitMemory(consolidated)
  events: EventSink;               // typed RunEvent stream + the uniform outcome row (§8.2)
  human: HumanChannel;             // ask(question, options) | approve(gate) → answer | 'paused'
  steering?: SteeringSource;       // drain(): user messages since the last step
  context: ContextSource;          // pack(task) → ContextPack, built once before turn 1 with NO model call (§6.10)
  platform?: PlatformTools;        // the surface's own tools as a capability provider on this run (canvas board tools)
  delivery?: DeliveryLedger;       // what the task still owes when a turn ends in prose — the stall ladder's rungs
  extensions?: ToolExtension;      // tools the surface runs itself beside the registry's (the platform tools)
  tools?: readonly ToolDefinition[]; // registry tools only THIS entry point has (skill authoring, delegation)
  spend?: SpendMeter;              // the run's spend, when a surface shares one across runs (a sub-agent accrues into its owner's cap); absent ⇒ the run keeps its own
  attach?(run: RunView): void;     // called once, before turn 1: the live run a surface may read the model policy from
}

/** The live run, handed to the surface once (`RunPorts.attach`): the one place it reads the model policy and advances it. */
export interface RunView {
  /** The model hand-off policy's state as it stands NOW. */
  policy(): RunPolicyState;
  /** Report an event to the model hand-off policy; the new state is the run's. */
  report(event: RunPolicyEvent): RunPolicyState;
  /**
   * What the model policy asks of the transport for a call the surface makes ITSELF (a retry inside a turn, a closing answer): the role, the model
   * (absent after a released pin), strictness and the models routed around. The model policy's own `turnRouting`, so a surface never re-picks.
   */
  ask(hasTools: boolean): TurnRequest;
}

// ── The context pack ──────────────────────────────────────────────────────────

/** Volatile per-run context. It goes in the turn-context block, never in the cached prefix. */
export interface ContextPack {
  focus: Array<{ path: string; outline?: Array<{ heading: string; line: number }>; content?: string }>; // named files: whole when under the read cap, else outline
  chat?: { tickets: unknown[]; runs: unknown[] };   // what gatherChatDiagnostics reads
  repos?: Array<{ repo: string; branch: string; dirty: string[] }>;
  facts: Array<{ key: string; content: string }>;   // codemap:<area> facts for the areas the focus files name
  recall: string[];                                  // Evermind recall, queried with prompt + focus-file terms
  /** A deterministic answer found before any model call (a PreFetch tool reply): the run settles on it, and no model is asked. */
  answer?: string;
  /** Stored on the pack so a resumed tick never repeats a gate action. */
  prefetch?: { answer?: string; tail: readonly string[] };
}

// ── The outcome ───────────────────────────────────────────────────────────────

/** The `failed` reason of a run that was stopped (Stop, an abort, or a steered stop command). */
export const RUN_CANCELLED_REASON = "cancelled";

export type RunOutcomeKind = 'finished' | 'paused' | 'yielded' | 'failed';

export type { RunBlockerReport } from "./policy/guards/forced/blocker.js";

/** The terminal settle's OWN trace and efficiency report (computed once, at settle): every host delivers this object as it is. */
type SettledEvidence = { evidence?: import("./telemetry/runTrace.js").RunTraceEvidence };

export type RunOutcome =
  | ({ kind: 'finished'; output: string; state: RunState } & SettledEvidence)
  | { kind: 'paused'; question: string; approvalId: string; state: RunState }
  | { kind: 'yielded'; state: RunState }          // maxSteps reached; resume later
  | ({ kind: 'failed'; reason: string; state: RunState; cause?: unknown; exhausted?: boolean; failureStreak?: number; blocker?: RunBlockerReport } & SettledEvidence);  // cause: a non-transport exception the surface may need to re-throw; exhausted: a budget or breaker ended it; failureStreak: the failed calls in a row that tripped the breaker
