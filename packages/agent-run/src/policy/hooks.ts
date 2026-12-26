/**
 * policy/hooks — THE contract between the agent and its policy modules.
 *
 * PRD 35 §3.2: the agent owns the policy; an adapter supplies PORTS and nothing else.
 * Each policy module (WS2a–g) owns one folder under `policy/` and exposes ONE hook,
 * and the composition in `runAgent.ts` calls that hook. Every hook is a NO-OP until
 * its workstream lands, so the agent runs today exactly as it did before, and each
 * WS2 module replaces its stub with the ported behaviour and its unchanged tests.
 *
 * The hooks are deliberately PORTS, not policy code: a hook receives the run's
 * context and returns a DECISION or a state change. Nothing here knows how to read
 * a file, call a model or write to a store — that is the surface's job, and the
 * agent's job is to ask.
 *
 * No `node:*` imports, no DOM: this file is compiled into the Worker, the browser
 * and Node.
 */

import type { ToolSchema } from "@builderforce/agent-tools";
import type { HumanAnswer, ModelCompletion, ModelSampling, RunEvent, RunMessage, RunPolicy, RunPorts, RunState, RunTask, TurnSize } from "../contract.js";
import type { TransportFailure, TurnInterruption } from "../surface.js";
import type { ForcedTurnResult } from "./guards/forced/types.js";
import type { CacheServedStreak } from "./tools/cacheServedStreak.js";

/**
 * A model call a policy makes on the run's behalf (the compaction summary) is PAID like a turn: held at `size` against the run's cap
 * and the shared ledger first (waiting, or refused, as a turn is), then charged from its usage. `call` receives the `max_tokens`
 * the hold was priced for (the policy's own, or a shorter one the ledger granted) and must send exactly that. `null`: the hold was
 * refused for good (or the run was cancelled) and NO call was made: the policy falls back to what needs no model.
 */
export type PaidCall = <T extends ModelCompletion>(size: TurnSize, call: (maxOutputTokens: number | undefined) => Promise<T>) => Promise<T | null>;

/** What every policy hook sees: the run, its policy, its state and its ports. */
export interface PolicyContext {
  /** Pays for a model call the hook makes (see {@link PaidCall}); present when the kernel runs the hook. A hook run without it makes its call unpaid, as before. */
  paid?: PaidCall;
  /** The task the run was given. */
  task: RunTask;
  /** The policy the run was given. `entryPoint` is a telemetry label only. */
  policy: RunPolicy;
  /** The run's state, as it stands. A hook MAY mutate its slices. */
  state: RunState;
  /** The run's ports. A hook reads them; it never replaces them. */
  ports: RunPorts;
  /** The absolute step, across resumes. */
  step: number;
  /** The turn within this invocation. */
  turn: number;
  /** The transcript so far, in the agent's own row shape. */
  messages: readonly RunMessage[];
  /** The tool schemas the surface can run, before the tools policy narrows them. */
  tools: readonly ToolSchema[];
  /** A final turn (A3's, the forced finish, a surface's own, the closing synthesis of a tool run): it advertises no tools, yet it is the run's own turn — its role and model are the run's, not `chat`'s (`turnModel.ts`). */
  finalTurn?: true;
  /**
   * The run is FINISHING (the guards decided a finish turn, `GuardsHook.isFinishing`): its report is never sent back by a delivery
   * rung, and the surface is told what that skipped (`DeliveryLedger.finalAccepted`).
   */
  finishing?: true;
  /** The turn's assistant content, when the hook runs after the model answered. */
  content?: string;
  /** The turn's text as the surface's stall judgement reads it (`DeliveryLedger.judged`); absent ⇒ {@link content}. */
  judged?: string;
  /** The turn's tool calls, when the hook runs around them. */
  toolCalls?: readonly PolicyToolCall[];
  /** The cancellation signal, when the caller supplied one. */
  signal?: AbortSignal;
  /** How the turn that just ended was served, when the hook runs after the model answered. */
  served?: { model?: string; interruption?: TurnInterruption };
}

/** One tool call, as the policy sees it. */
export interface PolicyToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

