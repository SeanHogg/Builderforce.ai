/**
 * The view's ONE port: `KnowledgeGraphSource` (PRD 38 §4.6). A host decides only where
 * files come from and where memory is persisted; the view never imports a host adapter.
 *
 * ── THE REVIEW CONFIRM HANDSHAKE ─────────────────────────────────────────────────
 * Review writes memory, so the confirm chip is mandatory (§4.3). The handshake is:
 *
 *   1. The view calls `review(req, ctl)` SYNCHRONOUSLY inside the person's click — a
 *      host whose picker needs a user gesture (`<input webkitdirectory>`) opens it there.
 *   2. The source walks the folder (`planReview`: a walk plus a manifest diff, no reads
 *      of unchanged files) and YIELDS `{ type: 'plan', plan, estimate? }`. The view
 *      renders the chip: files by pack, unchanged files, ≈ model calls (≈ cost when the
 *      estimate carries one).
 *   3. The source then AWAITS `ctl.confirm(plan)`. The view resolves it from the chip:
 *      Confirm → `true`; Cancel → `false`; *Re-review all* → `false`, after which the
 *      view starts a NEW review with `force: true` (the manifest is ignored, so every
 *      file is planned as changed).
 *   4. `false` ⇒ the source yields `{ type: 'cancelled' }` and returns, having written
 *      nothing. `true` ⇒ it runs `reviewDirectory`, yielding `{ type: 'progress' }` per
 *      step, then `{ type: 'done', report }`.
 *      A run that fails THROWS: any Error works; a `ReviewFailure` (`reviewFailure.ts`) also
 *      carries the host's stack / build / folder, which the failed chip's *Copy details* reports.
 *   5. `ctl.signal` aborts a running review (Stop). Facts already written stay; each
 *      file is written whole or not at all.
 *
 * A source that cannot review omits `review`; the view then offers no review control.
 */

import type { ReactNode } from 'react';
import type { CodeDossier, DossierFacet, ViewId, ViewSpec } from '@builderforce/agent-tools/knowledge';
import type {
    CallSite, Finding, KEdge, KNode, KnowledgeGraph, ReviewPlan, ReviewProgress as MemoryReviewProgress, ReviewReport,
} from '@seanhogg/builderforce-memory/knowledge';

import type { DomainLayout } from './domainsPort';
import type { AppliedFix, FixCheckResult, FixCheckUpdate, FixPreview, FixStepRequest, RecordedRun } from './fixPorts';
import type { LoadTrace } from './loadTraceTypes';
import type { AgentRunsPort, ReplicaState, ReviewRunsPort } from './runPorts';

import type { Commit, KnowledgeBaseline, KnowledgeSnapshot, SourceRange, SourceText } from './sourceTypes';

// The source / revision types live in `sourceTypes.ts`, the run ports in `runPorts.ts`; every name stays importable from here.
export type { Commit, KnowledgeBaseline, KnowledgeSnapshot, SourceRange, SourceReader, SourceReaderAt, SourceText } from './sourceTypes';
export type {
    AgentRunEvidence, AgentRunFile, AgentRunFinding, AgentRunReport, AgentRunSeverity, AgentRunsPort, AgentRunSummary, AgentRunTurn, AgentRunTurnKind,
    ReplicaState, ReviewAnalyzerTools, ReviewKeep, ReviewScheduleBlocked, ReviewScheduleLast, ReviewScheduleOutcome, ReviewScheduleRead, ReviewRunsPort, ReviewRunSummary, StoredReviewRun,
} from './runPorts';

export type LensId =
    | 'structure' | 'partitions' | 'duplication' | 'claims' | 'links' | 'unused' | 'security' | 'knowledge' | 'live' | 'compare';

/**
 * How the graph is drawn: the transit map (`transit`, flat or as 2.5D towers and pipes: a look
 * toggle inside the camera, not a camera of its own), the 2D graph, the WebGL 3D view (`3d`, the id
 * the old tower had, so a stored or deep-linked `3d` still opens the WebGL view), the folder mind
 * map, or the accessible list. A new camera is a value here plus a row in `surface/cameras.tsx`.
 */
export type ViewMode = ViewId;
export type { ViewSpec };

