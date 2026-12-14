/**
 * The knowledge view's bridge vocabulary — ONE declaration for the host
 * (`knowledgeBridge.ts`) and the webview (`webview/src/knowledgeGraph/
 * hostKnowledgeGraphSource.ts`), like `bridgeProtocol.ts`.
 *
 *   webview → host  `knowledge.call` (request/response) with one {@link KnowledgeCall};
 *   host → webview  `knowledge.event` — a review's progress / end, or a live graph, keyed
 *                   by the `stream` the webview opened it with;
 *                   `knowledge.focus` — open the Knowledge view on these refs
 *                   (`builderforce.openKnowledgeGraph`);
 *                   `knowledge.editor` — what the editor shows of a file of the loaded root.
 *
 * A review never rides one long request (a request times out; a review can take
 * minutes, and so can planning a big folder or leaving the folder picker open): `plan`
 * answers at once and the plan arrives as a `planned` event on the stream the webview
 * opened, `run` only starts the review, and its progress and report arrive as events.
 *
 * Types only, plus the frame names: no `vscode`, no React.
 */

import type { AnalyzerToolsProgress } from "@builderforce/agent-tools";
import type { DomainLayout, LastRecording, PinpointMatchResult, RecordTracesProblem, RecordTracesResult, ReplicaState, RunTrace, RunTraceStep, RunTraces } from "@builderforce/agent-tools/knowledge";
import type { CallSite, Finding, KEdge, KNode, KnowledgeGraph, ReviewFailure, ReviewProgress, ReviewReport, ReviewRun } from "@seanhogg/builderforce-memory/knowledge";
import type { KnowledgeDossierCall } from "./knowledgeDossierProtocol";
import type { WirePlan } from "./review/wirePlan";
import type { TransferPart } from "../workers/boundedTransfer";
import type { IndexLevelStatus } from "./indexLevels";
import type { ScheduleDiagnostics } from "./review/reviewScheduleDiagnostics";

export type { IndexLevelStatus, DomainLayout as KnowledgeDomainLayout, RunTrace, RunTraceStep, RunTraces, RecordTracesProblem, RecordTracesResult, LastRecording as KnowledgeLastRecording };

export const KNOWLEDGE_CALL = "knowledge.call";
export const KNOWLEDGE_EVENT = "knowledge.event";
export const KNOWLEDGE_FOCUS = "knowledge.focus";
/** host → webview: the editor's view of a file of the loaded root ({@link KnowledgeEditorFrame}), throttled. */
export const KNOWLEDGE_EDITOR = "knowledge.editor";
/**
 * host → webview: a data source's files under `rootId` changed (traces, coverage, OpenAPI, CODEOWNERS), debounced
 * (500 ms, at most 3 s late while changes keep arriving). Posted for every root whose `syncStatus` the view has read,
 * whether or not the root is running: re-read `syncStatus` (and `runTraces`).
 */
export const KNOWLEDGE_SOURCES = "knowledge.sources";
export interface KnowledgeSourcesFrame { rootId: string }

/**
 * host → webview: one bounded part of a view load's graph (`workers/boundedTransfer.ts`), forwarded as the graph worker sent it.
 * The host never assembles the graph: the webview collects the parts of `loadId`, and the `load` answer
 * ({@link KnowledgeForwardedGraph}) carries the head they complete.
 */
export const KNOWLEDGE_GRAPH_PART = "knowledge.graphPart";

/**
 * The load ids of one live stream's refreshes: `live-<stream>-<n>`. Both ends spell them HERE, so a subscription collects only the
 * parts of its own stream (two subscriptions of one webview never merge each other's).
 */
export const liveLoadPrefix = (stream: string): string => `live-${stream}-`;
export const liveLoadId = (stream: string, n: number): string => `${liveLoadPrefix(stream)}${n}`;
export interface KnowledgeGraphPartFrame { loadId: string; part: TransferPart }