// ── The hooks ────────────────────────────────────────────────────────────────

/** WS2a — compaction with reserve tokens. */
export interface CompactionHook {
  /**
   * Compact the transcript when it outgrows the budget. Returns the compacted
   * messages and what it dropped, or nothing to leave the transcript alone.
   */
  compact(ctx: PolicyContext): Promise<CompactionResult | void> | CompactionResult | void;
}

/** What a compaction did. */
export interface CompactionResult {
  /** The input budget cannot fit the protected rows. The original transcript remains available. */
  budgetExceeded?: { limitTokens: number; estimatedTokens: number };
  /** The compacted transcript. */
  messages: RunMessage[];
  /** How many messages were dropped. */
  dropped: number;
  /** The only change is the row that tells the incoming model it took over (a model hand-off that dropped nothing): the context did not shrink, so the run does not count it as a compaction. */
  noteOnly?: true;
  /** The fold is one an earlier turn already made, handed to this turn again (a surface that rebuilds its working set from a memo each turn): the transcript is the same, so the run does not count it as a compaction. */
  reused?: true;
  /** The tokens reserved for the answer. */
  reserveTokens?: number;
  /** What the fold cost and saved, for the run's timeline. */
  beforeTokens?: number;
  afterTokens?: number;
  summarized?: boolean;
  masked?: number;
  /** The memory note that stands for the dropped middle, and how many rows it covers (see the `context.compacted` event). */
  note?: string;
  covered?: number;
}

/** WS2b — stall recovery: narration, repetition, forced synthesis, prose ask-lift. */
export interface StallHook {
  /** Judge a turn that ended without a tool call. Returns what to do about it, or nothing to accept it. */
  recover(ctx: PolicyContext): Promise<StallDecision | void> | StallDecision | void;
  /** `recover` for a surface whose delivery ledger answers with a promise. The kernel prefers it when present. */
  recoverAsync?(ctx: PolicyContext): Promise<StallDecision | void>;
  /** Shape the answer `recover` accepted (repetition trim, prose ask-lift). Absent ⇒ the text as-is. */
  settle?(ctx: PolicyContext, text: string): string;
  /** A turn called a tool — it was not a stall, so the re-prompt budget starts full again. */
  acted?(ctx: PolicyContext): void;
  /**
   * The prompt for ONE forced no-tools turn when the run ended without an answer (a
   * budget ran out, a breaker tripped, every turn only called tools). Absent or empty ⇒
   * no synthesis. `why` says what stopped the run, so the prompt can name it (a failure streak).
   */
  synthesis?(ctx: PolicyContext, why?: SynthesisWhy): string | null | void;
}

/** What stopped a run that gets a forced closing turn. */
export interface SynthesisWhy {
  /** The consecutive-failure breaker tripped after this many failed tool calls in a row. */
  failureStreak?: number;
}

/** What a stall decision does: steer, escalate, pause, settle on an answer of its own, or fail the run. */
export type StallAction = "steer" | "escalate" | "pause" | "settle" | "fail";

/** What to do about a stalled turn. */
export interface StallDecision {
  /**
   * Steer the model back on track, hand it to another model, pause the run, `fail` it
   * (the run ends without an answer; `note` says why), or `settle` it: the turn ends the
   * run, and `note` is the answer it ends on.
   */
  action: StallAction;
  /** The note the model reads on the next turn (for `settle`, the answer). */
  note?: string;
  /** The transcript rows to append, in place of the default pair (what the model said, then `note` as a user row). */
  rows?: RunMessage[];
  /** Which model, attempt and stall shape the decision was about, for the run's timeline. */
  detail?: Record<string, unknown>;
}

/** WS2c — steering between steps. */
export interface SteeringHook {
  /** Turn the messages the user steered in into transcript rows. */
  inject(ctx: PolicyContext, steered: readonly string[]): Promise<RunMessage[] | void> | RunMessage[] | void;
}

/** WS2c — asking a human. */
export interface AskHook {
  /** Ask a question and wait for the answer, or park the run. */
  answer(ctx: PolicyContext, question: string, options?: readonly string[]): Promise<HumanAnswer>;
}

