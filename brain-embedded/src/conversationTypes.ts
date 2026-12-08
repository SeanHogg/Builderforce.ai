/**
 * The contracts of `useBrainConversation` - what a surface hands it and what it hands back. Types only, split out of the
 * hook so the hook (and each hook it is built from) stays one reason to change.
 */

import type { BrainMessage, BrainModality, ChatInputAttachment } from './types';
import type { PendingTurn } from './usePendingTurns';
import type { RunServedBy } from './runStore/runSnapshotTypes';
import type { BrainRunOpening } from './runStore/openingSections';
import type { BrainToolSpec } from './streamChatCompletion';
import type { EvermindRunHooks } from './evermindMemory';
import type { ReasoningIntent } from './effort';
import type { RunWindowSources } from './windowFit/modelWindow';
import type { OnDeviceTasks } from './onDevice/onDeviceTasks';
import type { ComposerAttachmentChip } from './useComposerAttachments';
import type { ContextUsage } from './contextUsage';
import type { DirectedRecipient, DirectedGroup } from './directedMessage';
import type { BrainTraceEvent } from './brainTriage';
import type { BrainRunActivity } from './runActivity';
import type { ChatErrorAction } from './chatError';
import type { DraftBinding, DraftToken } from './draftBinding';
import type { ChatMode, ChatRosterAgent } from './chatMode';
import type { BrainRunRequest, RunKey } from './brainRunStore';
import type { BrainPersistenceAdapter } from './config';