/** `load`'s answer when the view already holds the current graph: nothing was sent. */
export interface KnowledgeGraphUnchanged { unchanged: { version: string } }
/** `lastSeen`'s answer when the remembered graph crossed as {@link KnowledgeGraphPartFrame}s under `loadId`: the head, with the record's scopes and root. */
export interface KnowledgeForwardedLastSeen { forwardedLastSeen: { loadId: string; scopes: KnowledgeScopeRow[]; rootId: string; head: KnowledgeGraph; parts: KnowledgePartCounts } }
/** `load`'s answer for a graph that crossed as {@link KnowledgeGraphPartFrame}s: the head (its big arrays empty), its version and the part counts. */
export interface KnowledgeForwardedGraph { forwardedGraph: { loadId: string; head: KnowledgeGraph; version: string; parts: KnowledgePartCounts } }
/**
 * How many items of each array (by its key, `nodes`, `edges`, `findings`, `outline.files`…) the host sent as parts under a load id.
 * The head that completes them carries it, so the webview that assembles them fails loudly when a part never arrived instead of
 * showing a smaller graph.
 */
export type KnowledgePartCounts = Record<string, number>;

/** The view's review request (the view package's `ReviewRequest`, restated for the host). */
export interface KnowledgeReviewRequest {
  rootId?: string;
  target?: string;
  pick?: boolean;
  force?: boolean;
  /** "Use the server's copy": a local review with a server read-through (PRD 41 A7). */
  seed?: boolean;
  /** Retry (PRD 41 A8): these files failed before; they are owed a review again, then the normal plan and confirm. */
  retry?: string[];
  /** Read the 90-day git history (default true). False: this review skips it. */
  history?: boolean;
}

/** When a root's review runs by itself: after every commit (changed files only), every night at 02:00 (a full review), or only on request. */
export type KnowledgeKeep = "commit" | "night" | "ask";

/** Why the root's chosen keep is NOT armed: the workspace is untrusted, the root is in no repository, the folder is not open here, or no schedule runs in this window. */
export type KnowledgeScheduleBlocked = "untrusted" | "no-repository" | "root-not-open" | "not-running";

/** What a scheduled trigger decided (`started` is a review that began; every `skipped-*` is why none did). */
export type KnowledgeTriggerOutcome =
  | "started" | "skipped-reviewing" | "skipped-in-flight" | "skipped-unchanged" | "skipped-late" | "skipped-no-change" | "skipped-no-files";

/** The last automatic review decision for a root, and how the review it started ended (`runOutcome`; absent while it runs or when none started). */
export interface KnowledgeScheduleLast {
  at: number;
  kind: "commit" | "night";
  outcome: KnowledgeTriggerOutcome;
  runOutcome?: "done" | "stopped" | "failed";
}

/**
 * What `getSchedule` (and `setSchedule`) answers: the root's choice, and `noRepository` when "after a commit" cannot work (the
 * root is in no git repository). Every field after it is optional, so an older host's answer (just `keep`) still reads: `armed`
 * is what actually runs, `blocked` the reason the choice is not armed, `nextAt` the epoch ms of the next nightly review.
 */
export interface KnowledgeScheduleState {
  keep: KnowledgeKeep;
  noRepository?: boolean;
  armed?: "commit" | "night" | "none";
  blocked?: KnowledgeScheduleBlocked;
  nextAt?: number;
  last?: KnowledgeScheduleLast;
}

/**
 * `load`'s answer when this machine holds no review of the root (PRD 41 A7): the view says "Not
 * reviewed on this machine" and offers Review, plus the server's copy when `canSeed` (linked and
 * allowed to reach the project). Restated by the view package as `NotReviewedHere`.
 */
export interface KnowledgeNotReviewedHere { notReviewedHere: { canSeed: boolean } }

