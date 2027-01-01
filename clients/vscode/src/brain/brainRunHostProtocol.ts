/**
 * The host↔panel wire for host-owned runs (see `brainRunHost.ts`): what the webview posts
 * to start a run, and what the host relays back — the snapshot deltas, tool announcements,
 * settles, and a chat's live sub-agents.
 */

import {
  getRunSnapshot,
  type BrainMessage,
  type BrainRunOpening,
  type BrainRunSnapshot,
  type BrainTraceEvent,
  type ChatCompletionMessage,
  type ChatMode,
  type ContentPart,
  type ModelFallbackSurface,
  type ReasoningIntent,
} from "@seanhogg/builderforce-brain-embedded";
import type { PredictedCard } from "../runDelta/runDeltaPredictions";
import type { ChildView } from "../child/childRuns";
import type { InterruptedRunView } from "../run/interruptedRunTypes";
import { listDelta, sentOf, type SentList } from "../sync/listDelta";
import { withAutoPauseReason, type PendingConfirmWithReason } from "../run/autoPauseReason";

/** The host's answer to "why does this run's paused call still ask in Auto?": its reason, or undefined when it does not (or Auto is off). */
export type AutoPauseOf = (runKey: number, pending: { name: string; args: unknown }) => string | undefined;

/** The serializable half of a `BrainRunRequest`, as the webview posts it. */
export interface WebviewRunStart {
  chatId: number;
  audit?: { auditId: string; runId: string };
  systemPrompt: string;
  /** The surface's half of the run's opening prompt, as DATA (persona, project, editor context, composer switches, limbic text); the host adds gates, rules and the workspace map. See `BrainRunRequest.opening`. */
  opening?: BrainRunOpening;
  model?: string;
  modelStrict?: boolean;
  routingMode?: "auto" | "byo_pool";
  /** The agent persona's own model, as DATA: the HOST decides whether it applies (`modelState.resolveEffectiveModelChoice`); `model` / `modelStrict` are the raw pick. */
  personaModel?: string;
  maxTokens?: number;
  reasoning?: ReasoningIntent;
  seed?: ChatCompletionMessage[];
  /** Earlier turns' tool work, as a system-prompt block — see `BrainRunRequest.priorResearch`. */
  priorResearch?: string | null;
  userTurn?: string | ContentPart[];
  /** What the person attached to this turn (the native chat's inlined `#file` / `#selection` references): the run's turn-context block, never part of `userTurn` (the persisted row, routing and PreFetch read the person's own words). */
  turnContext?: string;
  /** The persisted ids behind `seed` and `userTurn` — see `BrainRunRequest.seedIds`. */
  seedIds?: number[];
  /** The persisted ids of user rows the person did not write (a Resume continuation) — see `BrainRunRequest.injectedTurnIds`. */
  injectedTurnIds?: number[];
  userTurnMessageId?: number;
  projectId?: number | null;
  chatMode?: ChatMode;
  /** The panel's Auto-mode switch at start; `setAutoApprove` follows it live. */
  autoApprove: boolean;
  /** Whether this chat's project memory is switched on (recall + learn). */
  evermind: boolean;
  /** False for an owner this host must not wake with a child's report (the native chat participant: its turn belongs to the editor's chat view). */
  wakeable?: boolean;
  /** The picker's model surface, so the stall failover keeps ONE ordering function. */
  modelSurface?: ModelFallbackSurface | null;
  /** Set when the composer routed this turn to a local ACP agent (`LocalAgentOption.id`: Claude Code, Codex, ...) instead of the Brain loop; the host runs it through that agent (`agents/localAgentWebviewRun.ts`). */
  localAgent?: string;
}

/** One relayed change of a run — the snapshot, plus only the trace events, appended
 *  messages and streamed text not yet sent (`listDelta.ts`). */
export interface RunSyncMessage {
  type: "run.sync";
  chatId: number;
  snapshot: Omit<BrainRunSnapshot, "trace" | "workflow" | "streamingText" | "appended" | "pendingConfirm"> & {
    /** The store's pending confirm, with the host's reason when it still asks in Auto (`run/autoPauseReason.ts`). */
    pendingConfirm: PendingConfirmWithReason | null;
    /** A DELTA, like `trace`: the messages after `appendedFrom` (all of them when 0). */
    appended: BrainMessage[];
  };
  appendedDrop: number;
  appendedFrom: number;
  /** Events the sink drops from the head of its trace — the store trimmed its bound. */
  traceDrop: number;
  /** How many of the sink's events (after the drop) the delta continues from; 0 with a
   *  full trace when the sink must resync. */
  traceFrom: number;
  trace: BrainTraceEvent[];
  /** The run key's workflow stage spans (`runWorkflow.ts`), a DELTA exactly like `trace`: the panel's diagnostics copy reads them. */
  workflowDrop: number;
  workflowFrom: number;
  workflow: BrainTraceEvent[];
  /** Offset the streamed text continues from; 0 with the whole text when the sink must resync. */
  textFrom: number;
  text: string;
}