export interface UseBrainConversationOptions {
  /** The surface this conversation's runs come in through (telemetry label on every run's outcome row). Required: no surface is assumed. */
  entryPoint: BrainRunRequest['entryPoint'];
  /**
   * What this conversation is keyed by: a chat's id, or a string key for a conversation that is not a chat row
   * (`canvas:<sessionId>`). The run store, the snapshot and the transcript all read the same key. A string key has no
   * server chat behind it: the chat-row callbacks (`ensureChatId`, `onActivity`, `onFirstUserTurn`, `prepareRun`) and
   * addressed agent replies never run for it, and the host's `persistence` reads and writes the key as it names it.
   */
  chatId: RunKey | null;
  /**
   * The host stores this conversation's whole transcript and starts its turns through its own door (the Canvas's session
   * timeline and turn queue), and hands the rows here as the conversation's messages. The hook then loads nothing,
   * answers no trailing unanswered user turn (the host would run it a second time) and splices no run rows into the list
   * (the host's store already holds them). It still reads the run snapshot (trace, streaming text, activity, the turn just
   * sent, who is serving it) and builds the diagnostics report over the rows it was given.
   */
  hostTranscript?: readonly BrainMessage[];
  /**
   * Where a thumb on a reply is FILED, for a host that stores its own transcript (`hostTranscript`): the provider's
   * persistence addresses its own chat-message rows, which a host's rows are not. Omitted, the provider's persistence files it.
   */
  hostRatingPersistence?: Pick<BrainPersistenceAdapter, 'setMessageFeedback'>;
  /**
   * The host's localized sentence for a rating that could not be saved, given the reason ("Could not save your rating: {reason}").
   * The hook holds no user-facing English: omitted, the notice carries the bare reason.
   */
  ratingFailureLabel?: (reason: string) => string;
  modality?: BrainModality;
  /**
   * The chat's project. Forwarded to the run so the loop's "a code change is always
   * tied to a ticket" backstop can mint a `from_delta` ticket for this project when
   * an IDE run changed code without recording one. Omit for a non-project chat / the
   * web Brain (no file tools → the backstop never fires).
   */
  projectId?: number | null;
  /** Extra system-prompt context (e.g. an IDE's open file + content). */
  extraSystem?: string;
  /** The editor surface's data for the run's opening prompt — `BrainRunRequest.opening`. The surface sends no prompt text for these. */
  opening?: BrainRunOpening;
  /** Override the system prompt entirely (e.g. a fixed Brain Storm persona). */
  systemPrompt?: string;
  /** Override the model (e.g. run the Brain as a specific assigned agent). */
  model?: string;
  /** True when `model` came from a deliberate user pick. */
  modelStrict?: boolean;
  /** Gateway-owned routing or the tenant's ordered BYO pool. */
  routingMode?: 'auto' | 'byo_pool';
  /**
   * Pick the next model when the current one burns its stall budget without emitting
   * a tool call. Hosts pass `(tried) => nextFallbackModel(surface, tried)` using the
   * `/llm/v1/models` surface they already cache. Omit to keep the run on one model
   * and stop with an explanation instead of switching.
   */
  pickFallbackModel?: (tried: readonly string[]) => string | undefined;
  /** Where the run's window fit learns a model's window — `BrainRunRequest.windowSources`. */
  windowSources?: RunWindowSources;
  /** The host's on-device task port — `BrainRunRequest.onDeviceTasks` (summaries try the device first). */
  onDeviceTasks?: OnDeviceTasks;
  /**
   * `max_tokens` for this conversation's completions — the host's Effort control
   * (see `effort.ts`, the single effort→params map). Omit for the 4096 default.
   */
  maxTokens?: number;
  /**
   * Vendor-neutral reasoning intent (the host's Thinking toggle). Build it with
   * `reasoningForRun({ effort, thinking })` so the level tracks Effort. Omit /
   * `undefined` ⇒ no `reasoning` field on the wire at all.
   */
  reasoning?: ReasoningIntent;
  /** Tool specs from the page-action registry. */
  toolSpecs?: BrainToolSpec[];
  /** Dispatch a tool call to the registry. `signal`: the call's Stop, when it is interruptible. */
  runTool?: (name: string, args: unknown, signal?: AbortSignal) => Promise<unknown>;
  /**
   * Pure predicate: return true to pause the loop for an explicit user
   * confirmation before the tool runs (the human-in-the-loop gate). The prompt
   * UI is driven by `pendingConfirm` + `resolveConfirm` on the return value, so
   * the gate survives a navigation that swaps which Brain panel is mounted.
   * Hosts typically gate only mutating tools (see BrainActions `isMutating`).
   * Omit to run every requested tool immediately.
   */
  needsConfirm?: (req: { name: string; args: unknown }) => boolean;
  /**
   * Optional auto-answer for the conversational `ask_user` tool. When provided and it
   * returns a non-null string for a question the run is about to settle on, that string
   * is fed as the user's answer and the run continues instead of stalling. Return null
   * to keep today's settle-and-wait behaviour. Wired from `useToolConfirmationGate`'s
   * `answerQuestion` (Auto-mode), which reads the same live ref as `needsConfirm`.
   */
  answerQuestion?: (question: { question: string; options: { label: string; description?: string; recommended?: boolean; multiSelect?: boolean }[] }) => string | null;
  /**
   * Create-on-demand when sending without an active chat; returns the new chat id. `draft` is the token the send began with
   * (`send(text, { draft })`): the creation is THAT draft's, never whichever draft is on screen when this runs.
   */
  ensureChatId?: (draft?: DraftToken) => Promise<number | null>;
  /** The draft's binding (`useChatCreation().drafts`): a send from a draft that names no token adopts the one on screen, so every send owns a Stop entry. */
  drafts?: DraftBinding;
  /** Notify the host (chats hook) that this chat got new activity. */
  onActivity?: (chatId: number) => void;
  /**
   * Fired once when the FIRST user turn of a chat is persisted, with that turn's text —
   * the seam the host uses to auto-name a still-"New chat" conversation from what it's
   * about (wired to `useBrainChats.autoTitle`). Best-effort and idempotent on the host
   * side; omit to leave chats untitled.
   *
   * `text` is the RAW typed text (what the user wrote — the auto-title's topic). The
   * optional `composedText` is the first turn as composed for the transcript (typed
   * text + a link per attachment, from `composeUserTurn`'s `displayContent`), so the
   * ORIGINAL REQUEST capture retains the references/images/attachments the first
   * message carried; it defaults to `text` when the turn carried no attachments.
   */
  onFirstUserTurn?: (chatId: number, text: string, composedText?: string) => void;
  /**
   * Project-Evermind memory hooks, bound by the host to the active chat's project.
   * When set, a run recalls the project's learned memories before answering
   * (grounding the reply) and records recall/learn/reconcile steps in the trace.
   * Omit for a non-project chat.
   */
  evermind?: EvermindRunHooks;
  /**
   * Optional async per-turn system-prompt augment, called at run start with the
   * latest user text. Its non-empty return is appended to the system prompt for
   * that run. This is the seam a host uses for a PER-TURN async fetch the sync
   * `resolveSystemPrompt` / `extraSystem` cannot do — e.g. a fresh limbic/affect
   * block appraised against this turn's prompt (VS Code parity). Best-effort: a
   * throw / empty return just skips it. Omit when the static `extraSystem`
   * personality block is enough.
   */
  augmentSystemPrompt?: (userText: string) => Promise<string | undefined>;
  /**
   * The active chat's MODE — `chat` (answer the question) or `work` (create, staff,
   * link AND dispatch the work). Read from the chat row by the host so the choice
   * follows the conversation rather than the browser. Omit to keep the pre-mode
   * always-execute behaviour.
   */
  chatMode?: ChatMode;
  /**
   * The agents invited into the active chat. The host already holds this roster to
   * render the recipient picker and the @-mention typeahead; passing it through means
   * the RUN knows who is in the conversation too, instead of the model having to
   * discover it. A non-empty roster makes the invited agents the default owners of
   * work-mode work — see `chatMode.ts`. Omit when the host has not resolved it.
   */
  chatRoster?: readonly ChatRosterAgent[];
  /**
   * What a host can only know at RUN time, for the chat the run is in — resolved at each
   * run's start and merged OVER the request this hook builds from its render-time
   * options. The seam for a host whose tools are bound to the chat they act for (Rovr's
   * browser tools write that chat's action ledger and tasks — and a draft chat only gets
   * its id inside `send`), whose run options live on the chat's record, or whose system
   * prompt is built from live context (the working tab). A throw refuses the run with its
   * message; the user turn is already on record, so `retryLastTurn` can run it again.
   */
  prepareRun?: (chatId: number) => Promise<Partial<BrainRunRequest>>;
}

