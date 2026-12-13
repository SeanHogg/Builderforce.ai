/**
 * The SPENT vs SAVED contract — the shape the api's `spendSavingsSummary` produces, on
 * every chat (`chat.spend`) and on the consumption snapshot (`spendSavings`, 30 days).
 * Declared ONCE, here: the api builds it, brain-embedded re-exports it to every surface
 * (web, editor, Rovr) and the shared UI in brain-ui renders it — no hand-copied twin to
 * drift. The fold that produces it (`fold.ts`) and the cost rule it prices with
 * (`cost.ts`) live here too, so a device folding its own usage (PRD 36) runs the same
 * arithmetic as the api.
 */
/**
 * Which surface drove a usage row — the usage ledger's `surface` column (varchar(16)).
 * Set on every row so metering can apply the BYO exemption (own-machine on-prem/VSIX
 * BYO usage is free; every other surface's BYO is charged) and so spend is reported
 * by where it happened.
 *   • web      → the web app (Brain chat, dashboards) or an unattributed call.
 *   • vsix     → the VS Code extension (own machine).
 *   • on_prem  → a self-hosted agent host (own machine).
 *   • cloud    → a cloud agent run (Durable Object / container) on our infra.
 *   • sdk      → a direct SDK/API caller.
 *   • rovr     → the Rovr Chrome side panel.
 * Declared once here: the api records it, brain-embedded's memory hooks send it.
 */
declare const USAGE_SURFACES: readonly ["web", "vsix", "on_prem", "cloud", "sdk", "rovr"];
type UsageSurface = (typeof USAGE_SURFACES)[number];
/** True when `raw` names one of the {@link USAGE_SURFACES}. */
declare function isUsageSurface(raw: unknown): raw is UsageSurface;
/** The header a client tags its gateway calls with, so the ledger knows the surface. */
declare const USAGE_SURFACE_HEADER = "x-builderforce-surface";
/** Where a saving came from. `recall_overhead` is the one COST (negative `usd`).
 *  `local_model` is a call a model on the person's own machine served: what the same
 *  tokens would have cost on the conversation's paid route. `deterministic` is a turn a
 *  deterministic action answered with no model (the PreFetch gate's ANSWER, the api's
 *  deterministic step) — an avoided call, estimated at a median turn. */
type SavingsSourceKey = 'prompt_cache' | 'memory_answer' | 'evermind_answer' | 'response_cache' | 'context_trim' | 'recall_overhead' | 'local_model' | 'deterministic';
interface SpendBreakdown {
    /** What the platform billed (plan / overflow / premium). */
    platformUsd: number;
    /** Own-key (BYO) calls priced at list — what the person's provider charged. */
    yourKeyUsd: number;
    totalUsd: number;
    promptTokens: number;
    completionTokens: number;
    cacheReadTokens: number;
    totalTokens: number;
    /** Tokens on models with no catalog price (counted, not valued). */
    unpricedTokens: number;
    requests: number;
    /** Priced on the device from the release's bundled price list, not recorded by the
     *  platform — shown as an estimate (≈). Absent on every platform figure. */
    estimated?: boolean;
}
interface SavingsBySource {
    source: SavingsSourceKey;
    usd: number;
    tokens: number;
    events: number;
    estimated: boolean;
}
interface SavingsBreakdown {
    /** Recorded figures + the provider prompt cache. */
    measuredUsd: number;
    /** Character estimates, net of what recall added. */
    estimatedUsd: number;
    netUsd: number;
    tokensSaved: number;
    bySource: SavingsBySource[];
}
interface SpendSavingsSummary {
    spend: SpendBreakdown;
    saved: SavingsBreakdown;
    /** Net saved ÷ (spent + net saved); null when nothing was spent or saved. */
    savedPct: number | null;
}

/**
 * Shared data shapes for the brain core. These define the contract the host
 * persistence adapter conforms to — they mirror the Builderforce `/api/brain`
 * payloads but are owned here so the package has no dependency on the app.
 */

/**
 * A chat's VIEW KEY: the numeric id a chat is addressed by in this package (a local chat's
 * device-only key, or a server chat's own id). Not a LocalId (docs/specs/platform.md, Typed entity ids
 * §3); an alias only — no field is renamed.
 */