/** WS2c — sub-agents. A child is the SAME agent, with its own ports. */
export interface SubagentsHook {
  /**
   * The end-of-run backstop: a run about to settle (or ask a human) without starting the
   * sub-agents it was asked for gets this note instead. Null when settling is right.
   */
  backstop(ctx: PolicyContext): string | null;
  /**
   * The EARLY nudge (WS8c): after a dispatched call, the replacement result that carries
   * "stop reading and delegate" on the read that reached `readsBeforeNudge`. Nothing ⇒
   * the result stands.
   */
  nudge(ctx: PolicyContext, call: PolicyToolCall, result: unknown): { data: unknown } | void;
}

/** WS2d — the finish gates: placeholder, no-deliverable, CI, review verdict, sign-off. */
export interface FinishHook {
  /**
   * Judge a finish. Returns a block reason to REFUSE it (the model sees the reason
   * and keeps going) or null to accept it.
   */
  gate(ctx: PolicyContext): Promise<string | null> | string | null;
  /**
   * Judge a PROSE answer (a turn that settled without the `finish` tool). Only the gates
   * that hold every settle apply — the sign-off a reviewer owes; a prose reply is not
   * held to a deliverable. Returns the block reason, or null to let it settle.
   */
  settleBlock(ctx: PolicyContext): string | null;
  /** Unresolved assigned work still owed by this run when it settles. */
  unfinishedWork(state: RunState): string | null;
  /**
   * The block on ANY end of a run while sub-agents the run started are still working — their
   * reports would strand. Null when none is live or the surface has no delegation.
   */
  liveChildren?(ctx: PolicyContext): Promise<string | null>;
  /**
   * The block on ANY end of a run while work the run owns (its linked tickets) is still open — the model reads it and goes on
   * executing. Null when nothing is owed or the surface binds no port.
   */
  openWork?(ctx: PolicyContext): Promise<string | null>;
}

/** WS2d — the in-run guards: progress (A3), cascade (D1), post-edit check (D7), parallel reads (D8). */
export interface GuardsHook {
  /** Before a call dispatches. A hook may skip it. Absent ⇒ every call dispatches. */
  beforeDispatch?(ctx: PolicyContext, call: PolicyToolCall): Promise<GuardDecision | void> | GuardDecision | void;
  /**
   * After a call returned. Returns the replacement result when a guard has something the
   * model must read on it (D7's post-edit note), or nothing to let the result stand.
   */
  observe(ctx: PolicyContext, call: PolicyToolCall, result: unknown, isError?: boolean): Promise<{ data: unknown } | void> | { data: unknown } | void;
  /** The turn's calls all ran; `content` is what the turn said (A3's readiness claims, WS8p). */
  endTurn?(ctx: PolicyContext, content: string): Promise<void> | void;
  /**
   * A surface that binds the forced-turn ladder (`GuardPorts.progress.turns`) asks it once per step, BEFORE its tools are
   * selected: the plan budget, the change budget, a circling run and A3's due escalation or finish decide a turn that offers a
   * narrower set of tools with a call required and a brief. `select` is the tools policy's selection; the answer's `selected`
   * is what it chose (the hand-off tool left out once planning closed), `menu` the forced turn. Nothing ⇒ no ladder is bound.
   */
  forcedTurn?(ctx: PolicyContext, env: { select(): Promise<readonly ToolSchema[]>; cache: CacheServedStreak }): Promise<ForcedTurnResult | void>;
  /** The run is FINISHING (a finish turn was decided): sticky; no delivery rung sends its report back for more work. */
  isFinishing?(ctx: PolicyContext): boolean;
  /**
   * Before a turn's menu is built: true when this turn must offer NO tools — A3's `finish`
   * (the run's change is made and verified), so the model writes its final report and the
   * run ends. A peek: it stays owed until {@link finalTurnDone}. Absent ⇒ never.
   */
  finalTurn?(ctx: PolicyContext): boolean;
  /** The final turn {@link finalTurn} asked for was answered: the finish is spent. */
  finalTurnDone?(ctx: PolicyContext): void;
  /** D8: whether a call only reads, so a run of them may dispatch together. Absent ⇒ sequential. */
  isReadOnly?(ctx: PolicyContext, name: string): boolean;
  /** D1 + D2: the model state a FRESH run starts in (weak-first unless the router says skip). Nothing ⇒ unchanged. */
  seed?(ctx: PolicyContext): Promise<RunState["model"] | void> | RunState["model"] | void;
  /** D1: the reasoning levers for this turn, raised while a unit is escalated. */
  reasoning?(ctx: PolicyContext): { thinkLevel?: string } | undefined;
  /** D1: fold a finish attempt's gate verdict into the cascade; returns the block the kernel reads. */
  finish?(ctx: PolicyContext, verdict: { block: string | null; reason?: string }): Promise<string | null> | string | null;
}