export type KnowledgeCall =
  | { op: "scopes" }
  // `loadId` names the graph's forwarded parts (never assembled on the host; the host refuses a load without one, a pack's graph
  // aside, which it builds itself); `knownVersion` is the version the view holds.
  | { op: "load"; rootId: string; focus?: string[]; maxNodes?: number; loadId?: string; knownVersion?: string }
  // `loadId` names the remembered graph's forwarded parts (read in the graph worker; the host never parses the file, and refuses a call without one).
  | { op: "lastSeen"; loadId?: string }
  | { op: "targets" }
  | { op: "plan"; req: KnowledgeReviewRequest; stream: string }
  | { op: "run"; reviewId: string }
  | { op: "stop"; reviewId: string }
  | { op: "discard"; reviewId: string }
  | { op: "search"; rootId: string; q: string }
  | { op: "live"; rootId: string; stream: string }
  | { op: "unlive"; stream: string }
  | { op: "remember"; rootId: string; ref: string; content: string }
  | { op: "factActions"; ref: string }
  | { op: "deleteFact"; ref: string }
  | { op: "baseline"; rootId: string }
  // `send`: submit the text as the chat's first message instead of only pre-filling the composer.
  | { op: "compose"; text: string; send?: boolean }
  // The recorded runs under the root (`.builderforce/traces/*.jsonl`, newest 20 files): the view's trace overlay. Unreadable files are logged, not returned.
  | { op: "runTraces"; rootId: string }
  // Runs the project's own tests with the trace recorder injected (a "Record traces" task); answers once the run has started or been refused.
  | { op: "recordTraces"; rootId: string }
  // Ends the root's running recording (its task is terminated), so a hung test run can always be stopped; null.
  | { op: "stopRecording"; rootId: string }
  | { op: "takeFocus" }
  // The screenshot rides as a base64 data URL (a Blob does not survive postMessage reliably).
  | { op: "pinpoint"; rootId: string; image: string }
  | { op: "history"; rootId: string }
  | { op: "syncStatus"; rootId: string }
  // Retry upload: forget the root's recorded upload failures and drain its replica queue now (answers null once the pump has started; the sync status follows the upload).
  | { op: "retrySync"; rootId: string }
  | { op: "applyFix"; rootId: string; finding: Finding }
  // The staged fix flow: one of the four checks (build, types, lint, tests) through the project's own script, and undo of an applied fix.
  | { op: "runFixCheck"; rootId: string; check: string; finding: Finding; partnerTests?: string[] }
  | { op: "previewFix"; rootId: string; finding: Finding }
  // Undo names only the fix the host recorded; never paths.
  | { op: "undoFix"; rootId: string; fixId: string }
  | { op: "cancelFixCheck"; rootId: string }
  // The API drawer's sandbox Send: the extension performs it (no webview CORS), localhost / dev origins only.
  | { op: "tryRequest"; req: KnowledgeTryRequest }
  // The map's class and function levels: the definitions in some files of a root (read from disk, capped; never stored in the graph).
  // The host treats `fileRefs` as untrusted (validated, capped and path-checked in knowledgeSymbols.ts).
  // If `untrustedWorkspaces` is ever declared `limited` in package.json, gate `symbols`, `history` and `pinpoint`
  // (they read the workspace's files or run git in it) on `vscode.workspace.isTrusted`, as the fix flow does.
  | { op: "symbols"; rootId: string; fileRefs: string[] }
  // The code band (PRD 43 B1a rule 9): some lines of one root-relative file, and "Open at line" in the editor. Both untrusted:
  // `sourcePort.ts` keeps the path inside the root's real path, caps the file size and clamps the lines to MAX_SOURCE_LINES.
  | { op: "readSource"; rootId: string; path: string; startLine: number; endLine: number }
  | { op: "openSource"; rootId: string; path: string; startLine: number; endLine?: number }
  // The same file as it was at a commit (PRD 43 C8): `git cat-file` in the root's repository. `rev` is untrusted: `sourcePort.ts` accepts only a 7-40 hex sha, never a ref expression or an option.
  | { op: "readSourceAt"; rootId: string; path: string; rev: string; startLine: number; endLine: number }
  // The review's run record (PRD 41 A8): a root's recent runs (light), one whole run, and Stop by run id.
  // A retry of failed files is not an op: it is a normal review request (`KnowledgeReviewRequest.retry`).
  | { op: "runs"; rootId: string }
  | { op: "runRecord"; runId: string }
  | { op: "stopRun"; runId: string }
  // How the root keeps its review current (`reviewSchedule.ts`): read and write of the per-root choice.
  | { op: "getSchedule"; rootId: string }
  | { op: "setSchedule"; rootId: string; keep: KnowledgeKeep }
  // Exclude from review (PRD 41 A9): appends `path/` to the root's `.builderforce/ignore`. It writes that file only; the view then runs its normal Re-review (plan, estimate, confirm). Refused while a review of the root runs.
  | { op: "excludeFromReview"; rootId: string; path: string }
  // Agent-run findings (PRD 46 §3.4): the recent local chats that ran tools, and one run's report.
  | { op: "agentRuns" }
  | { op: "agentRunReport"; id: string; rootId?: string }
  // Organize by domain: the proposed folder layout of one root-relative folder (read-only; the host recomputes it from the stored graph).
  | { op: "domains"; rootId: string; folder: string }
  // Apply it: `accept` names domain ids of the host's OWN recomputed proposal, never paths. Trust-gated; undone by `undoFix`.
  | { op: "organizeDomains"; rootId: string; folder: string; accept: string[] }
  // First-load triage: the timings of the recent scopes / lastSeen / load / baseline / syncStatus calls and the phase a load is in now.
  | { op: "loadTrace" }
  | KnowledgeDossierCall;