type ViewKey = number;
/** The stored shape of a chat's methodology role state (PRD 49 §1.8); hints are artifact ids. */
interface BrainChatPersona {
    role: string | null;
    lastRequest: string | null;
    hints: Record<string, string[]>;
}
/** A brain chat (conversation) record. */
interface BrainChat {
    id: ViewKey;
    title: string;
    projectId: number | null;
    /** Where the chat was created (e.g. 'brainstorm' | 'ide' | 'project'). */
    origin?: string;
    /**
     * What this chat is MAKING — a capability id from the host's registry
     * ('document' | 'slides' | 'dataviz' | 'spreadsheet' | 'website' | 'design' |
     * 'mobile' | 'animation' | 'game3d'). Shapes the system prompt and the export
     * format. `null`/absent = no capability. Opaque here: the package stores and
     * forwards it, the host owns the catalogue.
     */
    capability?: string | null;
    /**
     * The user's FIRST prompt in this chat (migration 1245), kept as asked and shown
     * on the linked ticket so the origin text survives past the auto-title. Written once
     * by the first-turn seam. Absent/null on an older server and on any chat whose first
     * turn predates the capture — absence is a valid state, so hosts render nothing.
     */
    originalRequest?: string | null;
    /**
     * What this chat is FOR — `'chat'` (a conversation: read, reason, answer) or
     * `'work'` (an execution: create, staff and link the ticket, then dispatch an agent
     * to run it). Migration 0409. Absent on a host/server that predates the column;
     * {@link normalizeChatMode} resolves that to the default.
     */
    mode?: string | null;
    createdAt: string;
    updatedAt: string;
    /**
     * Linked-ticket rollup from GET /api/brain/chats. Present when the chat has
     * at least one linked work item; used by the conversation picker so a chat
     * that still has open tickets reads as `67% · title` instead of title-only.
     * Absent on older servers.
     */
    ticketCount?: number;
    ticketProgressPct?: number | null;
    /** Non-cancelled linked tickets below 100%. Absent on older servers (unknown, not 0). */
    ticketOpenCount?: number;
    /** Non-cancelled linked tickets at 100%. Absent on older servers (unknown, not 0). */
    ticketDoneCount?: number;
    /**
     * The per-chat Memory switch (1228): whether this conversation recalls from and
     * writes back to the project's memory. A property of the conversation, so every
     * surface reads one value. Absent on an older server ⇒ on (the column default).
     */
    memoryEnabled?: boolean;
    /**
     * Whether the conversation is ARCHIVED — hidden from the default chat list
     * (`GET /api/brain/chats` filters `is_archived = false`) and offered no Archive
     * action by the row menu, since there is nothing left to archive. Absent on an older
     * server ⇒ not archived (the column default), the same convention as
     * {@link BrainChat.memoryEnabled}. Set it back to `false` to restore the chat.
     */
    isArchived?: boolean;
    /**
     * The chat's methodology role state (PRD 49 §1.8). Opaque here like
     * {@link BrainChat.capability}: the editor's `persona/chatPersona.ts` is its only
     * reader and writer. Absent ⇒ role off.
     */
    persona?: BrainChatPersona;
    /**
     * What this conversation cost and what memory saved it — attached by the api to
     * every chat payload beside the ticket rollup. Null/absent until it has usage.
     * A LOCAL chat (PRD 36) carries its own, folded on the device from its run usage
     * ledger, merged with the server's figure once the chat is bound.
     */
    spend?: SpendSavingsSummary | null;
    /**
     * The SERVER chat a local chat is bound to (PRD 36) — a projection of the local
     * store's mapping, never stored on the chat row. `id` on a local chat is a view key
     * that never leaves the machine; every server-addressed call (the ticket rail, the
     * gateway's chat attribution, run context, the model's chatId) uses this, or is not
     * made. Absent on a server chat (its `id` IS the server id) and on an unbound one.
     */
    serverId?: number;
    /**
     * The chat's LOCAL client id (its local-first record id) — a projection, like `serverId`, set
     * on a chat this device holds. What a device-addressed call names a chat by when the platform
     * does not know it (the editor's ticket rail on a chat only on this machine). Absent on a chat
     * read from the server alone.
     */
    clientId?: string;
}
/**
 * The id a server-addressed call names for `chat`: its bound server id on a local
 * chat, its own id on a server chat, null on a local chat that is not bound — in which
 * case the call is not made.
 */