/** What a screenshot pinpointed: the AI read the image, the host matched the strings deterministically. */
export type PinpointResult = {
    description: string;
    anchors: { text: string; provenance: 'vision' }[];
    matches: { ref: string; why: string; provenance: 'exact' | 'catalog' | 'import' }[];
};

/**
 * `load`'s answer when the host holds no review of the root on THIS machine (PRD 41 A7): the view says
 * "Not reviewed on this machine" and offers Review, plus the server's copy when `canSeed`.
 */
export type NotReviewedHere = { notReviewedHere: { canSeed: boolean } };

export const isNotReviewedHere = (value: unknown): value is NotReviewedHere =>
    typeof value === 'object' && value !== null && 'notReviewedHere' in value;

/** Where the host's sync of a reviewed root stands: local against server, what was skipped, which sources exist. */
export type SyncStatus = {
    /** `edges` absent ⇒ not measured (a linked folder); `truncated` ⇒ the graph was cut short. */
    local: { files: number; edges?: number; docs: number; truncated?: boolean };
    server?: { files: number; edges?: number; docs: number; truncated?: boolean };
    /** The replica queue: what is still to send to the project. Absent ⇒ the root is not linked. */
    replica?: ReplicaState;
    /** Absent ⇒ unknown: no review recorded what it skipped (never read as "nothing skipped"). `bytes` absent ⇒ not measured. */
    skipped?: { path: string; bytes?: number; reason: string }[];
    sources: { id: 'code' | 'docs' | 'coverage' | 'usage' | 'traces' | 'openapi' | 'history' | 'owners'; state: 'collected' | 'estimated' | 'absent'; note?: string;
        /** Traces row: recorded runs read, when the newest started (ISO), and trace lines that could not be read. `absent` with `unparsed > 0` ⇒ files exist but nothing could be read. */
        runs?: number; latest?: string; unparsed?: number;
        /** Traces row: the host is running the project's tests to record traces now. */
        recording?: boolean;
        /** Traces row: how the last recording ended (exit code), or why none started. */
        lastRecording?: LastRecording }[];
};

/** Why a trace recording did not start. */
export type RecordTracesProblem = 'no-tests' | 'unsupported-runner' | 'failed-to-start' | 'dependencies-missing';

/** The last recording of a root: when it ended (or was refused), its exit code, or the problem. */
export type LastRecording = { at: string; exitCode?: number; problem?: RecordTracesProblem; runner?: string };

/** `recordTraces`' answer: the run started, or why not (a refusal is also on the Traces row's `lastRecording`). */
export type RecordTracesResult = { started: boolean; reason?: RecordTracesProblem | 'busy' | 'cancelled'; runner?: string };

export interface KnowledgeScopeSummary {
    rootId: string;
    title: string;
    packs: string[];
    lastReviewedAt?: string;
    /** The root has no local tree on this machine: the host draws it from the server's graph, read-only. */
    serverOnly?: boolean;
    readOnly?: boolean;
}

export interface KnowledgeSearchHit {
    ref: string;
    score: number;
    tier: string;
}

/** A place the host can review: its workspace, a folder upload, a connected drive… */
export interface ReviewTarget {
    id: string;
    kind: 'workspace' | 'upload' | 'drive' | 'folder';
    /** The host's own words for it (an account, a folder). The view supplies the kind's label. */
    title?: string;
}

export interface ReviewRequest {
    /** Re-review a known root. */
    rootId?: string;
    /** Review this target (from `targets()`). */
    target?: string;
    /** Let the host pick the directory (its default picker). */
    pick?: boolean;
    /** Ignore the manifest: plan every file as changed (*Re-review all*). */
    force?: boolean;
    /** "Use the server's copy": a local review that reads the project's extracted output first, so unchanged files cost no model call. */
    seed?: boolean;
    /** Retry (PRD 41 A8): these files failed before; the host owes them a review again, then the normal plan and confirm. */
    retry?: string[];
    /** Read the 90-day git history (default true). False: this review skips it, and its run record says so. */
    history?: boolean;
}