/** One phase of a traced call (`partitions`, `index`, `nearDuplicates`, `build`, `pack`, `server`, `notHere`) and how long it took. */
export interface KnowledgeLoadPhase { phase: string; ms: number }

/** One finished call the host timed (`knowledgeLoadTrace.ts`). The view restates this as `LoadTraceEntry`. */
export interface KnowledgeLoadTraceEntry {
  op: string;
  rootId?: string;
  /** Epoch ms. */
  startedAt: number;
  durationMs: number;
  /** `null`: the call answered nothing (a miss, no review). */
  outcome: "ok" | "null" | "error";
  error?: string;
  phases: KnowledgeLoadPhase[];
  /** What answered a `load` (`local`, `pack`, `server`, `not-here`). */
  via?: string;
  nodes?: number;
  edges?: number;
  sources?: number;
  truncated?: boolean;
  focus?: boolean;
  maxNodes?: number;
  /** Rows answered (scopes). */
  count?: number;
  /** Near-duplicate pairs the index handed the build. */
  nearDuplicates?: number;
  /** What the graph bound cut (`graphBudget.ts` `boundsLine`): edges, findings, folded partition violations, payload estimate. */
  bounds?: string;
  /** Why the graph carries fewer edges/findings than it was built with (`GraphBounds.reasons`). */
  boundReasons?: string[];
  hostLag?: KnowledgeHostLag;
}

/** A call still running: the phases it is in now (a load reads partitions and the index at once). */
export interface KnowledgeLoadInFlight {
  op: string;
  rootId?: string;
  startedAt: number;
  phases: { phase: string; startedAt: number }[];
  hostLag?: KnowledgeHostLag;
}