declare function serverChatIdOf(chat: Pick<BrainChat, 'id' | 'origin' | 'serverId'> | null | undefined): number | null;
/**
 * Truthful, server-reported outcome of the project-Evermind LEARN gate for a
 * just-persisted assistant turn: whether the server WILL contribute this turn to the
 * project's Evermind (the same gate `learnFromBrainTurn` applies — project-scoped +
 * seeded + connected head) and the head version it contributes to. The run loop uses
 * it to render a TRUTHFUL `learn` step, replacing the old client-side heuristic guess
 * (which both false-positived and, for a connected-but-empty Evermind, false-negatived).
 */
/** Per-Evermind learn result — mirrors the api `EvermindTargetOutcome`. A surface's
 *  project can fan out to MANY Everminds (its own head + the IDE builds grouped under
 *  it); each is named BY ID so the operator can triage which one did/didn't learn. */
interface EvermindLearnTarget {
    /** The Evermind-bearing project id (the build's storage project, or the surface project). */
    projectId: number;
    /** Immutable version ref `evermind/project/<t>/<p>/v<version>`; null when unseeded. */
    ref: string | null;
    version: number;
    name: string;
    learned: boolean;
    reason: 'not-attached' | 'not-seeded' | 'frozen' | 'too-short' | null;
}
interface EvermindLearnOutcome {
    learned: boolean;
    version: number;
    /**
     * When `learned` is false, WHY the turn wasn't contributed — mirrors the api's
     * `BrainLearnSkipReason` so the run loop can render an EXPLAINED (muted) skip step
     * instead of silently showing nothing. Absent/null when the turn was contributed.
     *   `not-attached` chat isn't bound to a project · `not-seeded` no base model yet ·
     *   `frozen` Evermind is read-only · `too-short` no teachable assistant text ·
     *   `memory-off` the chat's Memory switch is off (silent, like `too-short`).
     */
    reason?: 'not-attached' | 'not-seeded' | 'frozen' | 'too-short' | 'memory-off' | null;
    /**
     * Per-Evermind breakdown WITH IDs — present when the chat is project-attached. A
     * project can target 0, 1, or many Everminds; this names each so "which Evermind
     * (didn't) learn" is triageable instead of a single ambiguous "this project".
     */
    targets?: EvermindLearnTarget[];
}
/** A single message within a chat. */
interface BrainMessage {
    id: number;
    role: string;
    content: string;
    metadata: string | null;
    /**
     * Who sent a human (role 'user') message - a fact of the message, stamped server-side from the
     * authenticated caller. The server answers the chat owner for a legacy row; null for assistant /
     * agent / system rows and for a message written on this device alone (the reader's own).
     */
    authorUserId?: string | null;
    seq: number;
    createdAt: string;
    /**
     * Transient (NOT persisted, NOT returned by getMessages): the learn-gate outcome
     * the send-messages response computed for THIS turn, attached to the returned
     * assistant message so the run loop can render a truthful learn step. Absent on
     * loaded/historical messages and on non-assistant turns.
     */
    evermindLearn?: EvermindLearnOutcome;
    /** AI credits this turn cost (the API's figure, read back from its settled usage rows); absent or 0 for a free turn. */
    creditsCharged?: number;
    /** The turn was served by Auto, which is included and spends no credits. */
    auto?: boolean;
}
/**
 * The message role used for durable tool/memory STEP rows the agent loop persists
 * (so a reload can reconstruct the timeline steps — the live trace is in-memory only).
 * These rows are NOT conversation turns: their `content` is empty and the payload
 * lives in `metadata` (`{ kind:'step', … }`). The timeline reconstructs them into
 * tool/recall/learn/reconcile nodes; every OTHER consumer that treats the message
 * list as a dialogue (the model seed, a summary/PRD transcript, a plain bubble list)
 * must exclude them via {@link isStepMessage}.
 */
declare const STEP_MESSAGE_ROLE = "tool";
/** True when a persisted message is a durable tool/memory STEP row (role ===
 *  {@link STEP_MESSAGE_ROLE}) rather than a user/assistant conversation turn. */
declare function isStepMessage(m: {
    role: string;
}): boolean;
/**
 * Attach the send-messages response's TRUTHFUL learn-gate {@link EvermindLearnOutcome}
 * (transient — never persisted, never returned by getMessages) onto the assistant
 * turn(s) a `POST /chats/:id/messages` just persisted, so the Brain run loop renders a
 * `learn` step (or an EXPLAINED muted skip step, via {@link EvermindLearnOutcome.reason})
 * exactly when the server contributed — instead of a client-side guess.
 *
 * The ONE shared implementation every persistence adapter (web app + VS Code webview)
 * calls, so the two can't drift: a divergence here silently disables the learn/skip step
 * on one surface — the VSIX regression that made "Connected, yet nothing learned" an
 * unexplained mystery again while the web app showed it correctly. Generic over the
 * message shape so each surface's own `BrainMessage` type flows through unchanged.
 */