export interface ReviewEstimate {
    modelCalls: number;
    /** ≈ cost in USD, when the host can price the judgement pass. */
    costUsd?: number;
    /** The judgement pass runs on the person's own local model: no cost to show, only a note. */
    local?: boolean;
}

/** A file the review did not store, and why (`bytes` absent ⇒ not measured). */
export type SkippedFile = { path: string; bytes?: number; reason: string };

export type KnowledgeReviewEvent =
    | { type: 'plan'; plan: ReviewPlan; estimate?: ReviewEstimate }
    | { type: 'progress'; progress: MemoryReviewProgress }
    | { type: 'done'; rootId: string; report: ReviewReport; skipped?: SkippedFile[] }
    | { type: 'cancelled' };

export interface ReviewControl {
    /** Resolves when the person answers the confirm chip. `false` writes nothing. */
    confirm(plan: ReviewPlan, estimate?: ReviewEstimate): Promise<boolean>;
    signal: AbortSignal;
}

/** What a person may do to one stored fact. Absent when they may do nothing. */
export interface FactActions {
    /** Author or project admin only (PRD 38 §8.3); also removes the fact's relations. */
    delete?(): Promise<void>;
}

/** One relation a {@link KnowledgeGraphPatch} removes: the edge's identity in the graph. */
export interface KnowledgeEdgeKey { from: string; to: string; kind: string }

/**
 * One live change batch of a running root (`subscribeLive`'s `onPatch`): what the changed files' NEW extracted output adds,
 * replaces and drops, instead of a whole new graph. `files` are the file refs the batch re-read; `stale` the refs whose
 * judged knowledge no longer matches the file; `changed` every root-relative path changed since the root started running
 * (the live overlay's set). Bounded by the batch: whole-graph scores (importance, communities, findings) arrive with the
 * host's next full `graph`. Applied by `applyGraphPatch`. The VS Code host restates this shape (`knowledgeProtocol.ts`).
 */
export interface KnowledgeGraphPatch {
    rootId: string;
    files: string[];
    removedNodes: string[];
    upsertNodes: KNode[];
    removedEdges: KnowledgeEdgeKey[];
    upsertEdges: KEdge[];
    stale: string[];
    changed: string[];
    /** root-relative paths edited in this batch only */
    edited?: string[];
}

/** What a host hands with a patch: its own decoration of the patched graph (the editor's live overlay); absent ⇒ none. */
export type LiveGraphDecorate = (graph: KnowledgeGraph) => KnowledgeGraph;

/** Puts a request in the host's ONE composer: pre-filled for the person to send, or (`send: true`) submitted as a message. */
export type ComposeFn = (text: string, opts?: { send?: boolean }) => void;

/** One call a recorded run entered (`<root>/.builderforce/traces/<run-id>.jsonl`); the VS Code host restates this shape (`knowledgeProtocol.ts`). */
export interface RunTraceStep { path: string; fn?: string; line?: number; args?: Record<string, string>; ret?: string }
/** One recorded run: its id, when it started, and the calls it entered in order. */
export interface RunTrace { id: string; at: string; steps: RunTraceStep[] }
/** The root's recorded runs, oldest first, and how many trace lines the host could not read. */
export interface RunTraces { runs: RunTrace[]; skippedLines: number }