/** A control signal a skipped call carries — `ask_human` parks the run on a person. */
export interface GuardControl {
  kind: "ask_human";
  approvalId?: string;
  question: string;
  /** The answers the person is offered. */
  options?: readonly string[];
  /** The surface already parked the run on a person (an approver answered 'paused'): park it, never ask again. */
  parked?: true;
}

/** What a guard decided about a call. */
export interface GuardDecision {
  /** Skip the call and push this result instead; a `control` parks the run on a person. */
  skip?: { data: unknown; isError?: boolean; control?: GuardControl };
}

/** WS2d — the run-end verify: the declared checks, or the branch's CI. */
export interface VerifyHook {
  /** Verify the run's work. Returns the verdict, or nothing when there is nothing to verify. */
  verify(ctx: PolicyContext): Promise<VerifyResult | void> | VerifyResult | void;
  observe?(ctx: PolicyContext, call: PolicyToolCall, result: unknown, meta: RunMessage["meta"], succeeded: boolean): void;
  recorded?(ctx: PolicyContext): boolean | undefined;
}

/** What a verify found. */
export interface VerifyResult {
  /** Whether verification actually executed. A skip can allow finish without a passing verdict. */
  ran?: boolean;
  ok: boolean;
  note?: string;
}

/** WS2e — the run's memory: the per-turn brief and the run-end consolidation. */
export interface MemoryHook {
  /** The brief for this turn, or null when there is nothing worth saying. */
  brief(ctx: PolicyContext): Promise<string | null> | string | null;
  /** Record one dispatched call into the run's memory (the brief and the map are built from it). */
  observe?(ctx: PolicyContext, call: PolicyToolCall, result: unknown, isError?: boolean): Promise<void> | void;
  /** The consolidated memory the run produced, written back through `store.commitMemory`. */
  consolidate(ctx: PolicyContext, opts?: { learn?: boolean }): Promise<unknown> | unknown;
}

/** WS2e — the context pack's recall. */
export interface ContextHook {
  /** Composed by openRun for fresh runs, after recall and before model preflight. */
  prefetch?: typeof import("./context/openingAnswer.js").prefetchContext;
  openingAnswer?: typeof import("./context/openingAnswer.js").openingAnswer;
  /** The task-only greeting check, asked BEFORE the context pack is built: an answer here skips the pack and its recall. */
  openingGreeting?: typeof import("./context/openingAnswer.js").greetingAnswer;
  /**
   * The recall lines the run should carry, queried with the prompt and the focus terms.
   * Runs once, before turn 1; `ctx.ports.context.pack` answers the pack already built.
   */
  recall(ctx: PolicyContext): Promise<readonly string[] | void> | readonly string[] | void;
}