export interface UseBrainConversation {
  messages: BrainMessage[];
  /**
   * The turn the person just sent, until its row is saved: set synchronously as `send` starts (or by
   * {@link announceTurn} at submit, for a host with a pre-send stage), gone in the same update that appends the
   * saved row and on every failure path (the turn goes back to the composer). Hand `pendingTurn?.text` to the
   * transcript's `pendingUserText`; a draft chat with one shows the thread, not its empty state.
   */
  pendingTurn?: PendingTurn | null;
  /**
   * Show a turn at SUBMIT, before `send` is called - for a host whose send waits on its own pre-send stage (the editor's
   * per-turn limbic fetch). `null` withdraws it (the stage said the send is not going: stopped, or another chat is
   * showing). `chat` names the chat it was announced in when that is no longer the one showing. `send` takes it over.
   */
  announceTurn?(text: string | null, opts?: { chat?: RunKey | null }): void;
  /**
   * The model doing this run's work, as the stream named it - from the moment the turn's route is known, kept through
   * the tool steps. Undefined before that: the transcript never shows a guess.
   */
  servedBy?: RunServedBy;
  loadingMessages: boolean;
  /** Force a transcript refetch without changing the chat id (e.g. after a merge). */
  reloadMessages: () => void;
  sending: boolean;
  /** A run is executing or being made for this chat: what a typed message can STEER (`sending` also covers a send still saving). */
  runLive: boolean;
  error: string;
  /**
   * What the user can DO about {@link error}: reconnect an expired session, upgrade
   * a plan, or add a card. Decided ONCE from the gateway's structured error body
   * (see `chatErrorAction`), so an error banner renders the fix without
   * pattern-matching the message text. Null when only dismissing applies.
   */
  errorAction: ChatErrorAction | null;
  /** Live assistant delta buffer (rendered as a trailing bubble while streaming). */
  streamingText: string;
  /**
   * What the run is doing RIGHT NOW — the in-flight step (which tool, on what,
   * since when), published on ENTRY rather than on completion. Hand it straight
   * to the transcript's `activity` prop to get the animated progress row. Null
   * while idle. See `runActivity.ts`.
   */
  activity: BrainRunActivity | null;
  /** This viewer's thumb per message id (+1 up, -1 down). Hand straight to the
   *  shared transcript's `ratings` prop. */
  ratings: Record<number, 1 | -1>;
  pendingAttachments: ChatInputAttachment[];
  /** The composer's chips: the uploaded attachments, then those still uploading or failed
   *  (with the reason) — shown at once, from the file on this device. Hand to the composer. */
  attachmentChips: ComposerAttachmentChip[];
  /** A chip is still uploading: a send waits for it (the composer holds it). */
  uploading: boolean;
  /**
   * Persist + answer a user turn. Resolves `true` once the turn is safely
   * persisted and the run has started (the message can no longer be lost), or
   * `false` if it failed before persisting (e.g. the token expired mid-send) —
   * so a composer can restore the text the user typed instead of dropping it.
   * `attachments` is the turn's OWN files (a held turn, a steer's leftovers): omitted, the turn
   * takes the composer's; given, exactly those leave the composer as the send starts and a
   * failure leaves them to the caller (`restoreAttachments`). `draft` is the token the turn door minted for a send from a
   * draft (`useChatTurns`' `send(turn, { draft })`): the chat this send creates belongs to it (`ensureChatId(draft)`).
   */
  send(text: string, opts?: { addressedTo?: DirectedRecipient | DirectedGroup | readonly DirectedRecipient[] | null; attachments?: ChatInputAttachment[]; draft?: DraftToken; /** The turn is not the person's words (a Resume continuation): saved marked and never a person turn (`injectedTurn.ts`). */ injected?: boolean }): Promise<boolean>;
  /**
   * Answer the active chat's REFUSED turn again — the trailing user message nothing
   * replied to (only step rows after it), e.g. a turn a `no_local_model` verdict stopped.
   * The remedy's re-send ("Switch to Hybrid" → this): the message is already persisted,
   * so it is NOT written again — the run starts on it exactly as the auto-reply does.
   * Returns false (and does nothing) when a run is in flight or there is no such turn.
   */
  retryLastTurn(): boolean;
  /**
   * Stop the in-flight run for the active chat: aborts the streaming LLM request
   * and unwinds the agent loop (no error surfaced). No-op when nothing is
   * running. Pair with `sending` to drive a Stop button. On a draft view `draft` is the token of the draft showing;
   * `undefined` for a host with no binding (its one creation is the draft).
   */
  stop(draft?: DraftToken): void;
  /**
   * Rate one assistant reply (+1 / -1, or 0 to clear). Beyond flipping the thumb it
   * derives WHAT is being rated — the model that served the turn and the MCP tool it
   * ran ({@link ratedTurnContext}) — and sends that with the vote, which is what
   * makes the press teach the learned router instead of just colouring a button.
   */
  rateMessage(msg: BrainMessage, rating: 1 | -1 | 0): Promise<void>;
  /**
   * A rating that could not be saved - a NON-BLOCKING notice, separate from {@link error} so it never hides a run banner and its
   * remedy. The thumb has already gone back. Render it passively (`BrainConversationView` does) and dismiss with {@link clearRatingNotice}.
   */
  ratingNotice: string;
  clearRatingNotice(): void;
  attach(file: File): Promise<void>;
  removeAttachment(key: string): void;
  /**
   * Put files back in the composer after a send that was not kept - merged by key, so calling it
   * twice (or for a file already there) never duplicates. The ONE restore: the web panel and the
   * editor's chat both use it for a turn they gave its own files.
   */
  restoreAttachments(files: readonly ChatInputAttachment[]): void;
  setError(msg: string): void;
  /**
   * Dismiss the current error banner. Clears BOTH the hook's local error and the
   * run cell's error (a failed LLM stream / tool loop sets the latter, which
   * `setError('')` alone can't reach) — so the user can always close the banner.
   */
  clearError(): void;
  /** A tool call awaiting the user's Approve/Cancel decision (or null). */
  pendingConfirm: { name: string; args: unknown; evidence?: string } | null;
  /** Resolve the pending confirmation. */
  resolveConfirm(ok: boolean): void;
  /**
   * True once the active chat has any recorded execution steps (LLM/tool/error)
   * — drives the "capture execution" affordance.
   */
  hasTrace: boolean;
  /**
   * The live execution trace (LLM turns + tool calls + errors) for the active
   * chat, in order — updated AS THE RUN HAPPENS. Render it as the timeline's
   * tool/thinking/error steps; pair it with `messages` for the durable
   * user/assistant turns. Empty when the chat has no run this session.
   */
  trace: BrainTraceEvent[];
  /** How full the model's context was on the last turn — the composer's context meter
   *  (`contextUsageOf` over the live trace, then the persisted steps). */
  contextUsage: ContextUsage | null;
  /**
   * Connected providers the gateway could NOT use this run (e.g. an expired Claude
   * subscription that fell back to the shared pool). A mounted view renders a passive
   * "reconnect your account" banner off this; empty when everything resolved.
   */
  byoUnresolved: string[];
  /**
   * BYO providers that hit a usage/capacity cap this run (e.g. Anthropic monthly
   * spend limit, Meta MUSE quota exhausted). A mounted view renders a "manage your
   * API keys" banner so the user can top up or switch providers. Empty when no cap
   * was hit this run.
   */
  providerCap: string[];
  /**
   * Assemble a paste-able triage report of the active chat's execution — the LLM
   * steps, the full tool chain (args + results), intermediate assistant messages,
   * every error, and the visible transcript. `agentLabel` names the persona the
   * Brain ran as; `surface` names where it ran (e.g. `VS Code (VSIX)`). Mirrors the
   * host/cloud "Copy triage info" report.
   */
  buildTriageReport(agentLabel?: string, surface?: string): string;
}