export interface KnowledgeGraphSource {
    scopes(): Promise<KnowledgeScopeSummary[]>;
    load(rootId: string, opts?: { focus?: string[]; maxNodes?: number }): Promise<KnowledgeGraph | NotReviewedHere | null>;
    /** Where this host can review. Absent or empty ⇒ `review({ pick: true })` only. */
    targets?(): Promise<ReviewTarget[]>;
    /** plan → confirm → run. Call it synchronously inside the user gesture (see the header). */
    review?(req: ReviewRequest, ctl: ReviewControl): AsyncIterable<KnowledgeReviewEvent>;
    /** The review as a watchable run (PRD 41 A8). Absent ⇒ no Run panel. (A sibling of `review`, which is the plan/confirm/run function.) */
    runs?: ReviewRunsPort;
    /** Recorded agent runs and their findings (PRD 46). Absent ⇒ no Agent runs drawer. */
    agentRuns?: AgentRunsPort;
    search?(rootId: string, q: string): Promise<KnowledgeSearchHit[]>;
    /**
     * Live updates of a root: `cb` gets a whole graph (the host's throttled full refresh), `onPatch` a bounded change batch
     * the view applies to the graph on screen (`applyGraphPatch`), with the host's decoration of the result.
     */
    subscribeLive?(rootId: string, cb: (g: KnowledgeGraph) => void, onPatch?: (patch: KnowledgeGraphPatch, decorate?: LiveGraphDecorate) => void): () => void;
    /**
     * A data source's files of the root changed (a trace was written, coverage landed): `cb` runs and the Sync status and recorded runs are worth re-reading.
     * Independent of the live session (it works for a root that is not Running); returns the unsubscribe. Absent ⇒ never pushed.
     */
    onSourcesChanged?(rootId: string, cb: () => void): () => void;
    /** The runs recorded under the root's `.builderforce/traces/`, oldest first (feeds Simulate's transitions and recorded values). Absent ⇒ no traces. */
    runTraces?(rootId: string): Promise<RunTraces>;
    /**
     * Runs the project's own tests with a trace recorder injected (no AI, no project change); the Traces row's Turn on / Record again.
     * The host refreshes the sync status as the run starts and ends. Absent ⇒ this host cannot record (the browser): no button.
     */
    recordTraces?(rootId: string): Promise<RecordTracesResult>;
    /** Ends the root's running recording (the test run is terminated), so a run that hangs can always be stopped. Absent ⇒ no Stop button. */
    stopRecording?(rootId: string): Promise<void>;
    /**
     * The host builds nothing until the person presses Run (VS Code: building a large root blocks the editor). Opening the
     * view paints `lastSeen` or a Run card; Run loads the root once and starts `subscribeLive`. Absent ⇒ the view loads on open.
     */
    runGated?: boolean;
    /** Scan this host's selected root when the person presses Run. */
    scanOnRun?: boolean;
    rememberFact?(fact: { content: string; ref: string; rootId: string }): Promise<void>;
    /** The actions this viewer has on a fact node; `undefined` when they have none. */
    factActions?(ref: string): Promise<FactActions | undefined>;
    /** The graph a Compare lens reads as "before", when the host keeps one (web: the
     *  root's previous review, `GET …/knowledge-graph?at=<previousDigest>`). */
    baseline?(rootId: string): Promise<KnowledgeBaseline | null>;
    /**
     * A source that already HOLDS its graph (a tool result, an analysis report): the view
     * paints it on the first render and never loads. `scopes`/`load` still answer for it.
     */
    snapshot?: KnowledgeSnapshot;
    /**
     * The scopes and the graph this host showed last time, painted on the first frame while the fresh
     * read runs. Absent ⇒ the view starts empty. Must be fast (a local read) and never throw. The HOST
     * remembers on its own after each successful full `load` it serves.
     */
    lastSeen?(): Promise<{ scopes: KnowledgeScopeSummary[]; rootId: string; graph: KnowledgeGraph } | null>;
    /** Where a finding was seen: line ranges and an excerpt, when the host knows them. */
    evidence?(finding: Finding, side: EvidenceSide): FindingEvidence[];
    /** Finds the code behind a screenshot (vision read, then deterministic matches). Absent ⇒ no pinpoint input. */
    pinpoint?(image: Blob, rootId: string): Promise<PinpointResult>;
    /** The commits of the root, for the time slider and the changed set. Absent ⇒ no slider. */
    history?(rootId: string): Promise<{ commits: Commit[] }>;
    /**
     * Folder actions on a review root (PRD 41 A9). `exclude` appends the folder to the root's `.builderforce/ignore` and nothing else;
     * the view then starts the normal plan, estimate, confirm Re-review itself. A refusal rejects with a message already in the person's
     * language. Absent ⇒ the stray-copy card is not drawn.
     */
    folders?: { exclude(rootId: string, path: string): Promise<void> };
    /** Local against server counts, skipped files and data sources. Absent ⇒ no Sync panel. */
    syncStatus?(rootId: string): Promise<SyncStatus>;
    /** Retry upload: forget the root's recorded upload failures and send its queue now. Present only on a host that has a replica to pump (any host with a replica: an editor, the web, Rovr); absent ⇒ no Retry. */
    retrySync?(rootId: string): Promise<void>;
    /** Where this host builds the graph it hands `load`: its own store (`local`, an editor: PRD 41 A7) or the platform (`server`). Named in the copied diagnostics; a server map in an editor is a defect they flag. Absent ⇒ not said. */
    mapSource?: 'local' | 'server';
    /** A deterministic codemod for a finding (unused-export, unused-file). Absent ⇒ Resolve prompts the agent. */
    applyFix?(finding: Finding): Promise<AppliedFix>;
    /**
     * The finding kinds `applyFix` handles beyond the builtin codemods (`surface/codemods.ts`).
     * Absent ⇒ only the builtin rows. A kind not listed here is sent to the agent.
     */
    applyFixKinds?: readonly string[];
    /** Runs the four checks of a fix (`FIX_CHECK_IDS`), reporting each as it settles. Absent ⇒ the step goes to the agent. */
    runFixChecks?(req: FixStepRequest, onUpdate: (update: FixCheckUpdate) => void): Promise<FixCheckResult[]>;
    /** What a fix would change, before it is applied (files, and lines when the host can tell). Absent ⇒ the preview lists the finding's files. */
    previewFix?(finding: Finding): Promise<FixPreview | null>;
    /** Records a finding as resolved. Absent ⇒ the step goes to the agent. */
    markResolved?(finding: Finding): Promise<void>;
    /** Reverts an applied fix. Absent ⇒ the step goes to the agent. */
    undoFix?(req: FixStepRequest): Promise<void>;
    /** Organize by domain: the proposed folder layout of one root-relative folder. Absent ⇒ no Domains drawer. */
    domains?(rootId: string, folder: string): Promise<DomainLayout>;
    /** Applies the named domains of the host's own proposal (ids, never paths); the host branches, records and gates it on trust. */
    organizeDomains?(rootId: string, folder: string, accept: string[]): Promise<AppliedFix>;
    /** Reverts what `organizeDomains` returned (its `fixId`). */
    undoOrganize?(rootId: string, fixId: string): Promise<void>;
    /** The values recorded along a path's stops (arguments, returns, payload sizes) and argument presets. Absent ⇒ Simulate edits nothing. */
    recordedValues?(rootId: string, stopIds: string[]): Promise<RecordedRun | null>;
    /**
     * Performs one HTTP request for the API drawer's sandbox (*Try it · Send*). The HOST performs it (an
     * editor has no webview CORS problem) and enforces WHERE it may go: it rejects a request outside
     * localhost and its configured dev origins, with an Error whose message the drawer shows. Absent ⇒ the
     * drawer offers no Send (a web host without a safe server-side proxy), only copy-as-curl.
     */
    tryRequest?(req: TryRequest): Promise<TryResponse>;
    /**
     * The definitions (classes, functions, methods) in some files of the root, read when the map goes inside a
     * package: the stored graph holds files only, so symbols are loaded lazily and never stored. The view asks
     * for at most 200 file refs at a time (`SYMBOL_FILES`). Absent ⇒ a host without file contents (the web): the
     * map's levels below a package show files and say so.
     */
    symbolsOf?(rootId: string, fileRefs: string[]): Promise<SymbolRecord[]>;
    /**
     * Some lines of one source file of the root (PRD 43 B1a rule 9, the code band): `path` is root-relative, `range`
     * 1-based and inclusive. The HOST validates the path (inside the root, a code file) and caps the size; null when it
     * refuses or the file is gone. The code text is never in the graph. Absent ⇒ the code band shows `path:line` and
     * "Open at line" only.
     */
    readSource?(rootId: string, path: string, range: SourceRange): Promise<SourceText | null>;
    /**
     * `readSource` as the file was at a commit (PRD 43 Part C, C8 "source at a revision"): `rev` is a commit sha. The HOST
     * validates `path` like `readSource` (a safe root-relative path, the size cap; it does not require a code file) and validates `rev` (a hex
     * sha of 7-64 chars; never a ref expression, never anything starting with '-'). null when it refuses or the file did
     * not exist at that commit. Absent ⇒ the code pane shows today's file and says the old one is not available.
     */
    readSourceAt?(rootId: string, path: string, rev: string, range: SourceRange): Promise<SourceText | null>;
    /** The code dossier of a node (who / what / where / when / why / how, each answer with its evidence), derived on the host and never by a model. Absent ⇒ no six-questions section on the card. */
    dossier?(rootId: string, scope: string, facets?: DossierFacet[]): Promise<CodeDossier>;
    /** The host's timings of the calls the first paint waits on, and the phase a running load is in. Absent ⇒ the view's own timeline only. */
    loadTrace?(): Promise<LoadTrace>;
    /**
     * The view reports a DECISION it made (the gate chose idle or paint, the lastSeen outcome and why, the root it chose,
     * Run pressed) so first-load triage records the why, not only the calls. Set by the view's timed wrapper; a host leaves it unset.
     */
    decision?(d: LoadDecision): void;
}