/** `loadTrace`'s answer: the latest finished calls (oldest first), the running ones, and the host's clock. The view restates this as `LoadTrace`. */
export interface KnowledgeLoadTrace {
  now: number;
  entries: KnowledgeLoadTraceEntry[];
  inFlight: KnowledgeLoadInFlight[];
  /** The newest lines of the persisted rolling log (`knowledgeRollingLog.ts`), oldest first. */
  log?: string[];
  /** The newest lines of the diagnostic journal (`knowledgeJournal.ts`), oldest first. */
  journal?: string[];
  /** The host heap line: used, limit, the session's five largest heap costs, the newest heap snapshot (`hostHeapLine.ts`). */
  heap?: string;
  /** The last-viewed root's "Keep it current" state; `active: false` ⇒ the schedule is not running in this window. */
  schedule?: ScheduleDiagnostics | { active: false };
}

/** How a run ended; `interrupted` is the host's own word for a record left `running` by a window that closed. */
export type KnowledgeRunOutcome = NonNullable<ReviewRun["outcome"]> | "interrupted";

/**
 * A review run as the host records it: memory's {@link ReviewRun} plus where the replica queue stood
 * when it ended (linked roots), whether parallel extraction was down, and, on a live `run` event, the
 * count of all failures when `failures` holds only the latest (`runRecord` returns them all).
 * The view restates this as `StoredReviewRun`.
 */
/** How long the extension host's event loop was blocked during the run (ms): a stall here is why steps overran their deadlines. */
export interface KnowledgeHostLag { maxMs: number; p99Ms: number; meanMs: number }

export type KnowledgeStoredRun = Omit<ReviewRun, "outcome" | "failures"> & {
  outcome?: KnowledgeRunOutcome;
  /** Why an `interrupted` run was cut off, when the host knows: `host-stopped` ⇒ the extension host died while it ran (the L3 sentinel says so). */
  interruptedCause?: "host-stopped";
  /** Every failure, oldest first (memory's run keeps them in chunks; the record, the wire and the file carry them flat). */
  failures: ReviewFailure[];
  replica?: ReplicaState;
  /** Why the extraction pool was unavailable (the run extracted on one thread); absent ⇒ it was not. */
  poolDown?: string;
  /** Where each analyzer of the analyse phase stands; absent when no analyzer ran, and on older records. */
  analyzers?: AnalyzerToolsProgress;
  /** Event-loop stall sampled during the run; absent on older records. */
  hostLag?: KnowledgeHostLag;
  /** The slowest save of this run's record to disk (ms). */
  saveMsMax?: number;
  failureCount?: number;
  /** Files owed judgement when the map was completed; the host sets it at `mapped`. */
  awaitingJudgeTotal?: number;
  /** Maintainability index (0 to 100) of the root's findings when the run finished; absent on older records and runs that did not finish. */
  maintainability?: number;
  /** Fundamentals failing when the run finished (`reviewScore.ts`); absent as above. */
  missing?: number;
  /** False when this run skipped the git history; absent ⇒ it was read. */
  history?: boolean;
};

/** A run without its steps, lanes and failures: what the history list needs. */
export type KnowledgeRunSummary = Omit<KnowledgeStoredRun, "steps" | "lanes" | "failures"> & { failureCount: number };

/** One definition, as the view's `SymbolRecord` (restated: the host cannot import that package). */
export interface KnowledgeSymbolRecord {
  ref: string; name: string; kind: string; parent: string; line: number; exported: boolean;
  /** The symbol-level edges that START at this definition (PRD 43 P0b); absent when it has none. */
  relations?: KnowledgeSymbolRelation[];
}

/**
 * One symbol-level edge (memory's `SYMBOL_EDGE_KINDS`: extends · implements · composes · uses · calls). `to` is, in order:
 *   - the exact `ref` of a record in the same answer (`<file ref>#<Container.>name@<line>`);
 *   - `<file ref>#<Container.>name` (no `@line`) for a definition in a file of the root this answer did not load — the view
 *     matches it by file ref + qualified name once that file's records arrive;
 *   - `src:<root>::node_modules/<package>#<name>` for a package, or the as-written path for a relative import the root does not
 *     hold: no file, so the view draws it as a `missing` terminus.
 * `sites` (calls only): every call site, `order` = its position among ALL calls in the caller's body.
 */