declare function attachEvermindLearn<M extends {
    role: string;
}>(messages: M[], outcome: EvermindLearnOutcome | null | undefined): M[];
/**
 * Render a one-line, plain-text status for a learn-gate {@link EvermindLearnOutcome} —
 * the non-React equivalent of the timeline's learn/skip step, for a host that streams
 * Markdown (the native VS Code `@builderforce` chat participant) rather than mounting
 * the `<BrainTimeline>`. Returns null when there's nothing worth surfacing (no outcome,
 * or a mundane `too-short` turn), so learning is VISIBLE on every surface, not just the
 * ones that render the timeline. Keep the skip phrasing in sync with brain-ui's
 * `learnSkipReason` labels.
 */
declare function formatEvermindLearnStep(outcome: EvermindLearnOutcome | null | undefined): string | null;
/** An uploaded attachment reference attached to an outgoing message. */
interface ChatInputAttachment {
    key: string;
    name: string;
    type: string;
    /**
     * Model-visible image source for vision turns — a `data:` URL (inlined small
     * images) or a short-lived signed public URL (large images). Present only for
     * raster images; when set, the attachment becomes an `image_url` content part
     * the vision model can actually see, instead of a plain text link.
     */
    imageUrl?: string;
}
/**
 * Modality is a free-form string in the core (e.g. 'designer' | 'video' | 'llm').
 * The host maps it to a system prompt via `BrainConfig.resolveSystemPrompt`.
 */
type BrainModality = string;

/**
 * The recorded step of the Brain agent loop (split out of `brainTriage.ts`, which re-exports it).
 * A leaf type module: every trace reader and the triage report import it from here.
 */
/** One step of the Brain agent loop, recorded as it runs. */
interface BrainTraceEvent {
    /** ISO timestamp of when the step completed. */
    ts: string;
    /**
     * Category, matching the host/cloud triage vocabulary:
     * - `llm`       — a streamed completion (model, step, tool-call count)
     * - `tool`      — a client action the model invoked (args + result)
     * - `message`   — assistant text emitted on a turn
     * - `error`     — a thrown exception or a tool result that failed
     * - `recall`    — the project Evermind recalled learned memories before answering
     * - `learn`     — the turn was contributed back to the project Evermind
     * - `reconcile` — the turn superseded (updated) recalled memories (write-through)
     */
    category: 'llm' | 'tool' | 'message' | 'error' | 'recall' | 'learn' | 'reconcile';
    /** Display label — the tool name, or `llm.complete` / `agent.message`. */
    label: string;
    /** Wall-clock duration of the step, when measured. */
    durationMs?: number;
    /**
     * `llm` steps: time-to-first-token (ms) — the delay from issuing the
     * completion request to the FIRST streamed text delta of the turn. Undefined
     * when no token arrived (a pure tool-call / empty turn). The timeline uses it
     * for the "Thought for Xs" thinking node so it reflects latency-to-first-token
     * rather than the full-turn duration.
     */
    ttftMs?: number;
    /** Tool arguments / completion request summary. */
    args?: unknown;
    /** Tool result / completion summary / error message. */
    result?: unknown;
    /** True when this step represents a failure (thrown, or `{ ok: false }`). */
    isError?: boolean;
    /** `llm` steps: token usage the gateway reported for this completion. */
    usage?: {
        prompt?: number;
        completion?: number;
        total?: number;
    };
    /** `llm` steps: OpenAI finish_reason (`stop` | `length` | `tool_calls` | …). */
    finishReason?: string | null;
    /** `llm` steps: length of the assistant text this turn produced. */
    textChars?: number;
    /**
     * `tool` steps: byte length of the FULL result the tool returned, before any
     * transcript trimming — so a diagnostics reader sees which tool flooded the
     * context even though the model only ever saw a truncated copy.
     */
    resultBytes?: number;
    /** `tool` steps: true when the result sent to the model was truncated. */
    truncated?: boolean;
    /**
     * True when this event was RECONSTRUCTED from a durable step row rather than
     * recorded live this session (see `persistedSteps.traceWithPersistedSteps`).
     * Diagnostics uses it to tell a fully-observed run from a partially-recovered
     * one, so mismatched coverage is labelled instead of silently averaged in.
     */
    recovered?: boolean;
}