/** One decision of the first load (`useKnowledgeGraph`): its kind, the reason in a few words, and the root it concerns. */
export interface LoadDecision {
    kind: 'lastSeen' | 'root' | 'gate' | 'run' | 'paint' | 'error';
    reason: string;
    rootId?: string | undefined;
}

/** What the host's editor shows of a file of the root on show (root-relative `path`, 1-based lines): the code band follows it. */
export interface EditorView { path: string; firstLine: number; lastLine: number; cursorLine: number | null }

/** One definition. `ref` names it (`<file ref>#<name>`); `parent` is its file's ref, or its class's ref for a member. */
export interface SymbolRecord {
    ref: string;
    name: string;
    kind: 'class' | 'function' | 'method' | 'interface' | 'type' | 'enum' | 'const' | 'struct' | 'trait' | 'module' | (string & {});
    parent: string;
    /** 1-based. */
    line: number;
    exported: boolean;
    /**
     * The symbol-level edges that START here (PRD 43 P0b; the VS Code host's `KnowledgeSymbolRelation`): `kind` is one of
     * memory's `SYMBOL_EDGE_KINDS`, `to` a ref (exact, or `<file ref>#<name>` without `@line`, or an external), `sites`
     * every call site of a `calls` edge. Absent when the host sends none.
     */
    relations?: { kind: string; to: string; sites?: CallSite[] }[];
}