export interface RunToolMessage {
  type: "run.tool";
  chatId: number;
  name: string;
  mutating: boolean;
  remote: boolean;
  ok: boolean;
  /** The call in words ("edit src/app.ts") for a surface that renders a line per tool (the native chat). */
  label?: string;
  /** The file a MUTATING call wrote (its `path` argument) — the Visualization's "Written by". Absent for calls with no file path. */
  path?: string;
  /** The board objects the call names, so the World stands its agent at one (`placeCalls`). Absent when it names none. */
  objects?: string[];
}

export type RunHostMessage =
  | RunSyncMessage
  | RunToolMessage
  | { type: "run.settled"; chatId: number }
  | { type: "run.failed"; chatId: number; error: string }
  /** How many tools this run's model may call — the diagnostics report's count. */
  | { type: "run.tools"; chatId: number; count: number }
  /** A chat's LIVE sub-agents — each is a run of its own, mirrored by its run key. */
  | { type: "run.children"; chatId: number; children: ChildView[] }
  /** The runs the previous editor session left interrupted and nobody has resumed or dismissed - the run list's "Interrupted" rows (`interruptedRunsView.ts`). Whole list each time. */
  | { type: "run.interrupted"; runs: InterruptedRunView[] }
  /** Hybrid's pick (`from`) failed and the turn was answered with Auto — the panel shows
   *  the one-line notice for this chat. `reason` is WHY (clamped), shown after the line. */
  | { type: "run.modelFallback"; chatId: number; from: string; reason?: string; to?: string; code?: "PIN_REMAPPED" | "FAILED_OVER" }
  /**
   * A run's delta card (PRD 41 §C11.1, §C14; the contract's `RunDeltaCardPayload`). `pending` is posted as soon as the
   * delta starts computing, one per run; each computed delta for one repository replaces it once stored
   * (`runDelta/finalizeRunDelta.ts`), and a computation that ends with none posts `failed` (`runDelta/runDeltaProgress.ts`).
   * `at` is the reply the run produced, where the card sits. A computed card: `repo` is the change set's repository identity
   * (its remote URL, else its root path); `root` the repository's absolute local root, where a card path opens; `overrides`
   * the ignored `.builderforce/delta.json` entries (redacted); `blocked` the rules that held this autonomous run at its
   * finalize gate (§12.5), `released` once the person released it. The panel holding `chatId` shows the card;
   * `run-delta/get` answers the same payloads for a reopened chat. `predicted`: the card's predictions to show (PRD 41 §D11,
   * `ok` and non-zero only; `runDelta/runDeltaPredictions.ts`), advisory and never a verdict.
   */
  | ({ type: "run-delta/card" } & PredictedCard);

/** A webview panel watching the runs — anything that can be posted to. */
export interface RunSink {
  post(message: RunHostMessage): void;
}

/** Per-sink bookkeeping for the deltas: what was last sent for each chat — the trace's
 *  {@link SentList} at the top level, the appended messages' beside it. */
export interface SinkEntry {
  sink: RunSink;
  sent: Map<number, SentList<BrainTraceEvent> & { text?: string; appended?: SentList<BrainMessage>; workflow?: SentList<BrainTraceEvent> }>;
}

/**
 * The relay message for one chat, to one sink. The trace and the appended messages are
 * shipped as DELTAS (`listDelta.ts`): the store appends in place and trims from the head
 * only past its bound, so a frame carries the trim and the new items — never the whole
 * bounded list again unless the sink is new or the list was replaced.
 *
 * The streamed text is a delta too: a reply only grows within a turn, and resending all
 * of it on every frame made a long reply O(n²) bytes through the host. It continues from
 * what was sent when the text still starts with it; a new turn (the text reset) resends.
 */
export function syncMessageFor(entry: SinkEntry, chatId: number, autoPauseOf?: AutoPauseOf): RunSyncMessage {
  const snapshot = getRunSnapshot(chatId);
  const last = entry.sent.get(chatId);
  const trace = listDelta(snapshot.trace, last);
  const appended = listDelta(snapshot.appended, last?.appended);
  // The spans grow and trim like the trace (`pushWorkflowSpan`), so the same list delta carries them.
  const spans = snapshot.workflow ?? [];
  const workflow = listDelta(spans, last?.workflow);
  const text = snapshot.streamingText;
  const textFrom = last?.text !== undefined && text.startsWith(last.text) ? last.text.length : 0;
  entry.sent.set(chatId, { ...sentOf(snapshot.trace), text, appended: sentOf(snapshot.appended), workflow: sentOf(spans) });
  const { trace: _omit, workflow: _spans, streamingText: _text, ...rest } = snapshot;
  return {
    type: "run.sync",
    chatId,
    // The host's reason a paused call still asks in Auto rides ON the pending confirm: the panel's note shows only when it is there.
    snapshot: { ...rest, pendingConfirm: withAutoPauseReason(rest.pendingConfirm, snapshot.pendingConfirm ? autoPauseOf?.(chatId, snapshot.pendingConfirm) : undefined), appended: appended.items },
    appendedDrop: appended.drop,
    appendedFrom: appended.from,
    traceDrop: trace.drop,
    traceFrom: trace.from,
    trace: trace.items,
    workflowDrop: workflow.drop,
    workflowFrom: workflow.from,
    workflow: workflow.items,
    textFrom,
    text: text.slice(textFrom),
  };
}