/**
 * WHICH TASKS OF A HAND-OFF RUN SIDE BY SIDE — and why the rest do not.
 *
 * A slice that owns a parent directory blocks every slice beneath it. VS Code chat #70776:
 * task 1 owned `src/surface`, tasks 2–4 owned `src/surface/style`, `src/surface/features` and
 * one test under it. The old all-or-nothing rule saw the overlap, threw the clash away, and the
 * whole plan went inline silently — the planner was never told, so it never narrowed the paths,
 * and a plan whose overlap came LAST lost the parallelism its earlier tasks could have had.
 *
 * Two answers live here:
 *   • the clash itself ({@link planScopeClash}), named back to the planner ONCE so it can narrow
 *     each task's paths to what it actually changes ({@link scopeClashCorrective});
 *   • the split of a plan that still overlaps ({@link splitForParallel}): the leading tasks that
 *     own paths and are mutually disjoint run side by side; from the first task that overlaps
 *     (or owns none, or consumes an earlier task's package) onward, the coder runs them inline
 *     in plan order — order beats parallelism.
 *
 * Every child is a clone of its owner and nothing downstream restricts it, so this is where
 * slices are kept apart. Pure.
 */
/** What the split reads of a task. */
interface ScopedTask {
    title: string;
    /** Free text the planner wrote — the brief counts, not just the title. */
    brief?: string;
    paths: readonly string[];
}
/**
 * An ORDER dependency between two path-disjoint tasks (chat #80006): `consumer`'s title/brief
 * consumes the package `producer` creates or changes, so the consumer must run AFTER the
 * producer even though no file overlaps. Indexes into the task array the split was given.
 */
interface OrderDependency {
    producer: number;
    consumer: number;
    packageDir: string;
}
/** Two tasks that claim the same path: `a` and `b` are titles, `path` the overlap. */
interface ScopeClash {
    a: string;
    b: string;
    path: string;
}
/** How one plan is carried out. */
type HandOffMode = 'parallel' | 'inline' | 'mixed';
interface ParallelSplit {
    /** Indexes of the tasks that run side by side, in plan order (empty or 2+). */
    parallel: number[];
    /** Indexes of the tasks the coder implements itself, in plan order. */
    inline: number[];
    /** The first overlap among the tasks that own paths — what kept the plan from running fully parallel. */
    clash: ScopeClash | null;
    /**
     * Order dependencies that staged a consumer after its producer (chat #80006). Empty/absent when
     * no task's brief consumes another task's package.
     */
    order?: OrderDependency[];
}
/**
 * Whether a workspace-relative directory holds a package.json. The HOST answers it (a Node host
 * probes its own checkout; a test probes the repo). This module also ships inside the browser
 * bundles (the frontend and the VS Code webview import brain-embedded's index), so it never
 * reaches for the filesystem itself: a Node builtin anywhere in its graph fails those builds
 * (`Module not found: Can't resolve 'module'`), which `scripts/check-browser-dist.mjs` guards.
 */
type PackageDirProbe = (dir: string) => boolean;
/**
 * Whether the WHOLE plan can run side by side: two or more tasks, every one owning paths, and
 * no two owning the same file.
 */
declare function canRunInParallel(tasks: readonly ScopedTask[]): boolean;
/** How a plan was carried out: which tasks ran side by side, which the coder took, and the overlap that decided it. */
interface HandOffDecision {
    mode: HandOffMode;
    parallelTasks: string[];
    inlineTasks: string[];
    clash: ScopeClash | null;
}

export { type BrainTraceEvent as B, type ChatInputAttachment as C, type EvermindLearnOutcome as E, type HandOffDecision as H, type PackageDirProbe as P, type SpendSavingsSummary as S, type UsageSurface as U, type ViewKey as V, type BrainMessage as a, type BrainChat as b, type BrainChatPersona as c, type BrainModality as d, type HandOffMode as e, type ScopeClash as f, type ParallelSplit as g, type EvermindLearnTarget as h, STEP_MESSAGE_ROLE as i, type SavingsBreakdown as j, type SavingsBySource as k, type SavingsSourceKey as l, type SpendBreakdown as m, USAGE_SURFACES as n, USAGE_SURFACE_HEADER as o, attachEvermindLearn as p, canRunInParallel as q, formatEvermindLearnStep as r, isStepMessage as s, isUsageSurface as t, serverChatIdOf as u };