/** One sandbox request. `url` is absolute: the base URL the person typed plus the route. */
export interface TryRequest {
    method: string;
    url: string;
    headers?: Record<string, string>;
    body?: string;
}

/** What came back. `body` is text (the host caps its size); `ms` is the round trip. */
export interface TryResponse {
    status: number;
    headers: Record<string, string>;
    body: string;
    ms: number;
    /** The host stopped reading at its size cap. */
    truncated?: boolean;
}

/** Which graph a finding came from: the current one, or Compare's "before". */
export type EvidenceSide = 'current' | 'baseline';

/** A line range in a source. `openable: false` ⇒ the host cannot open it (an old revision
 *  it no longer has); `href` is then the fallback link, when there is one. */
export interface SourceLocation {
    path: string;
    startLine: number;
    endLine: number;
    /** The revision the range belongs to, when it is not the working tree. */
    revision?: string;
    openable?: boolean;
    href?: string;
}

export interface FindingEvidence {
    /** The item's own name (a symbol, a dependency). */
    label?: string;
    locations: SourceLocation[];
    excerpt?: string;
}

/** The host's side panel (web: SlideOutPanel). Absent ⇒ the package's own sheet. */
export interface KnowledgePanelRenderProps {
    open: boolean;
    title: string;
    onClose(): void;
    children: ReactNode;
    /** Actions pinned to the panel header, before its close button (icon buttons: Resolve, Copy diagnostics, …). */
    headerActions?: ReactNode | undefined;
}

export type KnowledgePanelRenderer = (props: KnowledgePanelRenderProps) => ReactNode;

/** The host's destructive confirmation (web: `useConfirm`). Absent ⇒ an inline two-step. */
export type KnowledgeConfirm = (message: string) => Promise<boolean>;

// Evidence re-verification: busts the verify cache (content-hash key) so the pre-push
// gate re-runs checks against the repaired install instead of replaying a stale record.