export interface KnowledgeSymbolRelation {
  kind: string;
  to: string;
  sites?: CallSite[];
}

/** The view's `TryRequest` / `TryResponse`, restated for the host (it cannot import that package). */
export interface KnowledgeTryRequest { method: string; url: string; headers?: Record<string, string>; body?: string }
export interface KnowledgeTryResponse { status: number; headers: Record<string, string>; body: string; ms: number; truncated?: boolean }

/** The view's `PinpointResult` is this shape: the matching core's own result type. */
export type KnowledgePinpointResult = PinpointMatchResult;

export interface KnowledgeHistoryResult {
  commits: { sha: string; parent?: string; title: string; at: string; refs: string[]; author?: string; agentIds?: string[] }[];
}

/**
 * Counts of a root. `edges` is absent when this host did not measure it (a linked editor keeps
 * no local graph); `truncated` when the platform graph's own cap cut the count short.
 *
 * The view's `SyncStatus` (`knowledge-graph-view` `types.ts`) needs the same four changes: `local.edges?`,
 * `skipped?` (absent = no list recorded, "unknown"), `skipped[].bytes?` and `truncated?` on the counts.
 * The extension host cannot import that package, so the shape is restated here.
 */
export interface KnowledgeSyncCounts { files: number; edges?: number; docs: number; truncated?: boolean }

export interface KnowledgeSyncSkipped { path: string; bytes?: number; reason: string }

export interface KnowledgeSyncStatus {
  local: KnowledgeSyncCounts;
  server?: KnowledgeSyncCounts;
  /** The replica queue's state (PRD 41 A7); present when the root is linked. */
  replica?: ReplicaState;
  /** Absent when no review has recorded a list: "unknown", not "none". */
  skipped?: KnowledgeSyncSkipped[];
  sources: {
    id: "code" | "docs" | "coverage" | "usage" | "traces" | "openapi" | "history" | "owners";
    state: "collected" | "estimated" | "absent";
    note?: string;
    /** `traces` only: recorded runs found (state "collected"). */
    runs?: number;
    /** `traces` only: ISO time of the newest recorded run. */
    latest?: string;
    /** `traces` only: trace lines that were not valid steps (state "absent" with this = files present, no run parsed). */
    unparsed?: number;
    /** `traces` only: the host is running the project's tests to record traces right now. */
    recording?: boolean;
    /** `traces` only: how the last recording this session ended, or why none started. */
    lastRecording?: LastRecording;
  }[];
}

/** One file of a fix preview: what the codemod would remove (knip's own report), as lines when it names them. */
export interface FixPreviewRow { path: string; removed?: number; added?: number; lines?: string[] }
export interface KnowledgeFixPreview { files: FixPreviewRow[] }

/** One check of a fix: skipped when the project has no script for it. */
export interface KnowledgeCheckReply { status: "pass" | "fail" | "skipped"; detail?: string }

export interface KnowledgeFixResult {
  branch?: string;
  /** What undo takes: the host recorded what this fix wrote. Absent when the host could not record it. */
  fixId?: string;
  /** Why no branch was made (git refused), when the fix applied in place instead. */
  branchError?: string;
  /** The finding's files the fix changed. */
  changed: string[];
  /** Files the person saved during the run that the fix also changed: left as they are, to be checked. */
  conflicts?: string[];
}

export type KnowledgeOp = KnowledgeCall["op"];

export interface KnowledgeScopeRow {
  rootId: string;
  title: string;
  packs: string[];
  lastReviewedAt?: string;
  /** A loaded knowledge pack (PRD 40): browsable, never reviewed or written. */
  readOnly?: true;
  /** Listed from the project, held by no folder here: drawn from the server's graph, read-only (PRD 41 A7 rule 3). */
  serverOnly?: true;
  /** The pack's name, when the row is one. */
  pack?: string;
}

export interface KnowledgeTargetRow {
  id: string;
  kind: "workspace" | "folder";
  title?: string;
}