/** WS2f — the tool catalog: one strategy, a capability gate, pinning, scope and read coverage. */
export interface ToolsHook {
  /** Narrow the schemas the surface can run to the ones this run may call. */
  select(ctx: PolicyContext, tools: readonly ToolSchema[]): Promise<readonly ToolSchema[] | void> | readonly ToolSchema[] | void;
  /** Before a call dispatches: a read whose lines were already SERVED is answered without the disk. */
  beforeDispatch?(ctx: PolicyContext, call: PolicyToolCall): { data: unknown } | void;
  /**
   * A META tool (`tool_search`, `update_task_state`) the policy answers itself — the surface has no such tool. Unlike a
   * covered read it IS a call: the kernel tallies it, traces it and lets memory observe it; only the dispatch is skipped.
   */
  meta?(ctx: PolicyContext, call: PolicyToolCall): { data: unknown } | void;
  /**
   * The governance gates (`RunPolicy.approvalGates`) against one call: a `block` refuses it
   * (the model reads the refusal), a `require-approval` asks the human channel — answered in
   * run it proceeds, parked it returns the control that parks the run. Nothing ⇒ the call is allowed.
   */
  gate?(ctx: PolicyContext, call: PolicyToolCall): Promise<{ data: unknown; isError: true; control?: GuardControl } | void> | { data: unknown; isError: true; control?: GuardControl } | void;
  /** After a call returned: record what the model was served (or what a write invalidated). */
  observe?(ctx: PolicyContext, call: PolicyToolCall, result: unknown, isError: boolean): void;
}

/** WS2g — the model policy: the role ladder, the cascade, the learned routing, the pins. */
export interface ModelHook {
  /**
   * The model this turn asks for, and the cap on its answer.
   *
   * A decision WITHOUT `model` (a module that returns only `{ maxTokens }`) asks for the
   * transport's own choice and RELEASES the run's pin; the pin (`RunPolicy.pinnedModel`) is
   * consulted only when the module returns nothing at all.
   */
  resolve(ctx: PolicyContext): Promise<ModelDecision | void> | ModelDecision | void;
  /**
   * What the turn asks of the transport beyond the model: the role it is asked as, the run
   * phase, whether the model is a hard pin and the models already broken this run (the turn's sampling rides the decision,
   * `ModelDecision.sampling`, decided once per turn). A transport reads them off the request and decides none.
   */
  turnFields?(ctx: PolicyContext, decision?: ModelDecision | void): { role: string; phase: string; strict?: boolean; excludeModels?: string[]; toolChoice?: "required" };
  /** Before turn 1: the BYO preflight, as the `model.preflight` event the run emits. */
  preflight?(ctx: PolicyContext): Promise<Extract<RunEvent, { kind: "model.preflight" }>> | Extract<RunEvent, { kind: "model.preflight" }>;
  /**
   * After a turn: an `llm.model_downgrade` event when the turn was answered by another
   * model than the run expected (a pin failed over, or an auto-routed turn landed on a
   * degraded model). Nothing when the answer is the expected one.
   */
  downgrade?(ctx: PolicyContext, requested: string | undefined, served: string | undefined): Extract<RunEvent, { kind: "llm.model_downgrade" }> | void;
  /**
   * The transport failed in a way it classified as the provider's (a dropped or silent
   * stream, a reset, an HTTP status). The policy routes around it — a model that already
   * acted takes over, or the gateway's pool is asked again with the broken one left out —
   * or decides the turn is lost. `retry` re-asks now; `note` is what the model reads.
   */
  recoverFailure?(ctx: PolicyContext, failure: TransportFailure, failedModel: string | undefined, message: string): FailureRoute;
}

/** What the model policy decided about a provider failure. */
export type FailureRoute = { kind: "retry"; note?: string } | { kind: "fail" };

/** What the model policy decided. */
export interface ModelDecision {
  /** The model to ask for. */
  model?: string;
  /** The hard cap on this turn's answer, in tokens. */
  maxTokens?: number;
  /** The role the turn asks for. */
  role?: string;
  /** Whether `model` is a strict pin. */
  strict?: boolean;
  /** Models this run routes around. */
  excludeModels?: readonly string[];
  /** How the turn samples: the one role table's row for `role`, under the run's override (`policy/model/sampling.ts`). */
  sampling?: ModelSampling;
}

/** Every hook, in one object. The composition passes this whole object around. */
export interface PolicyHooks {
  compaction: CompactionHook;
  stall: StallHook;
  steering: SteeringHook;
  ask: AskHook;
  subagents: SubagentsHook;
  finish: FinishHook;
  guards: GuardsHook;
  verify: VerifyHook;
  memory: MemoryHook;
  context: ContextHook;
  tools: ToolsHook;
  model: ModelHook;
}