/** What the `planned` event carries: the plan to confirm, or nothing picked. */
export type KnowledgePlanReply = { reviewId: string; rootId: string; plan: WirePlan } | { cancelled: true };

export interface KnowledgeFocusFrame {
  focus: string[];
  rootId?: string;
}

/**
 * The most lines one `readSource` answers (and `openSource` selects): the view's `MAX_SPAN` (`knowledge-graph-view`
 * `stage/drill/codeText.ts`), restated because the extension host cannot import that package.
 */
export const MAX_SOURCE_LINES = 400;

/** `readSource`'s answer: the view's `SourceText`, restated. `truncated` when the host cut the range at {@link MAX_SOURCE_LINES}. */
export interface KnowledgeSourceText {
  startLine: number;
  lines: string[];
  truncated: boolean;
}

/**
 * The `knowledge.editor` frame (host → webview): what the editor shows of a file of the root the view loaded — its
 * root-relative `path`, the visible lines (1-based, inclusive) and the cursor's line (null without a cursor). The view's
 * `EditorView` plus the root it belongs to.
 */
export interface KnowledgeEditorFrame {
  rootId: string;
  path: string;
  firstLine: number;
  lastLine: number;
  cursorLine: number | null;
}

/** The `knowledge.event` frame: the event rides WRAPPED (its own `type` is not the frame's). */
export interface KnowledgeEventFrame {
  event: KnowledgeEvent;
}

/**
 * One live change batch of a running root (`patch` event): the view's `KnowledgeGraphPatch` (`knowledge-graph-view`
 * `types.ts`), restated because the extension host cannot import that package. The webview hands this object straight to
 * the view's `applyGraphPatch`, so the compiler holds the two shapes together.
 */
export interface KnowledgeGraphPatch {
  rootId: string;
  /** The file refs the batch re-read. */
  files: string[];
  removedNodes: string[];
  upsertNodes: KNode[];
  removedEdges: Array<{ from: string; to: string; kind: string }>;
  upsertEdges: KEdge[];
  /** Refs whose judged knowledge no longer matches the file. */
  stale: string[];
  /** Every root-relative path changed since the root started running (the live overlay's set). */
  changed: string[];
  /** The root-relative paths edited or saved in THIS batch only (not cumulative): what the view marks as changed since the review. */
  edited?: string[];
}

/** A host → webview event on one stream (a review id, or a live subscription id). */
export type KnowledgeEvent =
  | { stream: string; type: "planned"; reply: KnowledgePlanReply }
  | { stream: string; type: "progress"; progress: ReviewProgress }
  // The run record of the review on this stream, at most 10 a second; the last one is always sent.
  | { stream: string; type: "run"; run: KnowledgeStoredRun }
  | { stream: string; type: "done"; rootId: string; report: ReviewReport; skipped?: KnowledgeSyncSkipped[] }
  // `error` is the reason shown to the person; the rest is the diagnostic detail the view's
  // *Copy details* carries (the stack, the extension build, the folder) — all logged host-side too.
  | { stream: string; type: "failed"; error: string; detail?: string; host?: string; rootPath?: string; code?: string }
  // A whole-graph refresh of a running root: its big arrays crossed as `knowledge.graphPart` frames under `loadId` ahead of this event,
  // which carries the head that completes them and how many items of each array were sent. An unchanged refresh sends neither.
  | { stream: string; type: "graphForwarded"; loadId: string; head: KnowledgeGraph; changed: string[]; parts: KnowledgePartCounts }
  // A running root's change batch: applied to the graph on screen (the whole graph follows at most every 30 s).
  | { stream: string; type: "patch"; patch: KnowledgeGraphPatch }
  // PRD 41 B6: the background indexer's level for the root on a live stream (L0–L3 ready, what runs, what waits).
  | { stream: string; type: "level"; status: IndexLevelStatus };
