import { B as BrainTraceEvent, U as UsageSurface, a as BrainMessage, P as PackageDirProbe } from './handOffParallelism-8KHS2MMg.cjs';
import { L as LocalRuntimeId, b as LocalEndpoint, a as LocalRuntimeProbe, c as LocalModel, O as OnDeviceRuntimeId } from './probe-qyswQE8J.cjs';
import { EvermindRecallResult } from '@seanhogg/builderforce-memory/evermind';
import { ConsolidateOptions, ConsolidatedMemory, WorkingMemorySnapshot } from '@seanhogg/builderforce-memory/working';

/**
 * text-scan.ts - the ONE runtime-neutral line scanner behind `search_code` for every host that
 * has no ripgrep: a breadth-first walk over a {@link WorkspaceFs}, smart case, regex with a
 * literal fallback, binary skip, per-file byte cap, bounded files and matches. Extracted from
 * `node-text-search.ts` `walkSearch` so the cloud, the browser canvas and the tests scan the
 * same way the editor does. The Node ripgrep backend imports the pattern helpers from here.
 */
/** Why an operation on a workspace file failed. The ONE vocabulary every host's file tools share. */
type FileErrorCode = "not_found" | "is_directory" | "outside_root" | "too_large" | "no_match" | "ambiguous" | "unsupported" | "invalid" | "io";
/** What a search answered. */
interface ScanResult {
    ok: boolean;
    query?: string;
    total?: number;
    truncated?: boolean;
    matches?: Array<{
        path: string;
    } & Record<string, unknown>>;
    error?: string;
    code?: FileErrorCode;
}

/**
 * The symbol vocabulary every parser in `/parse` speaks: what a definition is, what one looks like, and the
 * per-file cap. The regex fallback (`symbols.ts`) and the tree-sitter extractor (`node/node-tree-sitter.ts`)
 * both produce these shapes, so a consumer never learns which parser read a file. Pure types and constants.
 */
/** What a definition is. `heading` is a Markdown section, `table` a SQL object. */
type SymbolKind = "function" | "method" | "field" | "class" | "interface" | "type" | "enum" | "const" | "struct" | "trait" | "module" | "table" | "heading";

/**
 * Model roles — WHAT KIND OF CALL this is, so routing can pick a model suited to the
 * work instead of one global provider order for every call.
 *
 * A closed set of CALL-PURPOSE tags, orthogonal to the arc stage (idea/make/run/
 * measure/reach) a canvas session reports: a role changes within a single run — a
 * coding agent that delegates a read-only investigation is still one "make"-stage
 * session, but the delegated call is `explore`, not `code`.
 *
 * Lives in this zero-dependency package because every surface that declares
 * `spawn_agent` (the cloud engine, the extension host) needs the SAME vocabulary. The
 * api adds the objective each role implies on top (`api/src/application/llm/modelRoles.ts`).
 */
type ModelRole = "plan" | "code" | "review" | "verify" | "explore" | "chat" | "utility";

/**
 * The shell's per-call options and its BACKGROUND job shapes — split from
 * `capabilities.ts` (already the whole capability catalog) because they are one
 * subsystem: Stop reaching the process (`signal`), and a long command that runs on
 * while the agent keeps working (`start` → `poll` → `kill`).
 */
interface ShellRunOptions {
    /**
     * The directory the command runs in: a WORKSPACE-RELATIVE path, already validated by the
     * tool (no `..`, not absolute, no shell metacharacters). The host spawns the command with
     * that working directory — the command text is never prefixed with a `cd`, because `cd X &&
     * cmd` is not one language (Windows PowerShell 5.1 cannot parse `&&`). Omitted ⇒ the
     * workspace root. A host whose transport cannot take a working directory scopes the command
     * itself, behind its own adapter.
     */
    cwd?: string;
    /**
     * The run's (or the step's) cancel signal. Aborting it kills the command — its whole
     * process tree — and the result comes back `{ ok: false, aborted: true }`. A shell that
     * cannot kill simply finishes; the caller still drops the late result.
     */
    signal?: AbortSignal;
    /** Run it even when the shell holds a cached result of the same read-only command (`run_command` `fresh`). */
    fresh?: boolean;
}
type ShellFailureCode = 'invalid' | 'refused' | 'aborted' | 'timeout' | 'not_found' | 'unsupported' | 'command_failed';
/** A background job's state as `poll` / `kill` report it. */
interface ShellJobStatus {
    ok: boolean;
    id: string;
    status: "running" | "exited" | "killed" | "unknown";
    exitCode?: number;
    /** The tail of the combined stdout/stderr, bounded by the shell. */
    output?: string;
    /** True when earlier output was dropped from the bounded buffer. */
    truncated?: boolean;
    /** A finished job's full output, retained for `output_filter`. */
    outputId?: string;
    error?: string;
    code?: ShellFailureCode;
}
interface ShellJobStart {
    ok: boolean;
    id?: string;
    error?: string;
    code?: ShellFailureCode;
}

/**
 * The `local.research` capability — a LOCAL model on the developer's machine that reads
 * files and answers the paid model's question about them (`local_research`).
 *
 * The surface owns everything machine-specific: which local runtime serves (the hybrid
 * local tier — the native `bfi` engine first, Ollama last), how a file is fingerprinted, and where
 * the answer cache persists. The tool (`local-research-tool.ts`) owns the policy: which
 * files to read, the excerpt budget, the time limit, and the cache key. Runtime-agnostic.
 */
/** One message the local model is sent. */
interface LocalResearchMessage {
    role: "system" | "user";
    content: string;
}
/** What a cached answer is valid for: a file's identity at the moment it was read. */
interface ResearchFileFingerprint {
    path: string;
    mtimeMs: number;
    size: number;
}
/** The surface's answer cache (persisted, bounded). Keys are opaque to the store. */
interface ResearchAnswerStore {
    get(key: string): Promise<string | undefined>;
    set(key: string, answer: string): Promise<void>;
}
interface LocalResearchCapability {
    /** One non-streaming completion on a LOCAL model only — never the gateway. Throws when
     *  nothing on this machine can serve, or on `signal`. */
    complete(messages: readonly LocalResearchMessage[], signal: AbortSignal): Promise<string>;
    /** mtime + size per readable file; a path that is missing or not a file is omitted. */
    fingerprint(paths: readonly string[]): Promise<ResearchFileFingerprint[]>;
    /** The answer cache. Absent ⇒ every call asks the model. */
    readonly cache?: ResearchAnswerStore;
    /** Wall-clock budget for the model call (default in the tool). */
    readonly timeLimitMs?: number;
}

/**
 * knowledge/viewSpec.ts — what to show in the visualizer (docs/specs/code-dossier.md §3). Defined here because the tools that
 * carry it live in agent-tools; `knowledge-graph-view` re-exports it. `parseViewSpec` is the ONE validator for tool arguments
 * and URL intents. Pure; Worker- and browser-safe.
 */
declare const VIEW_IDS: readonly ["transit", "system", "graph", "3d", "map", "heat", "style", "features", "sequence", "flow", "list"];
type ViewId = (typeof VIEW_IDS)[number];
declare const HEIGHTS: readonly ["loc", "parts", "changes"];
declare const REPLAY_MODES: readonly ["live", "commit", "range"];
type ReplayMode = (typeof REPLAY_MODES)[number];
/** Timeline position on the Agent World shell (§4.7). */
interface ViewSpecReplay {
    mode: ReplayMode;
    commit?: string;
    from?: string;
    to?: string;
}
/**
 * Which chat the world focuses (eye / dim). A string is a chat id; an object may also
 * name whether that chat is being watched.
 */
type ViewSpecChat = string | {
    id: string;
    watch?: boolean;
};
/** Which agents the world shows. A string list, or a focus plus an optional allow-list. */
type ViewSpecAgents = string[] | {
    ids?: string[];
    focus?: string;
};
interface ViewSpec {
    title: string;
    say?: string;
    view: ViewId;
    /** NodeRef: drill to it. */
    scope?: string;
    /** NodeRef: select it (opens its card). */
    select?: string;
    line?: number;
    /** NodeRefs. */
    highlight?: string[];
    dimOthers?: boolean;
    /** A LensId. */
    lens?: string;
    /** A MetricId (owner, churn, …). */
    colourBy?: string;
    height?: (typeof HEIGHTS)[number];
    pieces: string[];
    /** Chat the shell focuses (Needs you / Chats). */
    chat?: ViewSpecChat;
    /** Agents the shell shows or follows. */
    agents?: ViewSpecAgents;
    /** Live / commit / range replay on the timeline. */
    replay?: ViewSpecReplay;
}

/** The code dossier's contract (docs/specs/code-dossier.md §1): six interrogatives, every answer with its evidence. Pure. */

declare const DOSSIER_FACETS: readonly ["who", "what", "where", "when", "why", "how"];
type DossierFacet = (typeof DOSSIER_FACETS)[number];
type EvidenceSource = 'codeowners' | 'git' | 'commit' | 'ticket' | 'adr' | 'doc-comment' | 'readme' | 'doc-mention' | 'test-name' | 'entry-point' | 'route' | 'deploy' | 'schedule' | 'layer' | 'community' | 'system' | 'path' | 'export' | 'schema' | 'glossary' | 'call-graph' | 'external' | 'pattern' | 'concurrency';
interface DossierEvidence {
    source: EvidenceSource;
    /** A NodeRef, root-relative path, commit sha, or URL. */
    ref: string;
    /** 1-based. */
    line?: number;
    /** ISO time, for git/commit evidence. */
    at?: string;
    /** Verbatim, at most 200 characters. */
    excerpt?: string;
}
interface DossierAnswer {
    facet: DossierFacet;
    /** Answer kind, e.g. `who.owner`; also the label key under `dossier.answers.<id>`. */
    id: string;
    /** Values the label template interpolates (spec §11). */
    params: Record<string, string | number>;
    /** At least one. */
    evidence: DossierEvidence[];
    /** `declared` = a human wrote it; `derived` = computed. */
    basis: 'declared' | 'derived';
    /** 0..1, rank inside its facet. */
    weight: number;
    view?: ViewSpec;
}
type DossierGapReason = 'no-history' | 'no-text' | 'not-found' | 'not-applicable';
interface DossierGap {
    facet: DossierFacet;
    reason: DossierGapReason;
}
interface CodeDossier {
    version: 1;
    rootId: string;
    /** The NodeRef the dossier is about. */
    scope: string;
    label: string;
    /** Sorted by facet order, then weight descending. */
    answers: DossierAnswer[];
    /** One per wanted facet that has no answer. */
    gaps: DossierGap[];
    basis: {
        graphVersion: string;
        headSha?: string;
        historyCommits: number;
        historySince?: string;
    };
}

/** The capability shapes behind `code_dossier` and `visualizer_show` (they live with their owners, as `research-capability.ts`). */

interface DossierArgs {
    scope?: string;
    facets?: readonly DossierFacet[];
    rootId?: string;
}
interface DossierCapability {
    dossier(args: DossierArgs): Promise<CodeDossier>;
}
/** `pending`: refs the view accepted on a truncated graph but could not confirm are lit (not in `drawn`); absent when none. */
interface ViewDrawn {
    drawn: number;
    missing: string[];
    pending?: string[];
}
interface VisualizerViewCapability {
    show(spec: ViewSpec): Promise<ViewDrawn>;
}

/**
 * Runtime capabilities — the contract between a surface (where an agent runs) and
 * the tools it can offer.
 *
 * A {@link ToolDefinition} declares which capabilities it `requires`; a surface
 * (cloud Worker, cloud Container, on-prem Node) supplies a {@link CapabilityProvider}
 * that advertises which capabilities it can actually back. The {@link ToolRegistry}
 * offers a tool to a surface ONLY when that surface advertises every capability the
 * tool needs — so a tool set is never hand-maintained per surface, and surfaces
 * differ only by *what they can physically do*, never by a curated allow-list.
 *
 * **Capability gating vs. authorization policy are ORTHOGONAL LAYERS (not competing
 * models).** A `Capability` answers "can this SURFACE physically perform this op" (no
 * shell in a Worker → no `shell` cap). It is NOT an authorization decision. On-prem
 * additionally runs an authorization PIPELINE (owner-only / subagent-depth / group /
 * profile allow-lists) that answers "is THIS caller allowed to use this tool here."
 * The convergence (PRD 12) keeps BOTH as layers: a tool gains `requires: Capability[]`
 * for physical backing, while the surface keeps applying its policy pipeline as a
 * decorator on top. They never merge — capability is about the machine, policy is
 * about the caller — so adopting the shared contract on-prem loses no authorization.
 *
 * This module is deliberately runtime-agnostic: no `node:*`, no Cloudflare `Env`,
 * no `pi-agent-core`. It is imported verbatim by both the Cloudflare Worker `api`
 * package and the Node `agent-runtime` package, so it must type-check and bundle
 * under both `moduleResolution: bundler` and `NodeNext`.
 */

/**
 * The set of capabilities a tool can require / a surface can provide. Adding a new
 * capability here is the ONLY place a new class of tool↔surface gating is declared
 * (Open/Closed: register a tool against an existing capability without editing any
 * dispatch switch).
 */
type Capability = 
/** List + read the working tree. */
"repo.read"
/** Indexed code search across the whole tree. A DISTINCT capability from read:
 *  a surface with a real shell (the Container) greps natively and intentionally
 *  does not back the indexed searcher, so this gates `search_code` separately. */
 | "repo.search"
/** A DEFINITION index over the tree — symbol name → file:line — backing `find_symbol`
 *  and `file_outline`. Separate from `repo.search` because it needs a maintained index
 *  (a surface on a real disk keeps one warm; a git-over-HTTP surface has none), and a
 *  surface that cannot back it must not advertise tools that promise "one instant call". */
 | "repo.symbols"
/** Semantic code search and repo mapping — powered by a local embeddings index (a warm
 *  local index: Builderforce Desktop). Distinct from `repo.search` because it answers
 *  questions phrased in words ("where do we enforce plan limits?") by meaning, not
 *  exact substring. */
 | "repo.semantic"
/** LLMLingua-2 compression of prose (`read_compressed`). Split from `repo.semantic`
 *  because the service backs it only when built with the compressor, which its health
 *  probe reports — a surface advertises it only while `semantic.compress` is present. */
 | "repo.compress"
/** A LOCAL model on this machine that reads files and answers a question about them
 *  (`local_research`) — free tokens beside the paid model. Backed by
 *  {@link LocalResearchCapability}; advertised only while a local runtime can serve. */
 | "local.research"
/** Create / update whole files in the working tree (committed or on disk). */
 | "repo.write"
/** Surgical in-place string edits. Separate from write so a surface can offer whole
 *  -file writes without the edit op (e.g. the container image, which only commits). */
 | "repo.edit"
/** Delete files from the working tree. Separate from write so a surface can offer
 *  write without delete (e.g. a container image that implements commit but not rm). */
 | "repo.delete"
/** Run a real shell command in the checked-out repo (only true Linux processes). */
 | "shell"
/** BACKGROUND shell jobs (`ShellCapability.start` / `poll` / `kill`): `command_status`
 *  and `command_stop`. Separate from `shell` so a surface whose shell runs only in the
 *  foreground never advertises two tools it cannot back. */
 | "shell.jobs"
/** RETAINED command outputs (`ShellCapability.output`): `output_filter` greps / heads / tails
 *  a finished command's full output by its `outputId` instead of re-running it. Separate
 *  from `shell.jobs` because a sandbox with a job table need not keep outputs. */
 | "shell.outputs"
/**
 * PUBLISH work from the checked-out repo: commit, push, open a pull request.
 *
 * Split from `shell` even though it is implemented with one, because the two answer
 * different questions. `shell` asks "is there a process that can run a command"; this
 * asks "may this surface move work out of the working tree and onto a remote" — a
 * governance question with a different answer per surface, and one whose blast radius
 * ends at someone else's `main` rather than at the run.
 *
 * The CLOUD surfaces deliberately do NOT back it. They already publish, by a different
 * mechanism: a durable-surface write IS a commit (the provider returns a `commitUrl`)
 * and `cloudAgentEngine` opens the pull request when the run finishes. Advertising
 * these tools there would offer a second, unimplemented route to the same act — and
 * because the container derives its schema from its capabilities, a tool its image has
 * no handler for 400s mid-run.
 */
 | "git.write"
/** Manage long-lived background processes spawned by `shell`. */
 | "process"
/** Statically validate written config (JSON/YAML) WITHOUT a shell. */
 | "static-check"
/** Escalate to a human and block until answered (approval / question / feedback). */
 | "human"
/**
 * Record a change on the TICKET'S PRD — the shared spec every agent on the ticket
 * reads. Separate from `repo.write` because it is not a file write: the PRD lives in
 * the platform's spec store (and is mirrored onto the ticket branch by the surface),
 * so a surface backs this only when it can reach that store. A surface that hands the
 * agent a PRD in its prompt but cannot back this leaves the agent able to READ the
 * shared spec and unable to correct it.
 */
 | "prd.write"
/** Persist / recall cross-run knowledge (memory, handoff, project knowledge). */
 | "memory"
/** Search workspace Markdown notes and read their line ranges. */
 | "workspace.memory"
/** Authoritatively DELETE a stored memory entry. Split from `memory` for the same
 *  reason `web.search` is split from `web`: a surface can back recall/remember
 *  without a real erase (the on-prem SSM store SUPERSEDES a belief rather than
 *  deleting it), so a surface advertises this only when `forget` truly removes. */
 | "memory.forget"
/** Claim shared resources and read/write the run's shared workspace, so concurrent
 *  agents on one ticket can serialize conflicting work instead of clobbering it. */
 | "coordinate"
/** Fetch a known URL's content. */
 | "web"
/** Search the public web (needs a search backend; separate from plain fetch). */
 | "web.search"
/** Delegate part of the task to a SUB-AGENT: a child run with its own isolated
 *  transcript that reports back only its answer. Backed by
 *  {@link OrchestrationCapability}; the surface decides whether it can afford a
 *  nested run at all (a per-tick durable surface and a long-lived container do
 *  not answer that the same way), which is why this is a capability and not a
 *  tool everyone gets. */
 | "orchestrate"
/** Run SEVERAL sub-agents side by side (`spawn_agents`) on the `orchestrate` backing.
 *  Its own capability because "can run a child" does not imply "can run four at
 *  once in one tree": that also needs scoped writers and serialized commits, which a
 *  surface backs or does not. The editor runs its own fan-out outside the registry. */
 | "orchestrate.fanout"
/** The surface runs its children IN THE BACKGROUND: `spawn` returns a handle at once,
 *  the parent keeps working, and it can wait for, redirect and stop its children
 *  (`wait_agents` / `message_agent` / `stop_agent`). Backed by
 *  {@link OrchestrationCapability.live}. A surface that runs a child inside the spawn
 *  call (the images) does not grant it. */
 | "orchestrate.live"
/** Send messages on a docked channel (Slack/Discord/Telegram/…). */
 | "message"
/** Render / generate media (image, tts, canvas). */
 | "media"
/** Propose a reusable SKILL from what this run learned. Distinct from `memory`:
 *  a memory is a fact the agent recalls, a skill is a PROCEDURE another agent
 *  follows, and it reaches other runs only after a human approves it. */
 | "skill.author"
/** The deterministic code dossier of a scope (`code_dossier`): who/what/where/when/why/how with evidence. */
 | "knowledge.dossier"
/** Put a view on the host's code visualizer (`visualizer_show`). */
 | "visualizer.view";
/** A capability-scoped service. Each concrete capability interface extends this so
 *  the registry can reason about providers uniformly. Marker only — no members. */
/** List/read/search the working tree. Backed by git-over-HTTP (cloud) or disk (Node). */
interface RepoReadCapability {
    /** List working-tree files. `subdir` scopes to a folder; `glob` filters by name
     *  (e.g. `ROADMAP.md`, `**\/*.test.ts`) — case-insensitive, and a slash-free glob
     *  matches the basename at any depth. A `glob` also bypasses the big-repo directory
     *  summary so a matched file is always returned in full. */
    listFiles(subdir?: string, glob?: string, opts?: RepoListOptions): Promise<RepoListResult>;
    readFile(path: string): Promise<RepoReadResult>;
    /** Search the tree for `query`. Pass `scope` (a repo-relative subdirectory) to
     *  restrict the search — essential on a large monorepo where an unscoped walk can
     *  be truncated before it reaches the relevant subtree. `opts.signal` stops this one
     *  search (a caller's deadline or the run's Stop): a surface that spawns a searcher
     *  kills it. */
    searchCode(query: string, scope?: string, opts?: {
        signal?: AbortSignal;
    }): Promise<RepoSearchResult>;
}
/** Look up where symbols are DEFINED (capability `repo.symbols`). The surface owns the
 *  index — how it is built, kept fresh and persisted; the tool only asks it. */
interface RepoSymbolsCapability {
    /** Definitions whose name matches `query` (case-insensitive; exact matches first).
     *  `scope` narrows to a repo-relative subdirectory, `kind` to one {@link SymbolKind}. */
    find(query: string, opts?: {
        scope?: string;
        kind?: SymbolKind;
        limit?: number;
        staleOk?: boolean;
    }): Promise<SymbolFindResult>;
}
/** Semantic code search and repo mapping (capability `repo.semantic`). Powered by a local
 *  embeddings index — the surface owns the index and its persistence; the tool only asks it.
 *  Distinct from `repo.search` because it answers questions phrased in words by meaning. */
interface RepoSemanticCapability {
    /** Search code by MEANING, not exact substring. Returns whole functions/classes ranked
     *  by identifier-aware keyword match plus local embeddings. */
    search(query: string, opts?: {
        scope?: string;
        limit?: number;
    }): Promise<SemanticSearchResult>;
    /** Get the repository's shape: files ordered by how much the rest of the code depends on
     *  them, each with its most-referenced definitions. */
    repoMap(opts?: {
        focus?: string[];
        maxTokens?: number;
        query?: string;
    }): Promise<RepoMapResult>;
    /** LLMLingua-2 token compression of large prose (PRD C8). Present only when the backing
     *  service reports the compress feature — callers feature-detect, never assume it.
     *  `rate` is the share of tokens to keep (0..1). Code fences, paths and numbers are
     *  never altered by the service. Gate use on cost lever `c8_token_compression`. */
    compress?(text: string, rate: number): Promise<CompressResult>;
    /** The host's cost-lever C4 decision (`isCostLeverOn(env, "c4_adaptive_context", tenantId)`).
     *  When true, `semantic_search` without an explicit `limit` sends only as many hits as
     *  {@link chooseK} judges the score distribution needs. Absent/false = the fixed default. */
    readonly adaptive?: boolean;
}
/** Mutate the working tree. The provider owns the side effects of a write —
 *  commit/disk-write AND the run bookkeeping (tracking written paths, recording a
 *  file-change event) — so a tool stays a thin schema + result shaper. */
interface RepoWriteCapability {
    writeFile(path: string, content: string, summary?: string): Promise<RepoWriteResult>;
    deleteFile(path: string, reason?: string): Promise<RepoDeleteResult>;
    /** In-place edit: replace `oldString` with `newString` in an existing file
     *  (surgical change, no full rewrite). `replaceAll` replaces every occurrence;
     *  otherwise `oldString` must be unique. Shares the same bookkeeping as writeFile. */
    editFile(path: string, oldString: string, newString: string, replaceAll?: boolean): Promise<RepoEditResult>;
}
/** Fetch / search the public web. The two halves are still gated SEPARATELY — `fetch`
 *  by capability `web`, `search` by `web.search` — because they need different
 *  backings: fetching a known URL is just an HTTP client, while search needs a
 *  search-engine vendor. `search` stays OPTIONAL for surfaces that wire no vendor at
 *  all (the registry then never surfaces `web_search`); the cloud surface always wires
 *  one, because a keyless encyclopedic vendor is the floor beneath every BYO key. */
interface WebCapability {
    fetch(url: string): Promise<WebFetchResult>;
    search?(query: string): Promise<WebSearchResult>;
}
/** Run a real shell command. Present only on surfaces with a true process (the
 *  cloud Container, on-prem Node) — never on the bare Worker/DO. */
interface ShellCapability {
    run(command: string, opts?: ShellRunOptions): Promise<ShellResult>;
    /** A host can apply its configured approval or allowlist policy before a command is launched. */
    authorize?(command: string, options: ShellRunOptions): Promise<{
        allowed: boolean;
        reason?: string;
    }>;
    /**
     * The run's default checkout, when the workspace root CONTAINS checkouts rather than
     * being one — resolved once per run by the surface (`resolveDefaultRepo`). Set ⇒ the
     * git tools retry there before naming candidates, and `run_command` runs there.
     */
    defaultRepo?: string;
    /** Start a BACKGROUND job (`run_command` `background` / `yieldMs`). Omitted ⇒ the
     *  surface runs everything in the foreground. The job is the RUN's, not the step's: it
     *  outlives an interrupted wait, and the surface kills it when the run settles. */
    start?(command: string, opts?: ShellRunOptions): Promise<ShellJobStart>;
    /** A background job's state, waiting up to `waitMs` for it to finish first. Aborting
     *  `signal` ends the WAIT early (the status so far); the job itself runs on. */
    poll?(id: string, opts?: {
        waitMs?: number;
        signal?: AbortSignal;
    }): Promise<ShellJobStatus>;
    /** Kill a background job (its process tree). */
    kill?(id: string): Promise<ShellJobStatus>;
    /** A RETAINED command output by the `outputId` a result carried (`output_filter`); undefined once evicted. */
    output?(outputId: string): Promise<string | undefined>;
    /**
     * The remote ticket branch this shell's clone mirrors, when the SURFACE owns that
     * branch rather than the clone (a cloud run commits through its git provider; the
     * sandbox clone only follows). Set ⇒ the history-moving git verbs (`sync_latest`,
     * `undo`, `redo`) first absorb the branch (fast-forward) and then publish to it, so
     * a rewind or merge reaches the pull request. Unset (the editor, on-prem) ⇒ the clone
     * IS the source of truth and the commands are unchanged.
     */
    trackedBranch?: string;
    /**
     * The remote half of the history-moving git verbs, for a shell whose clone has NO credential and no network of its own
     * (a cloud sandbox: the run's token lives in the sandbox server, never in the model's shell). Set ⇒ `git_sync_latest`,
     * `git_undo` and `git_redo` call `sync` before their local script and `publish` after it instead of `git fetch` /
     * `git push`. Unset (the editor, on-prem) ⇒ the commands are unchanged and talk to `origin` themselves.
     */
    git?: ShellGit;
}
/** See {@link ShellCapability.git}. */
interface ShellGit {
    /** Bring `origin/<tracked branch>` and `origin/<base>` up to date in the clone. `baseBranch` names the base; absent ⇒ the run's. */
    sync(opts?: {
        baseBranch?: string;
    }): Promise<{
        ok: boolean;
        error?: string;
        baseBranch?: string;
    }>;
    /** Push the clone's checked-out run branch. `force` is a lease-guarded rewrite (undo / redo). */
    publish(opts: {
        force: boolean;
    }): Promise<{
        ok: boolean;
        error?: string;
        output?: string;
    }>;
}
/** Static, shell-free validation of written config files. */
interface StaticCheckCapability {
    verify(): Promise<StaticCheckResult>;
}
/** Human-in-the-loop. Returns a marker the engine uses to PAUSE the run; the answer
 *  arrives on resume, so this never blocks the loop in-process on the cloud. */
interface HumanCapability {
    ask(question: string, context?: string): Promise<HumanAskResult>;
}
/**
 * Write to the ticket's PRD (capability `prd.write`).
 *
 * The run is handed its ticket's PRD as context, so the agent knows the spec; without
 * this it cannot record a decision it made or correct a section it discovered was
 * wrong, and the next run re-derives (or repeats) the same mistake.
 *
 * TWO verbs, not one, because they are different acts on the document:
 *   • `append`      — add a dated, signed revision block at the end. Additive; nothing
 *     already written can be lost. This is the "I decided X / I found Y" verb.
 *   • `editSection` — replace the BODY of one named `## Heading` section. Destructive
 *     within that section only, which is why it names the section and refuses when the
 *     heading does not exist (returning the headings that do) rather than guessing.
 *
 * The surface — never the model — decides WHICH ticket's PRD is written and how the
 * change is attributed and mirrored, exactly as `memory` resolves its own scope.
 */
interface PrdWriteCapability {
    /** Append a dated, attributed revision block to the ticket's PRD. */
    append(note: string): Promise<PrdUpdateResult>;
    /** Replace the body of the `## <heading>` section. Fails (never throws) with the
     *  available headings when `heading` names no section. */
    editSection(heading: string, body: string): Promise<PrdUpdateResult>;
}
/**
 * Propose a SKILL — a reusable procedure — from what a run just did (capability
 * `skill.author`).
 *
 * A run that produced graded proof has, by definition, executed a procedure that
 * worked. Nothing in the product could turn that into something the next agent
 * follows: every skill write path was human-gated, so the only way a procedure
 * spread was a person writing it down. This is the agent's half of that loop, and
 * it stops at a DRAFT on purpose — an agent proposes, a human approves, and only
 * an approved skill is injected into anyone's prompt. The surface stamps the
 * workspace, the project and the authoring run; the model supplies only the
 * procedure, exactly as `memory` lets it narrow a scope but never choose an owner.
 */
interface SkillAuthoringCapability {
    /** Draft a skill for review. Re-using a slug revises that draft, never an
     *  approved skill — an approved procedure changes only through a human. */
    propose(input: SkillProposal): Promise<SkillProposalResult>;
    /** The skills already available to this run (approved) or awaiting review, so a
     *  run can revise its own draft rather than proposing a near-duplicate. */
    list(): Promise<SkillListResult>;
}
/** What an agent proposes as a skill. */
interface SkillProposal {
    /** Stable, kebab-case identifier — reusing it revises this workspace's draft. */
    slug: string;
    /** Short human title, e.g. "Ship a schema change end to end". */
    name: string;
    /** One line saying WHEN to use it — this is what a future agent matches on. */
    description: string;
    /** The procedure itself, as Markdown: steps, commands, and what "done" looks like. */
    body: string;
    /** Evidence the procedure worked, e.g. the graded proof or the merged PR. */
    evidence?: string;
}
interface SkillProposalResult {
    ok: boolean;
    slug?: string;
    /** 'created' for a new draft, 'revised' when an existing draft was rewritten. */
    outcome?: "created" | "revised";
    error?: string;
}
interface SkillListResult {
    ok: boolean;
    skills?: Array<{
        slug: string;
        name: string;
        description: string;
        status: "draft" | "approved" | "rejected";
    }>;
    error?: string;
}
/**
 * Delegate a slice of the task to a SUB-AGENT (capability `orchestrate`).
 *
 * The child runs the same kernel against the same surface backing, but on its OWN
 * transcript: the parent sends one instruction and receives one answer, so a long
 * search that would otherwise fill the parent's window with dead ends costs it a
 * paragraph. That context isolation is the whole point — a child that shared the
 * parent's messages would be a more expensive way to take another turn.
 *
 * Depth is the surface's business, not the tool's: an implementation withholds
 * `orchestrate` from the capability set it hands the child, so a child cannot spawn
 * and recursion is impossible by construction rather than by a counter.
 */
interface OrchestrationCapability {
    spawn(input: SubagentRequest): Promise<SubagentResult>;
    /** Present when children run in the background (capability `orchestrate.live`). */
    live?: LiveChildControls;
}
/**
 * An owner's verbs for children it is NOT blocked on. A child's report reaches its owner
 * exactly once — returned by a `wait` that is waiting for it, or else delivered to the
 * owner as a message before its next turn — so `wait` is only for an owner that cannot
 * go on without the result.
 */
interface LiveChildControls {
    /** Until the named (or all live) children settle, or the timeout. */
    wait(handles: readonly string[], timeoutMs: number, signal?: AbortSignal): Promise<LiveWaitResult>;
    /** Put direction in front of a running child's next turn. */
    message(handle: string, text: string): Promise<{
        ok: true;
    } | {
        ok: false;
        error: string;
    }>;
    /** Stop children by handle, or every live one. Returns the handles stopped. */
    stop(handles: readonly string[] | "all"): Promise<string[]>;
}
interface LiveWaitResult {
    /** Reports collected by this wait (each reaches the owner only once). */
    reports: ChildReportLike[];
    /** Handles still running at the timeout. */
    running: string[];
    /** What the owner should know about this wait — that its reports arrive as messages
     *  instead, or that the person interrupted it. */
    note?: string;
}
/** A finished child, as its owner reads it. */
interface ChildReportLike {
    handle: string;
    /** Who did the slice — the agent it ran as, or the plain sub-agent's label. */
    name: string;
    state: "done" | "failed" | "stopped";
    label: string;
    output: string;
    ticket?: string;
    changedFiles?: string[];
    /** What the child's report left for its owner (`parseSubagentReport` in agent-loop). */
    openIssues?: string[];
    /** Negative claims its report states that nobody verified (`parseSubagentReport`'s `unverifiedClaims`). */
    unverifiedClaims?: string[];
    /** What the child READ — files with their windows, data calls with their offsets — so the owner never re-reads it. */
    coverage?: string[];
    /** Where the host kept the data the child's calls returned (a workspace-relative path the owner can read_file). */
    dataFile?: string;
}
/** What the parent asks a sub-agent to do. */
interface SubagentRequest {
    /** Short label for the timeline, e.g. "find the auth middleware". */
    label: string;
    /** The child's ENTIRE brief. It sees none of the parent's conversation, so this
     *  must carry every fact the child needs. */
    task: string;
    /** What KIND of call the child's turns are — lets the surface pick a model suited
     *  to the delegated work (e.g. a cheap reader for `explore`) instead of pinning
     *  the child to whatever the parent happens to be running as. The default is applied
     *  by the tool itself before this ever reaches the capability. The child is a clone of
     *  its parent either way: the role routes its model, never what it may do. */
    role?: ModelRole;
    /**
     * Run the child AS one of the WORKSPACE's agents — an agent id or its name ("Ada").
     *
     * A delegation without this is an anonymous helper with the surface's generic
     * instructions. With it, the child adopts that agent's role, bio, skills and
     * personality, so the slice is done by the teammate whose job it actually is. The
     * surface resolves the ref; an unknown one comes back as `{ok:false}` for the parent's
     * model to read, never as a silently anonymous child wearing the wrong name.
     */
    asAgent?: string;
    /** The ticket this child delivers — echoed on the result and in its chat report. */
    ticket?: string;
    /** Cap on the child's answer — a fan-out shares one result between its children. */
    outputChars?: number;
}
interface SubagentResult {
    ok: boolean;
    /** The child's final answer — what the parent asked for, and all it receives. */
    output?: string;
    /** Turns the child spent, so the parent can see what the delegation cost. */
    steps?: number;
    /** True when the child hit its step budget before answering: `output` is then its
     *  last word rather than a conclusion, and the parent should treat it as partial. */
    truncated?: boolean;
    /** WHO the child ran as, echoed back when `asAgent` resolved. The parent asked for
     *  "Ada" and this says which agent that turned out to be, so the answer can be
     *  attributed to a real teammate rather than to the string the parent guessed. */
    asAgent?: {
        ref: string;
        name: string;
    };
    /** Set when the named agent lacked the slice's delivery role and the child ran as an
     *  on-demand role persona instead (`staffDelegation`) — says who really did the work. */
    staffing?: string;
    /** Files the child wrote — its writes happen inside one call the parent cannot see. */
    changedFiles?: string[];
    /** The ticket the child delivered, echoed from the request. */
    ticket?: string;
    /** A BACKGROUND child's handle (`orchestrate.live`) — the result then means "started". */
    handle?: string;
    /** True when the child is still working: its report comes later, not in `output`. */
    running?: boolean;
    /** What the parent should do next, when the surface has something to say. */
    note?: string;
    error?: string;
}
/** Result of a {@link PrdWriteCapability} write. */
interface PrdUpdateResult {
    ok: boolean;
    mode?: "append" | "section";
    /** The section actually rewritten (echoed back, canonically cased). */
    section?: string;
    /** The `## ` headings the PRD carries — returned when `section` matched none, so the
     *  model can retry against a real one instead of guessing again. */
    sections?: string[];
    /** The ticket branch the revision was committed to, when the surface mirrors it. */
    branch?: string;
    /** Model-facing guidance on a SUCCESSFUL write (see {@link RepoWriteResult.note}). */
    note?: string;
    error?: string;
}
/** Persist / recall cross-run knowledge (capability `memory`). On-prem it is backed by
 *  the SSM memory store (semantic recall via on-device embeddings, lexical fallback); a
 *  Worker surface can back it with KV/D1 or a hosted HTTP memory endpoint. The tool
 *  contract is identical across surfaces — only the backing differs (Dependency
 *  Inversion), so `memory_recall`/`memory_remember` are defined ONCE. */
interface MemoryCapability {
    /** Store one durable fact under `key`. Re-using a key overwrites it. */
    remember(key: string, content: string, opts?: MemoryWriteOpts): Promise<MemoryRememberResult>;
    /** Return the entries most relevant to `query` (semantic where backed, else lexical),
     *  capped to `limit`. */
    recall(query: string, limit?: number): Promise<MemoryRecallResult>;
    /** Delete the entry stored under `key`. OPTIONAL — present iff the surface
     *  advertises `memory.forget` (see that capability's note). */
    forget?(key: string): Promise<MemoryForgetResult>;
}
type WorkspaceMemoryMatch = {
    path: string;
    startLine: number;
    endLine: number;
    score: number;
    snippet: string;
    source: "memory" | "sessions";
    citation?: string;
    /** Opaque reference issued within the active workspace-memory scope. */
    ref?: string;
};
type WorkspaceMemorySearchOptions = {
    maxResults?: number;
    minScore?: number;
};
type WorkspaceMemorySearchResult = {
    results: WorkspaceMemoryMatch[];
    provider?: string;
    model?: string;
    fallback?: {
        from: string;
        reason?: string;
    };
    citations?: "on" | "off" | "auto";
    mode?: string;
    disabled?: boolean;
    error?: string;
};
type WorkspaceMemoryReadResult = {
    path: string;
    text: string;
    disabled?: boolean;
    error?: string;
};
/** Recall by path and line range from the run's configured workspace notes. */
interface WorkspaceMemoryCapability {
    search(query: string, options?: WorkspaceMemorySearchOptions): Promise<WorkspaceMemorySearchResult>;
    read(ref: string): Promise<WorkspaceMemoryReadResult>;
}
/**
 * How WIDELY a remembered fact is visible. The narrower the scope, the smaller the
 * contamination blast radius: a `ticket` fact is invisible to the next ticket, a
 * `project` fact never reaches another project, and only `tenant` facts are global.
 * A surface resolves the concrete owner (which project / which ticket) from the RUN —
 * never from the model — so an agent cannot widen its own scope or aim a write at a
 * project it is not running in.
 *
 * `agent` is ONE agent's own memory (a registered agent, or a manifest agent connected
 * to the platform): recalled only by that agent's runs, written only when asked for by
 * name — a run's default write never becomes private.
 */
type MemoryScopeKind = "tenant" | "project" | "ticket" | "agent";
/** Write-side options for {@link MemoryCapability.remember}. */
interface MemoryWriteOpts {
    tags?: string[];
    importance?: number;
    /** Visibility of this fact. Defaults to the run's own narrowest scope. */
    scope?: MemoryScopeKind;
    /** Forget automatically after this many days. Omit for a durable fact. */
    ttlDays?: number;
    /** Files the fact names (`contentHash` = the file's hash at write time, when known), so
     *  it joins the knowledge graph and goes stale when they change. Stored where the
     *  backing store anchors facts (project scope); ignored elsewhere. */
    fileAnchors?: Array<{
        path: string;
        line?: number;
        contentHash?: string;
    }>;
}
/** One recalled memory entry. `key`/`content` are the model-facing pair; the rest is
 *  PROVENANCE — where the belief came from, how wide it is, and when it lapses. */
interface MemoryEntry {
    key: string;
    content: string;
    scope?: MemoryScopeKind;
    /** Free-form origin marker, e.g. `cloud-run`, `ide`, `brain`, `user`. */
    origin?: string;
    /** ISO-8601 expiry, when the entry carries a TTL. */
    expiresAt?: string | null;
}
/**
 * Multi-agent coordination (capability `coordinate`). Two agents in the same stage —
 * or two stages of two tickets pointed at one repo — are concurrent writers with no
 * arbiter. This capability is that arbiter, and it has two halves:
 *
 *   • LEASES (`claim`/`release`/`listClaims`) — a mutual-exclusion lock on a named
 *     resource (a file path, a branch, a whole repo). The surface ALSO enforces
 *     leases implicitly on writes, so correctness never depends on the model
 *     choosing to call `claim` first; the tool exists so an agent can reserve work
 *     ahead of doing it and can see WHO holds what.
 *   • BLACKBOARD (`postNote`/`readNotes`) — a shared, run-scoped scratchpad so
 *     concurrent agents can publish intent ("I own the migration") and read their
 *     peers' notes, instead of each rediscovering the same context in isolation.
 */
interface CoordinationCapability {
    /** Take a lease on `resource`. Fails (never throws) when another live holder has it. */
    claim(resource: string, opts?: {
        mode?: LeaseMode;
        reason?: string;
        ttlSeconds?: number;
    }): Promise<LeaseClaimResult>;
    /** Release a lease this run holds. Releasing one it does not hold is a benign no-op. */
    release(resource: string): Promise<LeaseReleaseResult>;
    /** Every live lease in this run's coordination scope, including other agents'. */
    listClaims(): Promise<LeaseListResult>;
    /** Publish/overwrite one note on the shared workspace under `key`. */
    postNote(key: string, content: string): Promise<WorkspaceNoteResult>;
    /** Read the shared workspace, optionally filtered by a lexical `query`. */
    readNotes(query?: string, limit?: number): Promise<WorkspaceReadResult>;
}
/** `exclusive` = one holder. `shared` = many readers, but blocks an exclusive claim. */
type LeaseMode = "exclusive" | "shared";
/** A surface's bag of capability services. A service is present iff the matching
 *  capability is in {@link capabilities}; the registry guarantees a tool's handler
 *  only runs when every required service is present, so handlers may assert them. */
interface CapabilityProvider {
    /** Every capability this surface can physically back. */
    readonly capabilities: ReadonlySet<Capability>;
    readonly repoRead?: RepoReadCapability;
    readonly repoWrite?: RepoWriteCapability;
    readonly symbols?: RepoSymbolsCapability;
    readonly semantic?: RepoSemanticCapability;
    readonly research?: LocalResearchCapability;
    readonly shell?: ShellCapability;
    readonly staticCheck?: StaticCheckCapability;
    readonly human?: HumanCapability;
    readonly prd?: PrdWriteCapability;
    readonly web?: WebCapability;
    readonly memory?: MemoryCapability;
    readonly workspaceMemory?: WorkspaceMemoryCapability;
    readonly coordination?: CoordinationCapability;
    readonly skillAuthor?: SkillAuthoringCapability;
    readonly orchestration?: OrchestrationCapability;
    readonly dossier?: DossierCapability;
    readonly visualizer?: VisualizerViewCapability;
}
/** Why a workspace operation failed, the same on every host (`workspace.ts` re-exports it). */
type WorkspaceErrorCode = FileErrorCode;
/** How a listing is taken. */
interface RepoListOptions {
    /** Return EVERY matching file (no file-count cap). For a consumer that streams the list (the repo graph), never for a model-facing tool. A surface that cannot honour it still answers with its usual cap and `truncated: true`. */
    unbounded?: boolean;
}
interface RepoListResult {
    ok: boolean;
    ref?: string;
    paths?: string[];
    truncated?: boolean;
    /** Set when a glob matched nothing — an incomplete walk must say so, never "no such file". */
    note?: string;
    error?: string;
    code?: WorkspaceErrorCode;
}
interface RepoReadResult {
    ok: boolean;
    path?: string;
    content?: string;
    /** True when `content` is only part of the file (a paginated line window, or the
     *  provider hit its own byte cap) — more remains beyond what was returned. */
    truncated?: boolean;
    /** Total line count of the file, so the model knows how far it has left to page. */
    totalLines?: number;
    /** 1-based line number `content` starts at (for the paginated `read_file` window). */
    offset?: number;
    /** Human/model-facing guidance, e.g. how to read the next chunk of a large file. */
    note?: string;
    /** Set when `read_file` inflated a `.gz` body before returning it. */
    decompressed?: boolean;
    error?: string;
    code?: WorkspaceErrorCode;
}
type RepoSearchResult = ScanResult;
/** One definition a {@link RepoSymbolsCapability} found. */
interface SymbolMatch {
    path: string;
    line: number;
    kind: SymbolKind;
    name: string;
    exported: boolean;
}
interface SymbolFindResult {
    /** The result came from the current snapshot while a refresh runs. */
    staleIndex?: boolean;
    ok: boolean;
    query?: string;
    /** Every definition that matched, before `limit`. */
    total?: number;
    truncated?: boolean;
    matches?: SymbolMatch[];
    /** Files the index covers, so "0 matches" can be read against how much was searched. */
    indexedFiles?: number;
    /** True when the index hit its file cap — a miss is then not proof of absence. */
    partialIndex?: boolean;
    error?: string;
}
interface RepoWriteResult {
    ok: boolean;
    branch?: string;
    commitUrl?: string | null;
    change?: "created" | "modified";
    /** The exact text a host STORED (after line-ending conforming), when it differs from what was sent.
     *  Host bookkeeping for a working-tree mirror; never shown to the model. */
    storedContent?: string;
    /** Model-facing guidance about the write, e.g. that it was recorded rather than
     *  applied (rehearsal). Present on a SUCCESSFUL result — `error` is for failures. */
    note?: string;
    error?: string;
    code?: WorkspaceErrorCode;
}
interface RepoDeleteResult {
    ok: boolean;
    deleted?: boolean;
    branch?: string;
    commitUrl?: string | null;
    note?: string;
    code?: WorkspaceErrorCode | "error";
    error?: string;
}
interface RepoEditResult {
    ok: boolean;
    branch?: string;
    commitUrl?: string | null;
    change?: "modified";
    /** How many occurrences were replaced. */
    replaced?: number;
    matchCount?: number;
    /** Model-facing guidance on a SUCCESSFUL edit (see {@link RepoWriteResult.note}). */
    note?: string;
    error?: string;
    code?: WorkspaceErrorCode;
    /** On a "not found" failure: the most similar line and its ±3 neighbourhood (see `StringEditResult.nearest`). */
    nearest?: {
        line: number;
        excerpt: string;
    };
    /** On success: the 1-based line span of the first replacement (see `StringEditResult.region`). */
    region?: {
        startLine: number;
        endLine: number;
    };
    /** On success: the edited lines plus context, numbered (see `StringEditResult.excerpt`). */
    excerpt?: string;
}
/** One semantic search hit — a function/class that matched the query by meaning. */
interface SemanticSearchHit {
    path: string;
    startLine: number;
    endLine: number;
    symbol?: string;
    kind?: string;
    snippet: string;
    source: "embedding" | "keyword" | "hybrid";
    /** Relevance score, higher is better, when the backing reports one (feeds adaptive K, C4). */
    score?: number;
}
interface SemanticSearchResult {
    ok: boolean;
    query?: string;
    total?: number;
    results?: SemanticSearchHit[];
    /** True when the index is still being built — results may be incomplete. */
    indexing?: boolean;
    /** A scan budget, concurrent refresh, or file change limited the searchable snapshot. */
    partial?: boolean;
    error?: string;
}
interface CompressResult {
    ok: boolean;
    /** The compressed text, present only when ok is true. */
    text?: string;
    /** Model tokens before / after compression. */
    originalTokens?: number;
    keptTokens?: number;
    error?: string;
}
interface RepoMapResult {
    ok: boolean;
    /** The map string, present only when ok is true. */
    map?: string;
    /** True when the index is still being built — the map may be incomplete. */
    indexing?: boolean;
    error?: string;
}
interface ShellResult {
    ok: boolean;
    stdout?: string;
    exitCode?: number;
    error?: string;
    code?: ShellFailureCode;
    /** The command was killed by its cancel signal (Stop, or the person's steer). */
    aborted?: boolean;
    /** The shell RETAINED this command's full output under this id: `output_filter` greps / heads / tails it without a re-run. */
    outputId?: string;
    /** A repeat of a read-only command with no workspace change since: the earlier result, not a new run (`note` says since when). */
    cached?: boolean;
    /** A text search that found nothing (exit 1, no output) — `ok: true`, not a failed step. */
    matches?: number;
    /** A one-line explanation of how this result was produced (cached, trimmed output). */
    note?: string;
}
interface WebFetchResult {
    ok: boolean;
    url?: string;
    status?: number;
    contentType?: string;
    content?: string;
    truncated?: boolean;
    error?: string;
}
interface WebSearchResult {
    ok: boolean;
    query?: string;
    results?: Array<{
        title?: string;
        url?: string;
        snippet?: string;
    }>;
    error?: string;
    /** Licence/credit line the answering surface must carry when it uses these
     *  results (e.g. the keyless encyclopedic index is CC-BY-SA). */
    attribution?: string;
    /**
     * How WIDE the index behind these results is. `owned_index` is the tenant's own
     * crawled corpus — the widest and most trustworthy, since every document in it was
     * actually fetched and indexed rather than merely returned by a third party. `web` is
     * a general vendor search engine, used to discover new pages when the owned index has
     * nothing yet; `encyclopedic` is the keyless floor — real, citable, but narrower. The
     * model is told which it got so it can say "this is what an encyclopedic index has"
     * rather than implying it swept the open web.
     */
    coverage?: 'web' | 'encyclopedic' | 'owned_index';
    /**
     * Present only for a TENANT-scoped search that MISSED the owned index: discovery ran
     * against a vendor and the found pages were queued to crawl and index in the
     * background, so a later identical query reads the owned corpus instead. `null` on an
     * owned-index hit; absent for a tenant-less vendor-only call (the logged-out guest
     * canvas), which has no index to capture into. See
     * `application/webSearch/demandSearch.ts` (`searchOwnedThenDiscover`).
     */
    research_request?: {
        id: string;
        status: 'crawling' | 'failed';
        queued_urls: number;
    } | null;
}
interface StaticCheckResult {
    ok: boolean;
    ran: boolean;
    kind?: string;
    checked?: string[];
    skipped?: string[];
    errors?: Array<{
        path: string;
        message: string;
    }>;
    note?: string;
}
interface HumanAskResult {
    /** True when the run must pause until a human answers (cloud surfaces). */
    paused: boolean;
    /** Opaque id the engine parks the run against. */
    approvalId?: string;
    /** Inline answer when the surface can resolve synchronously (e.g. standalone Node). */
    answer?: string | null;
    note?: string;
    error?: string;
}
interface MemoryRememberResult {
    ok: boolean;
    key?: string;
    error?: string;
}
interface MemoryRecallResult {
    ok: boolean;
    query?: string;
    entries?: MemoryEntry[];
    error?: string;
}
interface MemoryForgetResult {
    ok: boolean;
    key?: string;
    /** False when no entry matched (benign — the fact is gone either way). */
    deleted?: boolean;
    error?: string;
}
/** A live lease as the coordination capability reports it. */
interface LeaseInfo {
    resource: string;
    mode: LeaseMode;
    /** Display name of the agent holding it. */
    holder: string;
    /** True when THIS run is the holder. */
    mine: boolean;
    reason?: string | null;
    expiresAt?: string | null;
}
interface LeaseClaimResult {
    ok: boolean;
    resource?: string;
    mode?: LeaseMode;
    /** True when the lease was granted (or already held by this run). */
    granted?: boolean;
    /** Present when refused: who holds it and why, so the model can coordinate. */
    heldBy?: string;
    expiresAt?: string | null;
    note?: string;
    error?: string;
}
interface LeaseReleaseResult {
    ok: boolean;
    resource?: string;
    released?: boolean;
    error?: string;
}
interface LeaseListResult {
    ok: boolean;
    leases?: LeaseInfo[];
    error?: string;
}
interface WorkspaceNoteResult {
    ok: boolean;
    key?: string;
    error?: string;
}
interface WorkspaceReadResult {
    ok: boolean;
    notes?: Array<{
        key: string;
        content: string;
        author: string;
        updatedAt: string;
        mine: boolean;
    }>;
    error?: string;
}

/**
 * The unified tool contract. ONE shape, defined once, runnable on every surface.
 *
 * A {@link ToolDefinition} pairs an OpenAI-compatible function schema (what the
 * model sees) with a `requires` capability list (what surface can run it) and a
 * pure-ish `execute` that reaches the runtime ONLY through the injected
 * {@link ToolContext} — never through a Worker `Env`, `node:fs`, or a closure over
 * one runtime. That indirection is what lets the SAME definition run in the cloud
 * Worker, the cloud Container, and on-prem Node (Dependency Inversion: the tool
 * depends on the capability abstraction, the surface supplies the concretion).
 */

/** An OpenAI-compatible function-tool schema (the wire format every provider in the
 *  gateway pool accepts). Kept structural rather than importing a vendor type so the
 *  shared package stays dependency-free. */
interface ToolSchema {
    type: "function";
    function: {
        name: string;
        description: string;
        parameters: {
            type: "object";
            properties?: Record<string, unknown>;
            required?: string[];
        };
    };
}
/** What a tool handler receives. The capability provider is the surface; `signal`
 *  lets a tool cooperate with run cancellation; `emit` records a timeline event. */
interface ToolContext {
    readonly caps: CapabilityProvider;
    readonly signal?: AbortSignal;
    /** Absolute path of the working tree, when the surface has one on a real
     *  filesystem (on-prem Node, the cloud Container). Runtime-agnostic tools never
     *  read this — they go through {@link CapabilityProvider}. It exists for
     *  surface-NATIVE tool definitions (e.g. the Node code-intelligence tools that
     *  shell out to `git`/`rg` against the checked-out repo) that are registered only
     *  on a filesystem-backed surface and would otherwise have no path to operate on. */
    readonly workspaceRoot?: string;
    /**
     * PRD 49 write scope. Absent means every write is allowed, so a surface that
     * has no methodology persona keeps today's behaviour. This package does not
     * import persona types: the surface passes the resolved scope entries.
     */
    readonly writeScope?: {
        scope?: ReadonlyArray<{
            key: "root";
        } | {
            key: "logs" | "diagnostics" | "methodology";
            sub?: string;
        }>;
        paths: {
            root: string;
            methodology: string;
            logs: string;
            diagnostics: string;
        };
        roleName: string;
    };
    /** Optional structured logging/telemetry sink (a no-op when unset). */
    readonly emit?: (event: {
        level?: "debug" | "info" | "warn";
        message: string;
        detail?: unknown;
    }) => void;
    /**
     * Stream a PARTIAL result while the call is still running, so a long tool (a shell
     * command, a build, a download) shows output as it happens instead of appearing to
     * hang and then dumping everything at once.
     *
     * This is the piece a converged `exec`/`process` needs: the native on-prem `AgentTool`
     * has always had an `onUpdate` callback, but the shared contract had none, so adapting
     * a shared definition silently dropped streaming — which is why those two tools could
     * not converge without regressing the on-prem terminal to a frozen prompt.
     *
     * Every parameter is optional and every surface may omit it: a tool MUST treat the
     * absence of `onUpdate` as "nobody is watching" and still return its full result. The
     * partial shape is the same {@link ToolResult}, so a surface renders progress with the
     * exact code path it uses for the final value.
     */
    readonly onUpdate?: (partial: ToolResult) => void;
    /**
     * The host's cost-lever C8 decision (`isCostLeverOn(env, "c8_token_compression", tenantId)`),
     * resolved once by the host — agent-tools has no env. When true AND the surface backs
     * `semantic.compress`, prose-heavy outputs (shell stdout, fetched pages) are compressed.
     * Absent/false = outputs are returned verbatim.
     */
    readonly compressLargeOutputs?: boolean;
    /**
     * The host's cost-lever B2 decision (`isCostLeverOn(env, "c10_outline_first_reads", …)` /
     * the VSIX `builderforce.agent.outlineFirstReads` setting), resolved once by the host —
     * agent-tools has no env. When true, a first whole-file `read_file` (no `offset`/`limit`)
     * of a large file returns the file's OUTLINE plus its first 40 lines instead of paging
     * the whole file at the model. Absent/false = reads behave exactly as before.
     */
    readonly outlineFirstReads?: boolean;
}
/**
 * A tool's return. `data` is JSON-serialized as the tool message the model reads.
 * `control` lets a tool ask the ENGINE to do something orchestration-level that a
 * tool must not do itself (end the run, pause for a human) — keeping loop policy
 * (finish gates, pause/park) in the engine while the tool stays a thin adapter.
 */
interface ToolResult {
    /** The payload serialized back to the model. */
    data: Record<string, unknown>;
    /** Optional control signal for the engine to interpret after this call. */
    control?: ToolControl;
    /** Optional rich output blocks (generated/fetched media + extra text) for tools that
     *  produce more than JSON — e.g. image/tts/canvas/browser-snapshot. The engine
     *  surfaces these to its host (channel delivery, transcript) ALONGSIDE `data`; a
     *  surface that cannot render media simply ignores them. Keeps `data` the
     *  model-readable JSON while letting media tools live under the one contract. */
    content?: ToolContentBlock[];
}
/** A rich output block a tool can emit via {@link ToolResult.content}. Runtime-agnostic:
 *  `media` carries a path/uri or inline base64 the host resolves; `text` is extra prose. */
type ToolContentBlock = {
    type: "text";
    text: string;
} | {
    type: "media";
    mediaType: "image" | "audio" | "video";
    path?: string;
    uri?: string;
    base64?: string;
    mimeType?: string;
    hint?: string;
};
type ToolControl = {
    kind: "finish";
    summary: string;
} | {
    kind: "ask_human";
    approvalId?: string;
    question: string;
};
/**
 * One tool: schema + capability requirements + handler. `args` is the parsed JSON
 * arguments from the model's tool call (validated against the schema by the loop).
 */
interface ToolDefinition {
    readonly name: string;
    readonly schema: ToolSchema;
    /** Capabilities the surface MUST advertise for this tool to be offered. Empty =
     *  always available (e.g. `finish`). */
    readonly requires: readonly Capability[];
    /**
     * The description to OFFER under a given capability set, when it depends on what the surface
     * grants (a delegation tool that promises background children only where they run live). Absent =
     * `schema` as it stands. The registry applies it when it builds the schemas for a surface.
     */
    describeFor?(caps: ReadonlySet<Capability>): string;
    execute(args: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult>;
}

/**
 * THE tool side-effect classifier: pure, dependency-free (no catalog import), so
 * policy gates (`spec.ts`), the VS Code client, the brain and agent-runtime can all
 * classify through it without an import cycle. The catalog-walking completeness
 * helpers live in `tool-mutation.ts`, which re-exports everything here.
 *
 * Never copy this table into a second engine: `scripts/check-single-tool-classifier.mjs`
 * fails CI if a second `TOOL_SIDE_EFFECT` / `isMutatingTool` / `evaluatePolicyGate`
 * definition appears outside this package. An unclassified name fails CLOSED
 * (mutating) everywhere.
 */
/**
 * Side effect of one catalog tool.
 * - `read` — no durable write.
 * - `verify` — in-run check (static-check / typecheck / test). Does not write the
 *   repo. Distinct from `read` so policy can require a verify without treating it
 *   as a mutation, and distinct from `mutate` so a shell-less surface cannot be
 *   told that `run_checks` wrote anything.
 * - `mutate` — writes the working tree, memory, coordination, or a child run.
 *
 * `run_command` stays `mutate`: a shell can delete as easily as it can `npm test`.
 * Container/on-prem in-run verify *uses* `run_command` to exec the planned
 * package scripts; that does not reclassify the tool.
 */
type ToolSideEffect = "read" | "verify" | "mutate";
/** What a HOST says about a tool of its own that the shared catalog does not know (a page action, an MCP tool, a VS Code tool). */
interface DeclaredToolEffect {
    mutates?: boolean;
}

/**
 * The compile primitive's intermediate representation: {@link AgentSpec} + the
 * single canonical lowering {@link lowerAgentSpec}.
 *
 * The platform has several "define a need → run an agent" front doors (a trained
 * Workforce model, a hand-drawn workflow, a persona, a plain-language ask). They
 * historically each assembled their own system prompt and exec params by ad-hoc
 * string concatenation, so persona/memory rendered differently depending on where
 * an agent ran. `AgentSpec` is the one shape every front door compiles *into*, and
 * `lowerAgentSpec` is the one function every surface lowers it *through* — so an
 * agent's identity, personality, and recalled memory render identically whether it
 * runs in the IDE, on-prem, on a durable cloud tick, or as a workflow node.
 *
 * Pure and dependency-free (no GPU, no I/O, no `Env`) so it runs in a Cloudflare
 * Worker, Node, and a VS Code extension alike — the same constraint as
 * {@link AgentEngine} and the psychometric compiler beside it. The modality compilers
 * (`compile()`) and surface deployers (`deploy()`) that produce and consume an
 * `AgentSpec` are layered on top in the `api`/`agent-runtime` packages; this file
 * owns only the IR and its lowering. The shipped compile
 * primitive is recorded in DONE.md (2026-10-25 docs-cleanup entry).
 */

/**
 * A governance gate compiled onto the spec (the `policy` modality). Because a gate
 * lives *on the spec* — not inside one front door — it reaches every surface for
 * free: a gate authored once applies in the IDE exactly as it does on a cloud tick
 * or a workflow node, because every surface lowers through {@link lowerAgentSpec}.
 *
 * - `inject-directive` — prepend a governing instruction to the system prompt
 *   (live on every surface today, via the lowering below).
 * - `require-approval` — the engine must pause for human approval before invoking
 *   `tool` (or any tool when `tool` is omitted). Evaluated by {@link evaluatePolicyGate}.
 * - `block` — the engine must refuse `tool` outright.
 */
interface PolicyGate {
    id: string;
    /**
     * Set on a gate that was lowered from a class gate: the authored gate's id. A decision, an approval key and the UI name
     * the authored gate, so a run on an old host and the same run in the cloud line up.
     */
    baseGateId?: string;
    /** Tool this gate governs; omit (or `"*"`) to govern every tool call. */
    tool?: string;
    /**
     * Optional path globs / directory prefixes this gate is scoped to. A path-scoped
     * gate matches only when the tool call's path hits one of these (via the existing
     * {@link matchGlob} / {@link inScope} helpers — not a second matcher). Omit to
     * govern the tool regardless of path. Empty after coerce is treated as omitted.
     */
    paths?: string[];
    /**
     * Govern every tool of this side-effect class (`read` / `verify` / `mutate`),
     * classified by the ONE classifier in `tool-side-effect.ts`. A tool that is not
     * classified counts as `mutate` (fail closed), so a new or unknown tool is
     * caught by a `mutate` gate until someone classifies it. Combines with `tool`
     * and `paths`: every criterion that is set must match.
     */
    sideEffect?: ToolSideEffect;
    effect: "inject-directive" | "require-approval" | "block";
    /** The instruction injected (inject-directive) or the human-readable reason. */
    directive?: string;
    reason?: string;
}

/** What one completed run did, as the note format understands it. */
interface RunActivity {
    /** Paths the run created. Duplicates are collapsed. */
    created?: readonly string[];
    /** Paths the run modified. Duplicates are collapsed. */
    edited?: readonly string[];
    /**
     * Paths the run READ. The note lists the most-read few, so the next run in this
     * workspace sees where the last one had to look; duplicates are kept here because
     * how often a file was re-read is how much the run depended on it.
     */
    read?: readonly string[];
    /** Paths the run deleted. Duplicates are collapsed. */
    deleted?: readonly string[];
    /** Tool names the run invoked. Duplicates are collapsed. */
    tools?: readonly string[];
    /**
     * The run's own prompt — what it was asked to do. When present, the summary
     * describes THAT rather than falling back to a fixed template, so two runs
     * that both edited a test file do not read as the same "Test suite created".
     */
    prompt?: string;
}

/**
 * run-knowledge — the TOOL VOCABULARY of a run's memory.
 *
 * Short-term vs long-term memory is a memory concept and lives in
 * `@seanhogg/builderforce-memory/working`: {@link WorkingMemory} is what this run has
 * read, searched and changed (restated before every turn by its `brief`), and
 * `consolidate` / `mergeConsolidated` turn it into the per-area code map the next run
 * recalls. That package knows observations, never tool names.
 *
 * This module is the one place that maps the platform's tool names onto those
 * observations — every runtime's spelling (shared `write_file`, on-prem native
 * `write`/`create`, …) — so the editor, on-prem and the cloud engine record a run the
 * same way. {@link RunKnowledgeRecorder} is that adapter: it owns the run's
 * {@link WorkingMemory} and the tool names a run note lists.
 */

/**
 * The recorder's CONTRACT — what a loop or host hands across a package boundary. A
 * structural interface, not the class: a bundled `.d.ts` (brain-embedded's) carries its
 * own copy of a class, and two copies of a class with private fields are different
 * types, so a host's recorder could not be passed to the loop by its class.
 */
interface RunKnowledgeLog {
    setPrompt(prompt: string): void;
    record(name: string, args?: unknown): void;
    readonly isEmpty: boolean;
    readonly activity: RunActivity;
    /** The short-term brief for the next turn (`WorkingMemory.brief`), or null while not worth it. */
    brief(): string | null;
    /** The long-term code map this run consolidates into (`consolidate`), or null. */
    consolidate(opts?: ConsolidateOptions): ConsolidatedMemory | null;
}
/** What a run's memory carries across a host's step boundary (a durable tick). Plain data. */
interface RunKnowledgeState {
    memory: WorkingMemorySnapshot;
    tools: string[];
    /** Facts this run saved with `remember_fact`, so a resumed step's brief still lists them. */
    savedFacts?: SavedFact[];
}
/** A fact the run saved itself (`remember_fact`). */
interface SavedFact {
    key: string;
    content: string;
}

/**
 * MODEL FAILOVER — which model takes over once the recovery budget (`stallRecovery.ts`) is
 * spent. Split from `index.ts`; every name is still exported from the package entry.
 *
 * It began life in `brain-embedded`, a React package, which put it out of reach of the SERVER
 * reply loop — see `chooseStallFailover` for what that loop hand-rolled instead.
 */
/**
 * The gateway model surface, as `/llm/v1/models` returns it and both browser hosts
 * cache it. Structurally a superset of what `classifyModelFunding` takes, so one
 * cached object feeds both. A SERVER caller composes the same shape from the pool
 * constants it already has (see `BrainService.agentReply`).
 */
interface ModelFallbackSurface {
    /** The plan pool — every model this tenant may select. */
    data?: Array<{
        id?: string;
    }>;
    /** The curated tool-calling / coding subset of the pool. */
    codingModels?: string[];
    /** Models reachable through the tenant's OWN connected accounts (BYO). */
    byo?: {
        models?: Array<{
            id?: string;
            vendor?: string;
        }>;
    };
}
/**
 * The next model to try, or undefined when nothing untried is left.
 *
 * Preference order, and why:
 *  1. **BYO ∩ coding pool** — the tenant's own connected account (so the retry costs
 *     nothing against the plan allowance) AND curated for tool calling, which is the
 *     capability that just failed. Best on both axes.
 *  2. **Remaining BYO** — another connected account, before the shared free pool. A
 *     stall on BYO Grok that falls straight onto a shared coder surfaces as
 *     `shared_byo_unused` even though Claude/Codex/etc. were connected and free to
 *     try; preferring BYO here keeps the retry on the tenant's own keys.
 *  3. **Coding pool** — curated for tool calling, plan-funded (shared).
 *  4. **Rest of the plan pool.**
 *
 * A caller driving an AGENTIC turn should leave `data` unset: tier 4 is the general
 * plan pool, and falling a tool-loop onto a non-coder produces a run that flails and
 * ships nothing (the same reasoning as the gateway's coding-only backstop chain).
 *
 * `tried` holds every model already attempted this run, including the original pin.
 * A caller that pinned nothing (gateway auto-select) should pass its resolved model,
 * so the failover cannot hand back the model that just failed.
 */
declare function nextFallbackModel(surface: ModelFallbackSurface | null | undefined, tried: readonly string[]): string | undefined;

/**
 * Latency-aware failover — a turn that is handed over must not land on a model that is
 * many times slower than the run's primary when the primary is still serving.
 *
 * Measured (VS Code chat #60338): the stall failover moved small one-call code and verify
 * turns from `local/kimi-code/kimi-for-coding` (~6s a turn) onto
 * `direct/minimax/MiniMax-M3.1-Flash-Preview` at 97s, 46s and 25s a turn. Nothing was down:
 * the hand-off had no idea what the model it chose cost in wall-clock time.
 *
 * The rule: during a code or verify turn, a candidate whose measured p50 turn latency is
 * more than {@link MAX_FAILOVER_LATENCY_RATIO}× the primary's is passed over for one within
 * that budget. It is an ORDERING preference, never a veto: when every candidate is over budget
 * the fastest of them still takes the turn (a slow model beats none), and when the primary is
 * unavailable (an error, a 429, a model that is down) latency does not apply at all. A model
 * with no measurement is not evidence of slowness and stays eligible. The samples are the run's
 * own durations of turns that ACTED (`turn_succeeded.durationMs` with `acted`), keyed by the
 * RESOLVED model name, optionally seeded by the host from earlier runs (`RunPolicyOptions.latencySeed`).
 *
 * Pure and I/O-free.
 */
/** Per-model turn durations (ms), most recent last. Plain JSON: it rides the durable run state. */
type LatencySamples = Readonly<Record<string, readonly number[]>>;

/**
 * The run's PHASE MODELS — the optional model per phase a host seeds a run policy with, and
 * the reads {@link nextTurn} and the reducer make of them: which model reviews the change,
 * whether a verify-phase turn is a review, and the plan / code model a run with no model of
 * its own asks for. Split out of `policy.ts` so the reducer does not grow. Pure.
 */

/**
 * The optional model per phase. `review` is the model that judges the run's change in its
 * `verify` phase; a `verify` entry is that model's legacy name and applies only when no
 * `review` entry is set (read through {@link reviewPhaseModel}).
 */
type PhaseModels = Partial<Record<RunPhase | 'review', string | null>>;

/**
 * The model hand-off policy for ONE agent run, as a pure reducer.
 *
 * Every agent loop answers the same four questions before and after each turn: what
 * kind of call is this (plan, code, verify — or chat when no tools are on offer), which
 * model does it ask for and how strictly, which models must it route around, and when a
 * model is spent, who takes over. Those answers lived inline in the browser Brain's run
 * store, and each other host (the cloud durable and container loops, the server
 * addressed reply, the canvas, on-prem) carried its own partial copy — which is how one
 * loop retried a broken model on eighteen separate turns and another enforced a
 * failover budget over a failover that never happened.
 *
 * Here they are one state machine. A host asks {@link nextTurn} what to request, makes
 * the call, and reports what happened with {@link reduceRunPolicy}; the reduced state's
 * `outcome` says what the host must DO about it (re-ask, retry, fail, continue on a new
 * model). Traces, nudges, persistence and dispatch stay with the host. No I/O, no
 * clocks; the only foreign code that runs is a host-supplied fallback `pick`. The state
 * is plain JSON, so a host that runs one step per invocation (the cloud durable loop,
 * the container `llm` op) persists it between steps as it is.
 */

/**
 * The working phase of a tool-using run. Only ever moves forward. `verify` is the run's
 * verification stage: the host runs the project's checks itself (deterministically, not as
 * a model turn), and every model turn in it REVIEWS the change — so it asks for the
 * `review` role, the strongest models, unless the run was delegated mechanical checking
 * (`fixedRole: 'verify'`), which keeps the cheap `verify` role. See {@link nextTurn}.
 */
type RunPhase = Extract<ModelRole, 'plan' | 'code' | 'verify'>;
interface RunPolicyOptions {
    /** The model the run starts on; absent ⇒ the gateway auto-selects. */
    pinnedModel?: string;
    /** Ask the gateway not to cascade off the model. Applies only while one is set. */
    strictPin?: boolean;
    /**
     * Whether a release status ({@link PIN_RELEASE_STATUSES}) may drop the USER's pin.
     * The browser Brain treats a pin as the user's own choice and never routes around it;
     * the cloud loop pins on the run's behalf and drops it rather than fail the run. A
     * LOCK ({@link lockAfterFirstSuccess}) is always releasable.
     */
    pinReleasable?: boolean;
    /**
     * Keep the run on the model the gateway resolved — once a non-strict turn succeeds,
     * every later turn asks for that model (the cloud durable loop, whose DO ticks must
     * not hop models mid-task). A release status unlocks it; the next success re-locks.
     */
    lockAfterFirstSuccess?: boolean;
    /** Where the run starts — a resumed run that already changed code starts at `code`. */
    startPhase?: RunPhase;
    /** Model swaps one run may make after a stall. Defaults to `MAX_MODEL_FAILOVERS`. */
    maxFailovers?: number;
    /**
     * The role every tool turn asks for when the run was delegated ONE kind of work that
     * is not a working phase (an `explore` or `utility` sub-agent). Absent ⇒ the phase
     * (`plan` → `code` → `verify`) decides, which is every run that plans or ships work.
     */
    fixedRole?: ModelRole;
    /**
     * Model-id prefixes whose backend DECLINES a turn with {@link DECLINE_STATUS} (today
     * `evermind/` — a project's own self-learning head). A decline on one of them releases
     * a releasable pin or a lock like a {@link PIN_RELEASE_STATUSES} status, so the run
     * walks the gateway's cascade instead of dying on a head that is still learning.
     */
    decliningModelPrefixes?: readonly string[];
    /**
     * Pin the model a stall failover moves to STRICTLY. A host that fails over onto a
     * model because it already worked in this run (see {@link preferProvenFailover}) must
     * not let the gateway route straight back off it — a soft hint can be shadowed by the
     * tenant's connected-account seed.
     */
    strictFailover?: boolean;
    /**
     * On a stall, fail over first to a model that already ACTED in this run (a turn that
     * succeeded with tool calls — `turn_succeeded{acted: true}`), most recent first, and
     * only then to the host's `pick` / `surface`. A model that has emitted valid tool calls
     * in this very run is the strongest evidence a host holds about who can do the work.
     */
    preferProvenFailover?: boolean;
    /** Models the run routes around from its first turn (failures the session already
     *  proved). They join {@link RunPolicyState.broken}. */
    excludeModels?: readonly string[];
    /**
     * Optional model per phase, read by {@link nextTurn} for every phase. The review model
     * (`review`, legacy `verify`) drives the verify phase and overrides the run's own model
     * (a review is never the author's). `plan` and `code`
     * are the DEFAULT beneath it: they apply only while the run holds no model of its
     * own — no pin, lock or stall failover — so a failover that moved the run off its
     * coder is never undone by the phase table, and a fixed-role run (`explore`) is never
     * handed the coder's model. A phase model that broke this run is routed around like
     * any other. `null` means no model for that phase. `reviewModel` is the legacy alias
     * for `phaseModels.review`.
     */
    phaseModels?: PhaseModels;
    /** Legacy review model for the verify phase. `null` means none is configured. */
    reviewModel?: string | null;
    /** Per-model turn durations the host already measured (earlier runs) — the latency guard's
     *  starting evidence, before this run times its own turns (`latencyGuard.ts`). */
    latencySeed?: LatencySamples;
}
/** What the host must do about the event it just reported. */
type RunPolicyOutcome = {
    kind: 'none';
}
/** The plan turn reached for a code change: discard it and re-ask THIS turn as `code`
 *  (with `coderHandoffBrief`). */
 | {
    kind: 'reask_as_coder';
}
/** `hand_off` accepted — every later turn is `code`. */
 | {
    kind: 'handed_off';
}
/** `hand_off` after the plan was already handed off — answer the call with an error. */
 | {
    kind: 'hand_off_rejected';
}
/** A transport failure the policy routes around: re-ask this turn now. `broken` is the
 *  model left out for the rest of the run; `released` names a dropped pin/lock. */
 | {
    kind: 'retry_turn';
    broken?: string;
    released?: string;
    status?: number;
}
/** A transport failure the policy does not route around: the turn fails. */
 | {
    kind: 'fail_turn';
}
/** The spent model was swapped; the host re-prompts on `to`. */
 | {
    kind: 'failed_over';
    from: string | undefined;
    to: string;
    attempt: number;
    of: number;
}
/** Nothing untried within budget — the run stops and says so. */
 | {
    kind: 'failover_exhausted';
    tried: readonly string[];
};
interface RunPolicyState {
    readonly phase: RunPhase;
    /** The model the next turn asks for; undefined ⇒ auto-select. */
    readonly model: string | undefined;
    /** Whether `model` came from a lock rather than the pin or a failover. */
    readonly locked: boolean;
    /** The configured pin while it stands; cleared for good once a release drops it. */
    readonly pin: string | undefined;
    /** Strictness as configured; cleared for good once a pin is released. */
    readonly strictPin: boolean;
    /** Models that broke mid-turn this run — excluded from every later turn. */
    readonly broken: readonly string[];
    /** Models whose turn succeeded WITH tool calls this run, oldest first — the
     *  {@link RunPolicyOptions.preferProvenFailover} candidates. */
    readonly proven: readonly string[];
    /** Every model a stall failover has already burned, asked-for and resolved. */
    readonly tried: readonly string[];
    /** Recent turn durations per served model (`turn_succeeded.durationMs`) — what keeps a code or
     *  verify failover off a model many times slower than the primary. Optional: older snapshots lack it. */
    readonly latency?: LatencySamples;
    /** The model the pin RESOLVED to on its first acting turn — the latency guard's primary, keyed the
     *  way {@link latency} is (by resolved name), never by the unresolved pin. Optional: older snapshots lack it. */
    readonly pinResolved?: string;
    readonly failovers: number;
    /** Transport retries spent on the CURRENT turn; a success resets it. */
    readonly turnRetries: number;
    /** Turns answered while the run was still planning — what {@link handOffDue} reads. */
    readonly planTurns: number;
    /** The analysis budget already spent its one forced hand-off turn this run. */
    readonly handOffForced: boolean;
    /** Turns answered while the run was coding — what {@link changeDue} reads. */
    readonly codeTurns: number;
    /** The coding budget already spent its one forced change turn this run. */
    readonly changeForced: boolean;
    readonly outcome: RunPolicyOutcome;
    /**
     * The model that wrote the change, captured when verification starts. Every later
     * verify turn excludes it, even when no distinct review model is configured.
     */
    readonly authorModel?: string;
    readonly options: Readonly<Required<Pick<RunPolicyOptions, 'pinReleasable' | 'lockAfterFirstSuccess' | 'maxFailovers' | 'decliningModelPrefixes' | 'strictFailover' | 'preferProvenFailover'>> & Pick<RunPolicyOptions, 'fixedRole' | 'phaseModels' | 'reviewModel'>
    /** Whether the configured pin was strict — what a pin the run returns to is asked as. */
     & {
        pinStrict: boolean;
    }>;
}
/** How a request failed in transport — the host classifies, the policy decides. */
type TransportFailureKind = 
/** The model broke AFTER the gateway committed to it (in-band error, dropped stream). */
'interrupted'
/** The gateway was reached and the request failed (reset, timeout, HTTP status). */
 | 'transport'
/** The gateway was never reached — already retried with backoff by the transport. */
 | 'unreachable';
type RunPolicyEvent = 
/** The turn answered. `model` is what the gateway RESOLVED, when it said; `acted` —
 *  the turn called tools — makes that model a proven failover candidate. */
{
    type: 'turn_succeeded';
    model?: string;
    acted?: boolean;
    durationMs?: number;
}
/** The turn's tool calls include a code change (the implicit plan→code re-ask). */
 | {
    type: 'code_change_attempted';
}
/** The model called `hand_off` (planning ends explicitly). */
 | {
    type: 'hand_off';
}
/** The analysis budget was spent and the forced hand-off turn still did not hand off:
 *  planning ends anyway, so the coding role takes the next turn. */
 | {
    type: 'plan_budget_spent';
}
/** The host made this turn the hand-off (`hand_off` alone, a call required). */
 | {
    type: 'hand_off_forced';
}
/** The host made this coding turn the change (the change tools alone, a call required). */
 | {
    type: 'change_forced';
}
/** The run moved on to verifying its change. */
 | {
    type: 'verify_started';
}
/**
 * The model burned its whole stall budget. `resolvedModel` names what answered (the
 * only id on an auto-select turn); `pick` is the host's own fallback picker, `surface`
 * the gateway model surface — `pick` wins when both are present, neither ⇒ no failover
 * (unless the run prefers a proven model and has one).
 */
 | {
    type: 'stalled';
    resolvedModel?: string;
    surface?: ModelFallbackSurface | null;
    pick?: (tried: readonly string[]) => string | undefined;
    /** The model errored, was rate-limited or is down — not merely stalling: the latency guard
     *  steps aside, because any model that serves beats none. */
    primaryUnavailable?: boolean;
} | {
    type: 'transport_failed';
    kind: TransportFailureKind;
    model?: string;
    status?: number;
}
/**
 * The verifier cascade (cost PRD D1) moved the run one model tier up after a unit of
 * work failed its verifier, or back down to the unit's base once one passed. The next
 * turn asks for `to` strictly — a soft hint could be shadowed by the gateway's seed —
 * and the model it leaves is recorded as tried, so a later stall failover does not
 * pick it again (only the cascade's own de-escalation returns to it).
 */
 | {
    type: 'escalated';
    to: string;
};
/** What the next request asks for. */
interface TurnRequest {
    role: ModelRole;
    model: string | undefined;
    strict: boolean;
    excludeModels: string[];
}

/**
 * THE weak-first verifier cascade (cost PRD D1), as pure policy.
 *
 * A run's work comes in UNITS: a batch of code edits made in one turn, a finish attempt,
 * a structured answer. Each unit has a VERIFIER the host already owns — the changed-file
 * checks for code, the finish gates for a finish, a schema for structured output. Today
 * a failed verifier hands the SAME model the same problem again. The cascade says
 * instead: start the unit on the cheapest tier that can plausibly do it; when its
 * verifier fails, move ONE tier up the role's tier list (and raise reasoning one level),
 * carrying the failed attempt and the verifier's reason as a steer; give up escalating
 * after {@link MAX_UNIT_ESCALATIONS}; when the unit passes, step back down to where the
 * unit started so the next unit is weak-first again.
 *
 * Model state stays in the run policy (`reduceRunPolicy` `escalated`); this module only
 * decides. Pure, I/O-free; the state is plain JSON so a durable host carries it.
 */
/** What kind of work a unit is — names the verifier that judges it. */
type CascadeUnitKind = 'code_edit' | 'finish' | 'structured_output';
interface CascadeState {
    /** The unit currently being repaired, if one failed and has not passed since. */
    open?: {
        kind: CascadeUnitKind;
        escalations: number;
        baseModel?: string;
    };
    /** Tier steps taken this run (telemetry; also bounds reasoning escalation). */
    escalations: number;
    /** Reasoning levels raised above the role default for the current unit. */
    reasoningBoost: number;
}

/** The counter as it crosses a step boundary. */
interface ServedStreakState {
    streak: number;
    turns: number[];
    fired: number;
}
declare class CacheServedStreak {
    private streak;
    private readonly turns;
    private fired;
    constructor(saved?: ServedStreakState);
    /** A repeat the read cache answered (stub, covered window, replay, repeated write), on `step`. */
    served(step: number): void;
    /** A call the host actually ran - the run touched the world again. */
    ran(): void;
    get count(): number;
    /** Whether the streak is due a forced turn. */
    due(): boolean;
    /** A forced turn was spent on the streak: the count starts over. */
    consume(): void;
    /** The counter as plain data. */
    state(): ServedStreakState;
}

/**
 * surface — the optional ports a surface with its OWN tools and its OWN deliverables
 * hands the agent (PRD 35 §3.2, WS4 canvas).
 *
 * The Creation Canvas runs the board's tools (`canvas_*`, the tenant's MCP catalog) and
 * owes the user things the shared registry knows nothing about: a canvas change, an app
 * that was written, a document of the requested length. Two ports carry that, and both
 * are DATA plus the surface's own facts — never a loop and never a rule:
 *
 *   • {@link PlatformTools} — the surface's tools as a capability provider on the same
 *     run: what it can run right now, how to run one, and which of its calls hand the
 *     run from analysis to code. The tools policy narrows the catalog per turn.
 *   • {@link DeliveryLedger} — what the task still owes when a turn ends in prose, as
 *     {@link LadderRung}s. The stall policy walks them: restate, hand to a model that
 *     already acted, then fail, settle or fall through. The MECHANICS are the stall
 *     module's (`policy/stall/ladder.ts`); the surface supplies only which rungs hold
 *     and the words each one says.
 *
 * Plain types only, no `node:*`, no DOM.
 */

/** Why a turn ended without having finished: the output ceiling, or a call the provider could not parse. */
type TurnInterruption = "truncated" | "malformed-tool-call";
/** The ladder counters a surface reads to know how far a rung has gone (`RunState.stall.rungs`). */
interface LadderProgress {
    readonly rungs: Readonly<Record<string, number>>;
}
/** What a platform tool returned: the payload the model reads, and whether it failed. */
interface PlatformToolResult {
    data: unknown;
    /** Original host result for evidence checks when data was shortened for the model. Kept outside the transcript. */
    observedData?: unknown;
    isError?: boolean;
    /**
     * The tool was KILLED through its signal (a steered message or the person's Stop aborted it, and it rejected): the answer is the
     * steering policy's - interrupted by a message, or stopped - and its row fails, but the call does not count toward the failure streak.
     * A tool that came back keeps its own result and never sets this.
     */
    aborted?: true;
    /** The result's native blocks (text, pictures), kept on the tool row beside `data`, which the model reads as text when it is a string. */
    parts?: RunPart[];
    /** The result's own fields (a tool's details, its tool name), kept on the tool row (`RunMessage.meta`). */
    meta?: Readonly<Record<string, unknown>>;
    /**
     * The answer is a conversational one (a tool lookup, a declined confirm, a hand-off): it touched nothing, so it neither
     * counts as the run circling its read cache nor as work that ended the circle.
     */
    neutral?: true;
    /** The answer came from the surface's own read cache (a stub, a replay): it counts toward the run circling its reads. */
    cached?: true;
}
/** How a tool call with unusable arguments is declined, in this surface's words. */
interface MalformedCallPolicy {
    /** Appended to the truncated-call result: how THIS surface's tools take a long object. */
    retryHint?: string;
    /** Said once, after a round in which a call was declined — the remedy that matches why. */
    roundDirective(truncated: boolean): string;
    /** A call was declined (for the surface's trace). The tool never ran. */
    refused?(call: {
        name: string;
        arguments: string;
    }, truncated: boolean, outcome: unknown): void;
    /**
     * The surface's own answer to a call with unusable arguments, asked BEFORE the shared wording is used (additive): a surface whose
     * `ask_user` or `hand_off` has a corrective of its own, or that records the declined call itself. Nothing back ⇒ the shared wording
     * and {@link refused} stand; a result back is the call's row, and {@link refused} is not called.
     */
    answer?(call: {
        id: string;
        name: string;
        arguments: string;
    }, env: {
        step: number;
        truncated: boolean;
    }): Promise<{
        data: unknown;
        isError?: boolean;
    } | void> | {
        data: unknown;
        isError?: boolean;
    } | void;
}
/** The turn's relevance selection over the surface's catalog. */
interface PlatformSelection {
    /** The text tools are scored against (the request, plus the latest exchange). */
    query: string;
    /** The most tools one completion advertises. */
    limit: number;
    /** Tools the prompt names — advertised whatever the query scores. */
    required: ReadonlySet<string>;
    /**
     * The tools the run has called, in first-called order (additive): kept advertised for the rest of the run. The surface knows what
     * it ran - a tool reached through its router counts as the tool it reached, a pin outlives a compaction that dropped its call, and
     * an earlier run's calls pin nothing. Absent ⇒ the pins are read off the transcript's tool calls.
     */
    pinned?: Iterable<string>;
    /**
     * The surface's own relevance order over its catalog (additive): from the candidates, the ones that match the query, best first.
     * Absent ⇒ the shared scorer (`policy/tools/selectTools`), which the cloud and the canvas keep. The structure around it - required
     * tools first, the catalog-order backfill, the pins appended - is the shared one either way.
     */
    rank?(candidates: readonly ToolSchema[], query: string): readonly ToolSchema[];
    /** Hold {@link required} to {@link limit} too, in catalog order (additive; the Brain's rule). Absent ⇒ a required tool is never dropped. */
    capRequired?: boolean;
    /**
     * The role this turn asks for (additive; the run policy's phase). A `code` or `verify` turn is CAPPED (`policy/tools/roleCap.ts`):
     * the role's tool set plus {@link roleKeep} plus the tools that match the request, never the catalog-order backfill. {@link required}
     * always survives the cap - a tool the prompt names is advertised whatever the role. Absent, or any other role ⇒ the selection above stands.
     */
    role?: string;
    /** The surface's own vocabulary a capped role keeps (a Studio's build tools). */
    roleKeep?: Iterable<string>;
}
/** The surface's own tools, as a capability provider on the same run. */
interface PlatformTools {
    /**
     * The surface's catalog is the whole catalog: the shared registry's core set is not
     * advertised beside it, every call is the surface's to run, and a name it does not know
     * is the surface's to answer. Absent ⇒ the surface runs only the names the shared
     * registry does not, and the registry's catalog strategy applies.
     */
    closed?: boolean;
    /** This closed catalog enforces the same gates after resolving native aliases and paths. */
    governanceAfterRewrite?: true;
    /** The tools the surface can run right now. Read every turn: a rung may withdraw some. */
    schemas(progress: LadderProgress): readonly ToolSchema[];
    /**
     * The surface's say over THIS turn's menu, asked once per step before the request is built: it may force a turn (a narrower
     * set of tools, a call required, a brief that rides the request's volatile tail) or add to what the tools policy selected.
     * Nothing back ⇒ the policy's selection stands.
     */
    turn?(env: TurnEnv): Promise<TurnMenu | void> | TurnMenu | void;
    /**
     * A turn's calls have all run (additive): the surface folds the turn into its own progress detectors. Asked once per turn that
     * called tools, after the guards policy has folded it, before the next step's {@link turn}.
     */
    turnEnded?(env: {
        step: number;
    }): Promise<void> | void;
    /**
     * The surface keeps its own read coverage (additive): its exact-repeat and covered-window answers, and its record of what a read
     * SERVED, run inside {@link execute}. The agent's own read coverage then neither answers nor records the surface's reads, or a
     * repeated read would be judged twice and answered by whichever guard saw it first.
     */
    readsCovered?: boolean;
    /** The relevance selection the tools policy applies to {@link schemas}. */
    selection: PlatformSelection;
    /** Run one call. A refusal is a result the model reads, never a throw. */
    execute(name: string, args: Record<string, unknown>, env: {
        signal?: AbortSignal;
        progress: LadderProgress;
        callId?: string;
        step: number;
    }): Promise<PlatformToolResult>;
    /** Does this call end analysis and begin the work? The first one hands the run to the coder. */
    handsOff?(name: string): boolean;
    /**
     * The surface's own word on a tool of its that the shared catalog does not classify (additive): `{ mutates: false }` for a
     * tool it knows only reads. A governance class gate (`sideEffect`) judges the call by the catalog first, then by this, then as a
     * mutation - so an undeclared unknown tool stays fail-closed.
     */
    declared?(name: string): DeclaredToolEffect | undefined;
    /**
     * The surface's results are already the TEXT the model reads (a budgeted string): a string result becomes the tool row as it is,
     * not JSON-quoted. Absent ⇒ every result is serialised as JSON, as the canvas's are.
     */
    verbatimText?: boolean;
    /**
     * The most characters one result of this surface's tools may hand the model, for the serving model (additive). A surface that
     * guards its own context (the embedded runner's window-share guard) says its share here; absent ⇒ the agent's per-tool table,
     * sized by the window.
     */
    resultCap?(model: string | undefined): number | undefined;
    /**
     * Whether this call is a foreground command a steered message aborts (additive): the tool is stopped through its signal, so the
     * model reads the message that follows. The names are the surface's own; absent ⇒ the shared registry's commands only.
     */
    interruptible?(name: string, args: Record<string, unknown>): boolean;
    /**
     * The surface's `execute` watches the person's steers itself (additive): a foreground command it runs is stopped, and a wait on a
     * background job cut short, inside its own runner, and the result it returns already says so. The agent then does not wrap the call in
     * its own watcher - a second one would encode the same interruption twice and hide it from the surface's failure count.
     */
    watchesItself?: true;
    /**
     * The surface's say over a call BEFORE it dispatches (additive), asked from the kernel's `beforeDispatch` slot - which the loop does
     * not race against the person's Stop, so a long step of it (a hand-off that files tickets and starts children) ends before the run
     * settles. A `result` answers the call (it is not dispatched); a `rewrite` dispatches another call in its place (the tool router);
     * nothing back ⇒ the call dispatches as it is. Also asked of a call whose arguments never parsed (`malformed`).
     */
    preflight?(call: {
        id: string;
        name: string;
        args: Record<string, unknown>;
        arguments: string;
        malformed: boolean;
    }, env: {
        step: number;
    }): Promise<{
        result: PlatformToolResult;
    } | {
        rewrite: {
            name: string;
            args: Record<string, unknown>;
        };
    } | void> | {
        result: PlatformToolResult;
    } | {
        rewrite: {
            name: string;
            args: Record<string, unknown>;
        };
    } | void;
    /** How a call whose arguments never parsed is declined. Absent ⇒ the shared wording, no hint. */
    malformed?: MalformedCallPolicy;
}
/** What a surface sees when it shapes a turn's menu. */
interface TurnEnv {
    /** The absolute step. */
    step: number;
    /** The tools policy's selection for this turn (it reads the surface's `schemas` and `selection`). Asking is free; the answer is the policy's. */
    select(): Promise<readonly ToolSchema[]>;
    /** The delivery ladder's counters. */
    progress: LadderProgress;
    /** The calls in a row the run's read cache answered (`policy/tools/cacheServedStreak`). */
    cache: CacheServedStreak;
    /**
     * The menu the guards' forced-turn ladder decided for this step (`GuardPorts.progress.turns`), when a rule forced one: the plan
     * budget's hand-off turn, the change budget, a circling run, A3's escalation or finish. Absent ⇒ no rule forced the turn. The
     * kernel advertises it as it is unless the surface answers with its own menu (it may add to it, never decide again).
     */
    forced?: TurnMenu;
}
/** How a surface shapes one turn. */
interface TurnMenu {
    /** The whole menu of the turn, replacing the policy's selection (a forced turn's narrower set, the policy's set plus router tools). */
    tools?: readonly ToolSchema[];
    /** A call is required this turn. */
    toolChoice?: "required";
    /** Sections for the request's volatile tail (the forced turn's brief, a steer). Never persisted. */
    tail?: readonly string[];
    /**
     * The SURFACE's own final turn: an empty menu the model answers with its report (a finishing run's last turn). The kernel
     * treats it as it treats the guards' A3 finish: it advertises NO tools (whatever {@link tools} holds), takes no tool choice, is
     * never judged as a stall and is never sent back by a delivery rung (`DeliveryLedger.finalAccepted` is told instead).
     */
    final?: true;
}
/** What the stall ladder judges a turn that ended without calling a tool. */
interface DeliveryTurn {
    /** What the model said. */
    content: string;
    /** Set when the turn was cut off rather than finished. */
    interruption?: TurnInterruption;
    /** The model that answered, as the gateway resolved it. */
    model?: string;
}
/** One rung of the ladder a prose-ended turn must clear. */
interface LadderRung {
    /** The counter key (`RunState.stall.rungs`); stable across turns. */
    id: string;
    /** Does this rung hold for this turn? A rung that does not hold is stepped over. */
    applies: boolean;
    /** The directives for successive re-statements, softest first. */
    restate: readonly string[];
    /** Re-statements spent before a hand-off is tried (default 1). */
    free?: number;
    /**
     * What is said when the turn is handed to a model that already acted, in the surface's
     * words and naming the model that takes over. Absent ⇒ no hand-off is tried.
     */
    handoff?: (to: string) => string;
    /** Put what the model said into the transcript before the directive. */
    quote?: boolean;
    /** Said once with the run's first re-statement of this rung, and never again. */
    once?: string;
    /** What happens when every re-statement is spent. */
    spent: "fail" | "fall" | {
        settle: string;
    };
    /** Called when evaluation reaches this rung, whether or not it applies. */
    reached?(): void;
    /** Called with the attempt number each time this rung re-states. */
    onRestate?(attempt: number): void;
    /**
     * Re-stating this rung hands the run from authoring to review (the verify phase): the model that continues is the review
     * model. The surface says so only when the run changed something it can verify.
     */
    entersVerify?: boolean;
}
/** How a provider failure is spoken to the model, in this surface's words. */
interface ProviderFailureWording {
    /** Said when the turn moves to a model that already acted, naming it. Absent ⇒ the model reads nothing of it. */
    handoff?: (to: string) => string;
    /** Said when the turn is re-asked of the gateway's pool. Absent ⇒ the model reads nothing of it. */
    reroute?: string;
    /** The turn is being re-asked; for the surface's trace. */
    rerouted?(failure: {
        model?: string;
        message: string;
        step: number;
        outcome: Extract<RunPolicyOutcome, {
            kind: "retry_turn";
        }>;
    }): void;
    /** No model is left: the turn is abandoned. */
    abandoned?(failure: {
        model?: string;
        message: string;
    }): void;
}
/** What the task still owes, and how a prose-ended turn is judged. */
interface DeliveryLedger {
    /** The rungs this turn must clear, in order. Read live: the surface's own facts decide which hold. A surface that must ask something (a workspace's stop hook) answers with a promise. */
    rungs(turn: DeliveryTurn): readonly LadderRung[] | Promise<readonly LadderRung[]>;
    /**
     * The run's FINAL turn (A3's finish or the surface's own `TurnMenu.final`) was accepted as its answer. The ladder never judges a
     * final turn, so {@link rungs} is not asked for it: this is where a surface records what that skipped. Absent ⇒ nothing is told.
     */
    finalAccepted?(turn: {
        step: number;
        content: string;
    }): Promise<void> | void;
    /** Rungs whose counters survive a hand-off to another model (every other rung starts fresh). */
    sticky?: readonly string[];
    /**
     * Which of the agent's generic stall behaviours the ledger REPLACES. Each is off unless
     * stated, so a surface that declares deliverables still gets the generic behaviour it
     * did not take over.
     */
    owns?: {
        /** The rungs are the stall judgement: the narration heuristics do not also run. */
        narration?: boolean;
        /** {@link DeliveryLedger.accept} shapes the settled answer (the generic trim and ask-lift do not run). */
        settle?: boolean;
        /** The surface composes its own closing answer: no forced no-tools synthesis turn. */
        synthesis?: boolean;
    };
    /** The answer a turn that cleared every rung settles on. Used when {@link DeliveryLedger.owns}`.settle`. */
    accept?(content: string): string;
    /**
     * The turn's text as the stall judgement and the gates read it (additive): the model's own words, reasoning included, where the
     * transcript holds the turn as it is replayed. Absent ⇒ the replayed text.
     */
    judged?(content: string): string;
    /** The turn moved to another model (for the surface's session bookkeeping). */
    handedOff?(from: string | undefined, to: string): void;
    /** The wording of a provider failure's recovery. Absent ⇒ the failure is routed in silence. */
    providerFailure?: ProviderFailureWording;
    /** How the stall judgement is ordered and worded for this surface (additive; absent ⇒ the generic order and wording every other surface keeps). */
    stall?: StallStyle;
    /**
     * A prose turn did not end the run: the kernel sent it back with a correction, or took one more turn for a steer that arrived while it
     * was written (additive). The surface keeps what the person already watched stream in as its own durable block (`kept: "block"`), or -
     * for a model that stalled out and the run moved to another one - as the reply it was (`kept: "reply"`), and for a stall with nothing left to try that settles the run on the turn (`kept: "settled"`: the reply the run ends on, saved before the stall's step). Asked BEFORE the correction's
     * rows join the transcript, so what the surface saves lands in the order the person saw it.
     */
    sentBack?(turn: {
        step: number;
        content: string;
        kept: "block" | "reply" | "settled";
    }): Promise<void> | void;
}
/** The stall judgement's order and wording, as DATA a surface declares (`DeliveryLedger.stall`). */
interface StallStyle {
    /**
     * Judge the model's own narration BEFORE the rungs: a narrating turn is re-prompted ahead of any delivery rung, and a model that
     * spent its whole budget fails over - or stops with its notice - only once every rung is clear. Absent ⇒ the rungs come first.
     */
    narrationFirst?: true;
    /** A rung's directive joins the transcript as a USER row (the model reads it as the person's), not a system one; it then survives into the next run's seed. */
    nudgeAs?: "user";
    /** The model that takes over a stalled run reads the first nudge ALONE; the notice of the switch is for the person (the trace). */
    failoverNudgeOnly?: true;
    /** The stall is judged against the tools the turn ADVERTISED (its menu), not every tool the surface could run. */
    menu?: true;
    /**
     * What the person steered in while the last prose turn was written is taken FIRST, before any judgement of the turn: the turn is sent
     * back with their words (several join into ONE row, which is not marked the person's own), and nothing the turn owed is spent.
     * Absent ⇒ the turn is judged first and a steer arriving meanwhile is taken at the end.
     */
    steersFirst?: true;
    /** The re-prompt budget counts across the whole run until a turn calls a tool or the run fails over, whichever model served (absent ⇒ keyed by the model it was spent against). */
    runWideBudget?: true;
    /** A turn that said nothing is still the model's row: it is quoted before the correction, empty, so the next request reads what the model did. */
    quoteEmpty?: true;
    /**
     * The run's forced closing turn is asked ONLY for a run the consecutive-failure breaker stopped, with a prompt that names the
     * failure streak (`stallPolicy.synthesis`); every other ending forces no extra call. The reply is the run's answer, and the
     * request carries `ModelRequest.forcedFinish` so the surface records the turn as the forced one.
     */
    failureSynthesis?: true;
}

interface AskUserOption {
    label: string;
    description?: string;
    /** Mark the option the model would advise / the default pick — hosts in
     *  auto-answer mode pick the first recommended option when the user isn't
     *  asked. Optional; ignored by readers that don't support it. */
    recommended?: boolean;
}
interface AskUserPayload {
    question: string;
    options: AskUserOption[];
    /** Allow more than one option to be chosen (checkboxes + submit) instead of a
     *  single click. */
    multiSelect?: boolean;
}
/** The tool name every surface advertises this question under. */
declare const ASK_USER_TOOL = "ask_user";
/**
 * The `ask_user` tool as the model is shown it.
 *
 * NOT a platform action — an autonomous cloud agent has no live user to ask — so it
 * is injected by the CONVERSATIONAL loops only (the api's addressed-agent reply and
 * the Brain run store the editor/web chat drives) and intercepted as a terminal turn.
 */
interface AskUserToolSpec {
    type: "function";
    function: {
        name: string;
        description: string;
        /** JSON Schema for the arguments. */
        parameters: Record<string, unknown>;
    };
}
declare const ASK_USER_TOOL_SPEC: AskUserToolSpec;
/**
 * Coerce anything — raw tool arguments, parsed JSON off a fenced block — into a
 * renderable payload, or null when it isn't one.
 *
 * The threshold is deliberate and shared: a card is only meaningful with a prompt
 * AND at least two choices, so a producer that cannot clear it falls back to prose
 * (where the question at least still reads) instead of emitting a block the
 * consumer would decline.
 */
declare function coerceAskUserPayload(raw: unknown): AskUserPayload | null;
/**
 * Serialize a payload into the canonical fenced block. Shared so the producer and
 * {@link parseAskUser} can never drift on the format.
 */
declare function serializeAskUser(payload: AskUserPayload): string;
/**
 * The producer's ONE call: raw `ask_user` tool arguments → the block to reply with,
 * or null when the arguments don't make a card (the caller then keeps its prose).
 */
declare function askUserBlock(args: unknown): string | null;
/** Extract the payload from an assistant message, or null if none/invalid. */
declare function parseAskUser(text: string): AskUserPayload | null;
/** Remove the raw block so the message's prose reads cleanly beside the rendered
 *  card. Collapses the whitespace the removed block leaves behind. */
declare function stripAskUser(text: string): string;
/** The DOM id of a rendered question card. ONE convention, shared by the transcript
 *  that stamps it and any host that scrolls to it — so the two can never drift. */
declare function askUserAnchorId(messageId: number): string;
/** The minimal message shape {@link selectPendingAskUser} needs — structural on
 *  purpose, so this module stays free of any transcript import. */
interface AskUserMessageLike {
    id: number;
    role: string;
    content: string;
}
/** An unanswered question and the message carrying it. */
interface PendingAskUser {
    payload: AskUserPayload;
    /** The assistant message the question rides in (lets a host reveal its card). */
    messageId: number;
}
/**
 * The question the conversation is currently BLOCKED on, or null when there is none.
 * Walks back from the newest turn: the last assistant `ask-user` block wins, but a
 * user turn after it means the question was already answered (answering posts the
 * choice as the next user turn), so nothing is pending.
 *
 * Shared so a host never re-derives "is there an open question" — the same predicate
 * drives the pinned banner and any host-side pending affordance.
 */
declare function selectPendingAskUser(messages: readonly AskUserMessageLike[]): PendingAskUser | null;

/** The ceiling's plain-JSON state. Both fields are omitted when empty. */
interface WaitCeilingState {
    /** Consecutive wait-only turns with no ground progress. */
    waitTurns?: number;
    /** What the latest of those turns waited on — for diagnostics only; it never resets the count. */
    waitDigest?: string;
}

/**
 * VERIFIED WORK: has this run made its change AND seen it pass a check since?
 *
 * The progress detector's windows count what a stuck run never does — reach new ground,
 * move its tests. A FINISHED run stops doing those things too: its change is made, its
 * type-check passed, and what is left is wrap-up (a `git status`, a `git diff`, a ticket
 * list) before the final report. Read as a stall, that wrap-up was escalated and paused
 * for a human (VS Code chat #146477), and the escalation's forced "change tools only" turn
 * made the model invent an edit. So the detector asks this tracker first: a run with
 * verified work that trips an idle-shaped signal is told to FINISH, not to change more.
 *
 * Verified = at least one successful write this run, and a PASSING check observed after
 * the last successful write. A later write un-verifies it; a later failing check does too.
 * A finish is offered at most once per write: a run told to finish that goes idle again is
 * not finishing, and the ladder (escalate, then the third-rung finish) takes over (`finishOffered`).
 *
 * Pure; the state is plain JSON (absent fields in an older snapshot read as "no work yet").
 */
interface VerifiedWorkState {
    /** The run has made at least one successful write. */
    wrote?: true;
    /** A passing check was observed after the last successful write. */
    verified?: true;
    /** A `finish` was already offered since the last write: the next idle trip climbs the ladder instead. */
    finishOffered?: true;
}

/**
 * The REPEATED FULL SUITE: a run that re-runs a whole-suite command it already ran (`fullSuiteKey`) to confirm a fix —
 * VS Code chat #275 ran `pnpm run check` twice (3m24s, 4m58s) when four guards had failed. It is `reverifying`'s
 * suite-scale twin (`reverifyTracker.ts`, whose bounded sets it shares), and earns ONE advisory per suite: re-run only
 * the checks that failed. Advisory only — never a trip, never a block.
 *
 * The note is marked shown only when the detector actually returns it ({@link SuiteRepeat.take}): a turn that ends in
 * a trip or another advisory keeps it pending for the next signal-free turn.
 *
 * Pure; the state is plain JSON and bounded.
 */
interface SuiteRepeatState {
    /** Full-suite commands this run has run (bounded). */
    run?: string[];
    /** Suites whose repeat advisory was shown (once per suite). */
    shown?: string[];
    /** A repeated suite whose advisory is still owed. */
    pending?: string;
}

/**
 * The visit tally behind the CIRCLING-read guard: how many times a run has gone back to
 * one target, with which argument sets, and whether something with an unknown blast
 * radius ran in between (so the next re-read is fetching news, not circling).
 *
 * One tally, two hosts: the in-memory read guard (`ReadCoverage`, the browser Brain and
 * the VS Code loop) and the durable progress detector (`ProgressDetector`, the cloud
 * loop), which persists it between steps — so its state is plain JSON.
 */
/** Visits to one target before the model is told it is circling. Two reads of a long
 *  file is ordinary (read the top, jump to the section); the THIRD is the point where a
 *  pass stops being navigation and starts being a loop. */
declare const REVISIT_NUDGE_AT = 3;
/** Visits after which the advisory escalates from a reminder to an instruction. By the
 *  fifth read of one file the gentle version has demonstrably not worked. */
declare const REVISIT_HARD_AT = 5;
interface ReadVisit {
    /** How many times this target has now been read, including this call. */
    count: number;
    /** The distinct argument sets already used against it, oldest first, capped. */
    priorArgs: string[];
    /**
     * Something with an UNKNOWN blast radius (a shell command, a merge, an undo) ran
     * between the previous read of this target and this one, so this read may well be
     * returning different bytes. The advisory stays silent for it — re-reading after a
     * build or a codemod is exactly the right move — but the COUNT still stands, so a
     * model circling one file across three `run_command`s is still caught on the next read.
     */
    mayHaveChanged: boolean;
}
/** The persisted form: `[key, visit]` pairs, insertion order. */
type VisitTallyState = Array<[string, ReadVisit]>;
/**
 * The advisory to attach to a read result once a target has been visited enough times
 * to look like circling. Null below the threshold — the overwhelming majority of reads
 * carry nothing extra.
 *
 * Written as a diagnosis plus a next move, not a scolding: a model told only "you are
 * repeating yourself" tends to repeat itself apologetically. It is told what it has
 * already been given, why looking again will not help, and which of the two things it
 * should do instead — page FORWARD through the rest of the file from the offset its
 * last result named, or act on what it has.
 */
declare function revisitAdvisory(tool: string, target: string, visit: ReadVisit): string | null;
/**
 * Attach an advisory to a tool result without disturbing its shape. Object results gain
 * a `note` field (the same channel the tools' own guidance uses, so the model meets one
 * convention rather than two); anything else is wrapped so the original value survives
 * intact under `result`.
 */
declare function withAdvisory(result: unknown, advisory: string): unknown;

/**
 * The loop-breaker for re-reading.
 *
 * Three guards, one tally:
 *
 * 1. The EXACT repeat — same tool, same arguments. The run loop answers it with a stub
 *    telling the model to reuse the earlier result.
 *
 * 2. The CIRCLING read — seven DIFFERENT `read_file` calls shuffling a window up and
 *    down one 566-line file until the tool budget is gone and the one-line change the
 *    user asked for is never made. The exact-repeat guard stays silent for all of them;
 *    the visit tally ({@link VisitTally}) is what sees it.
 *
 * 3. The COVERED window — fourteen `read_file`s at shifting offsets (1050, 1080, 1105…)
 *    that all sat inside a window the run had already returned. An overlapping window is
 *    an exact-repeat in disguise: those lines are already above. The loop stubs (or
 *    replays from cache once compaction has dropped the original) and tells the model to
 *    page FORWARD. A jump to uncovered lines, and a page past a truncated window, still run.
 *
 * All three share the one question that decides whether they are still valid: "did
 * something just change what a re-read would see?" — answered once, by {@link
 * ReadCoverage.invalidate}.
 *
 * WHICH tools change what, and what a call is ABOUT, is the host's vocabulary (its tool
 * names, its shell classifier), so it arrives as {@link ReadCoverageTraits}; the rules
 * here are the same on every host. Pure: no clock, no I/O.
 */

/** The host's tool vocabulary, as the read guard needs it. */
interface ReadCoverageTraits {
    /** What a call VISITED — its target plus the question asked of it (`scope ∋ query`). */
    visitTarget(args: unknown): string | undefined;
    /** The bare target a call names (a path, a command, a query). */
    activityTarget(args: unknown): string | undefined;
    /** Joins a scope to the question asked of it in a {@link visitTarget}. */
    questionSeparator: string;
    /** Could this call have changed ANY file, unnamed (a shell command, a tree-rewriting git tool)? */
    isUnscopedMutation(tool: string, args: unknown): boolean;
    /** A file write / edit / delete. */
    isCodeChangeTool(tool: string): boolean;
    /** A tool that acts on the local workspace (not a platform / MCP call). */
    isLocalWorkspaceTool(tool: string): boolean;
    /** A local tool that PUBLISHES work (commit / push / open a PR). */
    isRepoPublishTool(tool: string): boolean;
    /** A host read of repository STATE (branches, PRs) that a publish moves. */
    isRepoStateReadTool(tool: string): boolean;
}
/**
 * What a successful read RETURNED, kept so an exact repeat can be answered from memory —
 * the "already above you" stub stops being true the moment compaction summarizes that
 * result away. `anchor` is the transcript message the result was handed to the model in
 * (opaque here; the run loop decides whether that message is still in the working context).
 */
interface CachedRead {
    /** The tool's UNTRIMMED result, kept only for the REPLAY — which serves the requested
     *  window from it and re-trims that to the budget. Never what coverage reasons from. */
    result: unknown;
    /**
     * What the model was actually SERVED (the trimmed window, before any advisory) — the
     * only honest answer to "which lines has it seen?". Coverage reads this; absent, the
     * result is taken as served whole (a host that does not trim).
     */
    served?: unknown;
    anchor: unknown;
}
/** What {@link ReadCoverage.coveredRead} hands the loop. */
interface CoveredRead {
    /** Inclusive first line of the request (after EOF clip). */
    start: number;
    /** Inclusive last line of the request (after EOF clip). */
    end: number;
    /** The covering read's cache — replay this when compaction dropped the original. */
    cached: CachedRead | null;
    /** The note the model should read instead of another copy of those lines. */
    note: string;
}
/**
 * Per-run tally of which reads have been made, which targets they were about, and how
 * often. One instance per run; the run loop owns it and drops it when the run ends.
 */
declare class ReadCoverage {
    private readonly traits;
    private readonly visits;
    /** Successful reads by `${tool}:${canonical args}` — the exact-repeat guard. */
    private readonly exact;
    constructor(traits: ReadCoverageTraits);
    private static exactKey;
    /** Was this visit ABOUT `target` — the target itself, or a question asked of it? */
    private visitedScopeIs;
    /** Has this exact read already SUCCEEDED this run, with nothing since that could have changed its answer? */
    isRepeat(tool: string, args: unknown): boolean;
    /** Keep what a SUCCESSFUL read returned, with the message that carried it. A no-op for
     *  a read that was never recorded (a failure has nothing to replay). */
    cacheResult(tool: string, args: unknown, cached: CachedRead): void;
    /** The cached result of an exact earlier read, or null when none is held. */
    cachedResult(tool: string, args: unknown): CachedRead | null;
    /**
     * Record a SUCCESSFUL read. Arms the exact-repeat guard for it, and returns the
     * resulting target visit — or null when the call names no target.
     */
    record(tool: string, args: unknown): ReadVisit | null;
    /**
     * A non-read call has run. Forget exactly the reads it could have changed — no more,
     * no less — for every guard:
     *
     * - An unscoped mutation (shell, merge, undo) forgets every cached ANSWER, and marks
     *   every target so its NEXT read is excused — but keeps the visit COUNT: the tally
     *   counts the model's behaviour, which a build in between does not change.
     * - A file write/edit/delete forgets its own target across every tool that reads it,
     *   plus every tree-wide answer; nothing about other files.
     * - A local tool that PUBLISHES work forgets the platform reads and the repo-state
     *   reads, and keeps the file reads.
     * - The remaining local tools change nothing a read observes.
     * - Anything else is a platform / MCP call: it forgets target-less platform reads.
     */
    invalidate(tool: string, args: unknown): void;
    /**
     * Answer a `read_file` whose window is already inside an earlier successful window of
     * the SAME file. Null for a jump to lines the earlier read did not return, and for a
     * page that extends past a truncated window — those still need the disk.
     */
    coveredRead(tool: string, args: unknown): CoveredRead | null;
    /**
     * Answer a `search_code` from a WIDER complete search already held (same query, an
     * ancestor scope), filtered to the narrower `path`. A derived 0 is never returned — a
     * parent's 0 may be a false negative, and the tool treats `truncated:false` as proof
     * of absence — so the narrower search must actually run.
     */
    derivedSearch(tool: string, args: unknown): Record<string, unknown> | null;
}

/** Identical failures before the model is told it is repeating itself. The first retry is free. */
declare const FAILURE_NUDGE_AT = 2;
/** Identical failures after which the advisory stops asking and starts instructing. */
declare const FAILURE_HARD_AT = 3;
/** The persisted form: `[fingerprint, attempts]` pairs. */
type FailureTallyState = Array<[string, number]>;
/** Per-run tally of which exact calls have FAILED, and how often. */
declare class FailureTally {
    private readonly failures;
    constructor(state?: FailureTallyState);
    /** Record a FAILED call. Returns how many times this exact call has now failed, including this one. */
    record(tool: string, args: unknown): number;
    /** This exact call SUCCEEDED: its earlier failures were transient after all. */
    clear(tool: string, args: unknown): void;
    /** Forget every recorded failure (the run changed course). */
    reset(): void;
    snapshot(): FailureTallyState;
}
/** The error text a failed tool result carries, bounded — quoted back to the model so
 *  the advisory argues from the answer it already got. */
declare function failureReason(result: unknown): string | undefined;
/**
 * The advisory to attach to a failed tool result once the identical call has failed
 * enough times to be a loop rather than a retry. Null below the threshold.
 */
declare function repeatedFailureAdvisory(tool: string, attempts: number, reason?: string): string | null;

/** Per path, the run's successful changes in order: `w:<hash>` or `e:<old>><new>`. */
type EditRevertState = Array<[string, string[]]>;

interface NoProgressState extends WaitCeilingState {
    seen: string[];
    idleTurns: number;
    /** The turn index each path was last read on, so a spaced revisit is re-engagement,
     *  not circling ({@link REGROUND_TURNS}). Absent in an older snapshot (no re-engagement). */
    lastSeenAt?: Record<string, number>;
    /** Fingerprints of the successful changes made so far, so a replayed change is not
     *  progress. Absent in an older snapshot. */
    changes?: string[];
    /** Consecutive turns whose only progress was churn; a ground turn clears it, a trip does not. Absent when 0. */
    churnTurns?: number;
    /** The last check/test result digest, so an unchanged re-run is not progress. */
    lastCheck?: string;
    /** Job ids of checks started in the background (newest last, bounded), so the poll that
     *  brings a job's answer back is judged as the check. Absent in an older snapshot. */
    checkJobs?: string[];
}

interface UnkeptClaimState {
    unkept: number;
}

/**
 * The EARLY READINESS STEER (PRD 45 §4.7 B1): the run declared it has what it needs
 * ("Now I have everything I need", "one final check, then I write") and then only read.
 * {@link UNKEPT_READY_AT} claims still make a TRIP (the steer/escalate/finish ladder), but one
 * unkept claim is already worth a one-off note on the NEXT turn — the model is one
 * read-only turn away from acting, and a gentle "make the edit now" arrives a full
 * {@link UNKEPT_READY_AT} turns earlier than the ladder's first steer.
 *
 * The threshold stays DATA ({@link UNKEPT_STEER_AT}, beside {@link UNKEPT_READY_AT}) —
 * the emitter never branches on a magic number. The advisory NEVER trips the ladder and
 * never counts toward {@link ProgressDetectorState.tripsBySignal}.
 *
 * Pure; the state is plain JSON.
 */

/** The advisory note, shown on exactly one following turn ("" when none). */
interface ReadinessAdvisoryState {
    note: string;
    /** The one shot has been spent — plain JSON so a durable resume never re-fires it. */
    fired?: boolean;
}

/**
 * The BATCHING NUDGE (PRD 45 §4.7 B4): two consecutive turns that EACH made exactly one
 * read-only call are serialising what independent reads could have been one batched
 * call (`edit_file`'s `edits` array, one `run_command` that runs the checks together).
 * The note lands on the NEXT turn as advice — it NEVER trips the ladder, never touches
 * {@link UNKEPT_READY_AT} or any other signal, and the turn with a write in it resets
 * the count because a write is real progress, not serial reading.
 *
 * The threshold stays DATA ({@link SERIAL_SINGLE_CALLS_AT}, beside the other
 * loop-economics thresholds) — the detector never branches on a magic number. The
 * count is of CONSECUTIVE single-readonly turns, so one busy turn breaks the streak.
 *
 * Pure; the state is plain JSON.
 */

/** The batching nudge's plain-JSON state, carried in the durable loop snapshot. */
interface BatchingNudgeState {
    /** Consecutive turns that each made exactly one read-only call. */
    streak: number;
    /** The one note has been shown — plain JSON so a durable resume never re-fires it. */
    fired?: boolean;
}

interface ReverifyState {
    /** Paths this run has written (most recent last, at most {@link MAX_REVERIFY_PATHS}). */
    writtenPaths?: string[];
    /** Written paths already read back since their last write (bounded likewise). */
    readBackSinceWrite?: string[];
}

/** The streak's plain-JSON state, carried in the durable loop snapshot. */
interface ReadOnlyStreakState {
    /** Consecutive turns whose calls were all read-only. */
    turns: number;
    /** Read-only calls across those turns. */
    calls: number;
}

/**
 * THE progress detector (cost PRD A3): the guards above, composed into one per-run
 * judgement — is this run still converging, and if not, what happens next?
 *
 * It watches five shapes of a stuck run, strongest first:
 *  - `edit_revert` — a change that puts a file back the way it was ({@link EditRevertTracker});
 *  - `repeated_failure` — the identical call failing {@link FAILURE_HARD_AT} times ({@link FailureTally});
 *  - `circling_read` — one target read {@link REVISIT_HARD_AT} times with nothing changing it ({@link VisitTally});
 *  - `unkept_ready` — {@link UNKEPT_READY_AT} turns that said the run had what it needed, then only read ({@link UnkeptClaimTracker});
 *  - `read_only_streak` — {@link READ_ONLY_STREAK_TURNS} all-read-only turns (or {@link READ_ONLY_STREAK_CALLS} read-only calls) in a row, new files or not ({@link ReadOnlyStreak});
 *  - `no_progress` — {@link NO_PROGRESS_TURNS} turns with no new file, no change the run had not already made, and no test change ({@link NoProgressTracker}).
 *
 * A turn that showed any of them is a TRIP, and trips escalate: the first is a steer
 * (a note the host shows the model on its next turn), the second asks the host to move
 * the run up one model tier, the third (and any later) ENDS the run autonomously — a
 * `finish` whose next turn offers no tools and tells the model to write its final report:
 * what it changed, how it was verified, what is NOT done and the one concrete blocker for
 * each open item ({@link progressStalledFinishNote}). The ladder never asks the human
 * whether to continue: `ask_user` is for business questions the model itself chooses to
 * ask, never a guard's "should I go on?" (VS Code chat #157440). After a trip the windows
 * start over, so one stuck stretch is one trip, not one per turn.
 * {@link LADDER_RESET_TURNS} ground-progress turns (new files, test or check movement; churn alone does not count) in a row clear the ladder, so unrelated
 * stretches far apart each start from a steer instead of adding up to a finish.
 *
 * A FINISHED run is not a stuck one. Once the run has VERIFIED work — a successful write
 * and a passing check after its last write ({@link VerifiedWork}; a background check counts
 * when its poll reports the job exited 0) — a trip on an idle-shaped signal
 * ({@link FINISHABLE_SIGNALS}: `no_progress`, `reverifying`, `read_only_streak`,
 * `unkept_ready`) is likely its wrap-up. The FIRST such trip is a steer that says so ("if
 * the request is fully done, report now; otherwise make the next change") — a verified first
 * part of a multi-part task must not end the task. From the second trip on the action is
 * `finish` instead of the ladder's rung: the host's next turn is the final report, with no
 * tools — never a forced edit, never a question for the human (VS Code chat #146477: a
 * finished, type-checked change was escalated, forced to invent an edit, then paused).
 * The early (second-trip) finish is offered once per write: a run that goes idle AGAIN after
 * one, with no new write, climbs the normal ladder (escalate, then the third-rung finish).
 * `edit_revert`, `repeated_failure` and `circling_read` keep the ladder. A `finish` is still
 * a trip (counted in `trips` and `tripsBySignal`). A check passes only when its runner is
 * the command's executable (`checkCommand.ts`), and VCS bookkeeping
 * (`git add/commit/status/diff/log/push`) is not a write.
 *
 * Every write is read through {@link changedPathsOf}, so a batched `edit_file({ edits })`
 * call counts as a write of each file it changes — for visits, read-backs, edit reverts
 * and the no-progress window alike. A DELEGATION's writes are read from its result
 * (`delegatedChanges.ts`): the files `wait_agents` / `spawn_agent(s)` / `hand_off` report
 * their children changed count as the run's own writes, and a returned child report is
 * progress — so a pure orchestrator whose sub-agents did the writing can earn verified
 * work with its own passing check (VS Code chat #157440). A report the host injects as a
 * message instead reaches it through {@link ProgressDetector.observeChildReport}. A wait on
 * children or a background job that are STILL RUNNING is neither idle nor a read.
 *
 * Pure and host-agnostic: the host says which calls only read and which mutate
 * unscoped. Its state is plain JSON, so the cloud durable loop — one model turn per
 * tick — carries it in its loop state and every tick judges the whole run.
 */

type ProgressSignalKind = "edit_revert" | "repeated_failure" | "circling_read" | "reverifying" | "unkept_ready" | "read_only_streak" | "no_progress";
interface ProgressSignal {
    kind: ProgressSignalKind;
    tool?: string;
    target?: string;
    count?: number;
    reason?: string;
}
/** What the host must do about a trip. */
type ProgressAction = {
    kind: "steer";
    trip: number;
    signal: ProgressSignal;
    note: string;
} | {
    kind: "escalate";
    trip: number;
    signal: ProgressSignal;
    note: string;
}
/** The run ends on its own report: the host's next turn offers NO tools and carries the
 *  note — never a forced edit, never a question for the human. `verified`: the change is
 *  made and a check passed after it, so an idle-shaped trip is wrap-up ({@link FINISHABLE_SIGNALS},
 *  {@link progressFinishNote}); otherwise it is the ladder's third rung, an honest report
 *  of what is done and what blocks the rest ({@link progressStalledFinishNote}). */
 | {
    kind: "finish";
    trip: number;
    signal: ProgressSignal;
    note: string;
    verified: boolean;
}
/** B1: a one-off note on the next turn — the FIRST unkept readiness claim. Never a
 *  trip: it does not touch the ladder, the trip count or `tripsBySignal`. */
 | {
    kind: "advisory";
    note: string;
};
/** `writtenPaths` / `readBackSinceWrite` are the `reverifying` tracker's ({@link ReverifyState}). */
interface ProgressDetectorState extends ReverifyState {
    visits?: VisitTallyState;
    failures?: FailureTallyState;
    edits?: EditRevertState;
    progress?: NoProgressState;
    claims?: UnkeptClaimState;
    /** The current all-read-only streak. Omitted when zero. */
    readOnlyStreak?: ReadOnlyStreakState;
    /** Trips so far this run. */
    trips?: number;
    /** Trips so far this run, by the signal that caused each (run telemetry, PRD 35 §8.2). */
    tripsBySignal?: Partial<Record<ProgressSignalKind, number>>;
    /** Turns this run that claimed readiness and then only read — every one, never reset
     *  by a trip (the claim tracker's own count is the CURRENT streak). */
    unkeptTurns?: number;
    /** Consecutive signal-free ground-progress turns, toward {@link LADDER_RESET_TURNS}. Omitted when 0. */
    quietTurns?: number;
    /** The steer the NEXT turn shows the model, until that turn ends. */
    steer?: string;
    /** B1: the one-off readiness advisory awaiting its one turn ("" when none). */
    advisory?: ReadinessAdvisoryState;
    /** B4: the batching nudge's plain-JSON state (streak + one-shot fired flag). */
    batching?: BatchingNudgeState;
    /** Whether the run wrote, and a check passed after its last write ({@link VerifiedWork}). Omitted when empty. */
    work?: VerifiedWorkState;
    suites?: SuiteRepeatState;
}

interface ReadsWithoutSpawnState {
    /** Read calls since the run started, while no spawn had been attempted. */
    reads: number;
    /** A spawn was attempted — the counter stops for the rest of the run. */
    spawned: boolean;
    /** The nudge was given — it fires once per run. */
    nudged: boolean;
}

/**
 * Evidence ledger (PRD 45 §4.2) — the pure half of the deterministic run gates.
 *
 * Evidence is a host fact keyed by the BYTES ON DISK. The ledger never hashes
 * anything itself (pure: no I/O, no clock — callers pass `at`) and never accepts
 * model prose: the only way a check lands here is the host calling `record` with
 * the content hash the host computed. A model's transcript line
 * `npx tsc | grep | head; echo DONE` has no path into this module — and even a
 * forged CheckRecord is useless, because the gate looks evidence up by the hash
 * of the file's real bytes, which the model does not control.
 *
 * Keys are normalised through {@link normalizeEvidencePath}: backslashes become
 * forward slashes so a Windows absolute path and a repo-relative path for the
 * same file share one entry. Hosts that want repo-relative display paths
 * (FileEvidence.path) simply pass repo-relative keys; the module echoes them.
 *
 * Rules:
 * - `record` for a non-latest hash is DROPPED — a stale check finishing late,
 *   after the file was rewritten, must never bless the new bytes.
 * - `noteWrite` drops evidence for older hashes of the path. Correctness never
 *   depends on it: the gate hashes the bytes at gate time and asks `for(hash)`,
 *   so a forgotten `noteWrite` only leaves memory that a lookup then misses.
 * - Lifetime is one run; `snapshot`/`createEvidenceLedger(resume)` exist so a
 *   host persisting between steps (the cloud durable loop) can carry it.
 */
type CheckKind = "diagnostics" | "typecheck" | "test" | "guard";
interface CheckRecord {
    kind: CheckKind;
    /** "lsp", "pnpm --filter @builderforce/agent-tools typecheck", "check:source-package-graph" */
    name: string;
    /** unavailable = no such check here, or it timed out (OD-3) — never a pass. */
    outcome: "pass" | "fail" | "unavailable";
    /** The process exit code the HOST captured; null for lsp/unavailable. */
    exitCode: number | null;
    /** ≤ 20 lines "path:line:col severity message (code)". */
    findings: readonly string[];
    /** epoch ms, passed in — the module stays clock-free. */
    at: number;
    /** Last ~2 KB of the check's combined output, present on a FAILING check — why it failed, not just the exit code. */
    outputTail?: string;
}

/**
 * Gate decisions (PRD 45 §4.3) — the pure half of the deterministic run gates.
 *
 * Every gate takes facts and returns a {@link GateVerdict}; none does I/O. The gates
 * trust only what is in the {@link EvidenceLedger}, and the ledger is keyed by the
 * bytes on disk — so evidence the model *claims* in its output can never satisfy a
 * gate. A line in a model's transcript such as
 *
 *     npx tsc | grep error | head -20; echo DONE
 *
 * never reaches this module: no host code parses model output into CheckRecords.
 * Even a forged record is useless, because the gate looks evidence up by the hash of
 * the file's real bytes at gate time (`OutgoingFile.hash`, computed by the host from
 * the file itself), and the model does not control that hash. A `tsc | grep | head`
 * pipe also hides the real exit code behind `head`'s — which is exactly why the host
 * captures process exit codes itself and why a record without a host-captured hash
 * match counts for nothing here.
 *
 * A required check passes when its `outcome` is "pass". "unavailable" passes AND is
 * reported in the verdict's `unavailable` list (OD-3: shown in the approval prompt,
 * never reported as verified). "fail" refuses. A diagnostics record additionally
 * fails on any `error`-severity finding for the file, even when its outcome says
 * pass — the LSP is the source of truth there, not the exit code.
 *
 * `outgoingGate` is THE ship gate: it fires at `git_commit` (advisory), `git_push`
 * and `open_pull_request` (refusal), and ticket completion (via the host). A file
 * changed by `run_command`, a sub-agent, or the human in the editor is handled
 * identically — the host re-hashes the bytes and the gate asks for evidence against
 * the new hash. Deleted paths need no checks of their own; the owning package's
 * typecheck covers what imported them (PRD §4.2).
 */

interface EvidencePolicy {
    /** By extension, e.g. ".ts": ["diagnostics","typecheck","test"]. */
    required: Readonly<Record<string, readonly CheckKind[]>>;
    /** A NEW source file must ship with a test in the same push. */
    newSourceNeedsTest: boolean;
    /**
     * New source files the test rule does not apply to — regex sources matched against the
     * normalised path (barrels, type-only modules, declarations, config, scripts, label
     * catalogs, fixtures). Absent ⇒ none exempt.
     */
    newSourceTestExempt?: readonly string[];
    /**
     * What counts as a new file's test in the same push. `stem`: `x.test.ts` / `x.foo.test.ts`
     * named after the file; `directory`: any test in the file's directory, or a test named
     * after the directory beside it (`detectors.write.test.ts` next to `detectors/`);
     * `import`: a test whose host-read imports resolve to the file. Absent ⇒ `["stem"]`.
     */
    newSourceTestCoverage?: readonly NewSourceTestCoverage[];
    /** Per check; a timeout records "unavailable", never "pass" (OD-3). */
    checkTimeoutMs: number;
}
type NewSourceTestCoverage = "stem" | "directory" | "import";
interface OutgoingFile {
    /** Key the ledger was recorded under (repo-relative with forward slashes, or absolute). */
    absPath: string;
    /** Hash of the file's bytes AT HEAD (what is pushed), computed by the host at gate time. */
    hash: string;
    isNew: boolean;
    deleted: boolean;
    /**
     * Set when the host could not verify the pushed bytes (e.g. the file is also modified
     * in the working tree, so on-disk checks would test other bytes). The gate reports it
     * "unavailable" with this reason and never passes it on working-tree evidence (OD-3).
     */
    unavailable?: string;
    /**
     * Set by the host from the file's bytes at HEAD when it is a barrel (only re-exports) or a
     * type-only module (see `isDeclarationOnlySource`): no behaviour to test, so the
     * new-source-needs-a-test rule exempts it whatever its name.
     */
    declarationOnly?: boolean;
    /**
     * Why the host could not classify the file as declaration-only (e.g. its bytes could not be
     * read). Informational and FAIL-CLOSED: it never drops a required check or the test
     * requirement (unlike `unavailable`); it is only appended to a missing-test refusal.
     */
    classifyNote?: string;
    /**
     * For a test file: the paths its relative imports resolve to (same key space as
     * `absPath`, extension optional). Read by the host from the pushed bytes.
     */
    imports?: readonly string[];
}
/** OD-1: an independent review verdict, produced by a different model over the diff. */
interface ReviewVerdict {
    reviewerModel: string;
    verdict: "approved" | "changes_requested";
    diffHash: string;
    /**
     * BLOCKING findings only: a defect that would ship broken behaviour, data loss, a security
     * hole, a failing build or test, or a stated requirement left unmet. An advisory never
     * belongs here — an advisory-only review is a pass.
     */
    findings: readonly string[];
    /** Style, speculative, hardening and documentation notes. Never a reason to refuse. */
    advisories?: readonly string[];
    /**
     * 1-based indices into the prior blocking list the reviewer was shown, naming which of
     * those findings are STILL unresolved. Present (even empty) means the reviewer answered
     * the resolution question; absent means it did not, and the cap falls back to text match.
     */
    unresolvedPrior?: readonly number[];
}

/**
 * SHIP POLICY (PRD 48 §2) — what an autonomous run does with finished work, as a standing
 * RULE rather than a mid-run question. ONE contract for every host:
 *
 *  - it is a PROJECT setting, stored per tenant and read/written through the API
 *    (`GET`/`PUT /api/manager/:projectId`, the `manager.configure` MCP tool);
 *  - the VS Code extension fetches the project's effective policy per run, and
 *    brain-embedded narrows it for a sub-agent (`leave_uncommitted`) or a chat-scoped
 *    publish hold;
 *  - the cloud maps it from the same project settings (`pull_request`, merge by the sweep).
 *
 * Everything that decides or states shipping reads this module, so the directive the model
 * reads, the nudge that re-prompts it, and the tool gate that refuses a publish can never
 * disagree: {@link publishVerbOf} is THE publish matcher, {@link publishAllowed} THE gate,
 * {@link shipDirective} / {@link shipNudge} THE prose.
 *
 * Pure: strings, sets and predicates — safe in every bundle.
 */
/** What the run does with a finished change. */
type ShipMode = "leave_uncommitted" | "commit" | "commit_push" | "pull_request";
/** Where a policy came from — named in the directive, the refusal, diagnostics and the final report. */
type ShipPolicySource = "project_settings" | "chat_hold" | "subagent" | "person_grant" | "default";
/** The chat turn that set a publish hold (`brain-embedded` `runStore/publishHold.ts`). */
interface ShipHold {
    /** 1-based position of the user turn that set the hold. */
    messageNumber: number;
    /** That turn's words — quoted on a refusal so the model sees the exact instruction. */
    text: string;
}
interface ShipPolicy {
    mode: ShipMode;
    /** pull_request only: when the PR merges. 'never' = a human merges. */
    merge: "never" | "immediate" | "on_green";
    /** pull_request only: a recorded independent review/sign-off is required before merge. */
    review: "none" | "required";
    /** Provenance, shown in the directive and diagnostics. */
    source: ShipPolicySource;
    /** Set by {@link narrowByHold}: the chat turn holding every publish. */
    hold?: ShipHold;
}

/** Every blocker kind, and whether an agent may report it itself (a host owns the rest). */
declare const BLOCKER_KINDS: {
    readonly access_denied: {
        readonly agentReportable: true;
    };
    readonly missing_dependency: {
        readonly agentReportable: true;
    };
    readonly environment_unavailable: {
        readonly agentReportable: true;
    };
    readonly requirements_conflict: {
        readonly agentReportable: true;
    };
    readonly budget_exhausted: {
        readonly agentReportable: false;
    };
};
type RunBlockerKind = keyof typeof BLOCKER_KINDS;
interface RunBlocker {
    readonly kind: RunBlockerKind;
    readonly reason: string;
    readonly evidence: string;
    readonly nextAction: string;
}

/**
 * policy/guards/forced — the types of A3's forced-turn ladder, as DATA a surface binds.
 *
 * A3's trips (steer / escalate / finish) and the run-policy budgets (plan, change, no-progress) decide that a turn must
 * be narrower than the tools policy's menu: `hand_off` alone while planning, the change tools alone once coding, the
 * obligation (ticket) tools for a finishing run's record turns, then no tools at all (the run's final report). The
 * MECHANICS live once, here (`./ladder.ts`, `./turns.ts`); a surface supplies only the vocabulary (its hand-off tool, its
 * question tool, its obligation tools) and the facts the rules read (`ProgressFacts`). Never branches on
 * `RunPolicy.entryPoint`. No `node:*`, no DOM.
 */

/** The trip a later turn's menu acts on: an escalation or a finish (a steer rides the next turn's opening, never forced). */
type DueTrip = Exclude<ProgressAction, {
    kind: "advisory";
} | {
    kind: "steer";
}>;
/** The ladder's state across a step boundary (`LoopGuardState.forced`). Plain JSON. */
interface ForcedLadderState {
    /** An escalate / finish a later turn's menu acts on — kept until one takes it, so a budget that forces the next turn first never drops it. */
    due?: DueTrip;
    /** An unverified finish was deferred once for a forced change turn. */
    deferred?: true;
    /** The run is FINISHING with its obligation tools on offer: how many more turns may still record work before the last one offers nothing. */
    recordLeft?: number;
    /** The run entered a finish (a record turn or its final no-tool turn): sticky for the rest of the run. */
    finishing?: true;
}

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

/**
 * A model call a policy makes on the run's behalf (the compaction summary) is PAID like a turn: held at `size` against the run's cap
 * and the shared ledger first (waiting, or refused, as a turn is), then charged from its usage. `call` receives the `max_tokens`
 * the hold was priced for (the policy's own, or a shorter one the ledger granted) and must send exactly that. `null`: the hold was
 * refused for good (or the run was cancelled) and NO call was made: the policy falls back to what needs no model.
 */
type PaidCall = <T extends ModelCompletion>(size: TurnSize, call: (maxOutputTokens: number | undefined) => Promise<T>) => Promise<T | null>;
/** What every policy hook sees: the run, its policy, its state and its ports. */
interface PolicyContext {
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
    /** A3's final turn: it advertises no tools, yet it is the run's own turn — its role and model are the run's, not `chat`'s. */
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
    served?: {
        model?: string;
        interruption?: TurnInterruption;
    };
}
/** One tool call, as the policy sees it. */
interface PolicyToolCall {
    id: string;
    name: string;
    args: Record<string, unknown>;
}
/** What a stall decision does: steer, escalate, pause, settle on an answer of its own, or fail the run. */
type StallAction = "steer" | "escalate" | "pause" | "settle" | "fail";

/** Section 5 of the pipeline map. IDs are diagnostic protocol fields, not UI copy. */
declare const WORKFLOW_STAGES: readonly ["surface", "start", "route", "work", "opening", "compose", "kernel", "dispatch", "spawn", "ledger", "finish", "settle", "grade", "outcome"];
type WorkflowStage = typeof WORKFLOW_STAGES[number];
type WorkflowStatus = 'running' | 'completed' | 'failed' | 'blocked' | 'cancelled';
declare const WORKFLOW_OPERATIONS: {
    readonly model_request: "kernel";
    readonly model_synthesis: "kernel";
    readonly context_pack: "opening";
    readonly governance_check: "dispatch";
    readonly guard_check: "dispatch";
    readonly platform_preflight: "dispatch";
    readonly approval_wait: "dispatch";
    readonly human_wait: "dispatch";
    readonly store_save: "settle";
    readonly memory_consolidate: "settle";
    readonly memory_commit: "settle";
    readonly host_settle: "settle";
    readonly close_out: "finish";
};
type WorkflowOperation = keyof typeof WORKFLOW_OPERATIONS;
interface WorkflowMetric {
    schemaVersion: 1;
    id: string;
    stage: WorkflowStage;
    runId?: string;
    entryPoint: string;
    step: number;
    operation?: WorkflowOperation;
    status: WorkflowStatus;
    startedAt: number;
    endedAt?: number;
    durationMs?: number;
    /** Numeric facts only: never prompts, credentials, paths or tool arguments. */
    counters?: Record<string, number>;
}
interface WorkflowStageSummary {
    stage: WorkflowStage;
    status: 'not_observed' | 'incomplete' | 'partial' | WorkflowStatus;
    attempts: number;
    completed: number;
    failed: number;
    blocked: number;
    cancelled: number;
    running: number;
    /** Null means unmeasured. Sum/max cover observed finished attempts, excluding gaps. */
    totalMs: number | null;
    maxMs: number | null;
    latestCounters?: Record<string, number>;
    operations?: (Omit<WorkflowStageSummary, 'stage' | 'operations'> & {
        operation: WorkflowOperation;
    })[];
}
interface WorkflowSummary {
    schemaVersion: 1;
    observedStages: number;
    totalStages: number;
    runIds: string[];
    stages: WorkflowStageSummary[];
}

interface AssignedWork {
    id: string;
    criteria: readonly string[];
}
interface WorkEvidence {
    id: string;
    status: "done" | "blocked" | "in_review";
    /** Verification evidence, review handoff, or the declared blocker. */
    detail: string;
}
/** Bound to the authenticated run by its host. */
type RunWorkPort = {
    assigned: readonly AssignedWork[];
} & ({
    settleAfterRun: true;
    evidence?: never;
} | {
    settleAfterRun?: false;
    evidence(ids: readonly string[]): Promise<readonly WorkEvidence[]>;
});
interface WorkLedgerItem extends AssignedWork {
    evidence?: WorkEvidence;
}
interface RunWorkScorecard {
    assigned: number;
    done: number;
    blocked: number;
    inReview: number;
    open: number;
}

/**
 * Cost levers — the ONE on/off decision for every LLM cost-optimization lever.
 *
 * Each lever in the PRD (A1…F3) ships behind its own id here instead of a
 * bespoke env flag per feature, so rollout, kill switch and the control group in
 * the cost metrics all read the same answer.
 *
 * Resolution, first match wins:
 *   1. `COST_LEVER_<ID>` in env — `on` / `off` (also 1/0, true/false), or an
 *      integer 0–100 = the share of tenants it is on for.
 *   2. `COST_LEVERS_ALL=off` — global kill switch for every lever.
 *   3. The manifest default (`rollout`, 0–100).
 *
 * A percentage is applied by a stable FNV-1a bucket of `<leverId>:<tenantId>`,
 * so a tenant stays in the same arm across requests and isolates, and different
 * levers split tenants independently. No tenant id → the lever is on only at 100.
 *
 * On-device hosts (the VS Code extension, the on-prem runtime) have no tenant on the
 * local path, so they bucket by a stable INSTALL id instead ({@link isOnDeviceCostLeverOn})
 * — one install stays in one arm, and a 10% lever reaches about 10% of installs rather
 * than none of them.
 */
type CostLeverId = 'a2_run_budget' | 'a3_progress_detector' | 'b1_stable_prefix' | 'b2_semantic_cache' | 'b3_single_flight' | 'b4_agent_answer_replay' | 'c2_observation_masking' | 'c3_task_state' | 'c4_adaptive_context' | 'c5_cloud_repo_map' | 'c6_rerank' | 'c7_tool_output_policy' | 'c8_token_compression' | 'c10_outline_first_reads' | 'c9_price_tier_budget' | 'd1_verifier_cascade' | 'd2_difficulty_router' | 'd3_routing_exploration' | 'd4_role_reasoning' | 'd5_output_caps' | 'd6_batch_api' | 'd7_deterministic_handlers' | 'd8_parallel_tool_calls' | 'e1_skill_ranking' | 'e2_specialists' | 'e5_verified_local_label';

/**
 * The run-outcome write-back's TELEMETRY half — the PRD 35 §8.2 uniform outcome row.
 *
 * Every entry point's run ends in one row (`@builderforce/agent-run`'s `RunOutcomeRow`).
 * A client posts it to `POST /llm/v1/run-outcome` beside the routing fields, under the
 * SAME field names, so an adapter spreads the row into the request and nothing is
 * renamed on the way. {@link parseRunOutcomeTelemetry} validates each field and drops
 * the ones that do not hold — a malformed counter is a missing fact, never a rejected
 * report. Pure and dependency-free, like the rest of this package.
 */
/** Every entry point a run can be labelled with (PRD 35 §3.2) — the ONE list. A telemetry
 *  label only: nothing branches on it for behaviour. */
declare const ALL_ENTRY_POINTS: readonly ["vscode", "web", "rovr", "canvas", "on-prem", "cloud"];
type EntryPoint = (typeof ALL_ENTRY_POINTS)[number];
/** The entry points a client may label its run with. `cloud` is scored server-side and
 *  never accepted off the wire (a client claiming it would double-count). */
type ClientEntryPoint = Exclude<EntryPoint, 'cloud'>;
/** The declared verify phase's result. */
type RunVerifyResult = 'passed' | 'failed' | 'not-run';
/** The §8.2 fields, as a client sends them and as the scorer records them. */
interface RunOutcomeTelemetry {
    entryPoint?: ClientEntryPoint;
    toolCalls?: number;
    toolErrors?: number;
    tokens?: number;
    cacheReadTokens?: number;
    compactions?: number;
    stallRecoveries?: number;
    escalations?: number;
    verify?: RunVerifyResult;
    /** The step the first spawn happened on; `null` = the run spawned nothing. */
    firstSpawnTurn?: number | null;
    coveredReadStubs?: number;
    shellFileReads?: number;
    repoErrors?: number;
    contextPackTokens?: number;
    /** `ok` | `refreshed` | `degraded:<reason>`, at most {@link MODEL_PREFLIGHT_MAX} chars. */
    modelPreflight?: string;
    unkeptReadyClaims?: number;
    /** The A3 progress trips, by signal. */
    progressTrips?: Record<string, number>;
    /**
     * Set on a SUB-AGENT's row: the `clientRunId` its owner's row was reported under, so a child is
     * one more row of the owner's tree and never a second run of it. The row's OWN run id is the
     * request's `clientRunId` (the idempotency key), so only the parent needs a field.
     */
    parentRunId?: string;
}

/**
 * Learned Model Routing (PRD 13) — the RUN-OUTCOME write-back contract.
 *
 * `POST /llm/v1/run-outcome` is the door a NON-cloud run (on-prem host, IDE-native,
 * external SDK) uses to teach the same routing table that cloud runs teach. Both
 * halves of that door live here so they can never drift:
 *
 *   • the CLIENT builds a {@link RunOutcomeRequest} — it is the only place field
 *     names are spelled, so an on-prem host cannot invent `status` where the route
 *     reads `terminalStatus`;
 *   • the ROUTE hands the raw JSON body to {@link parseRunOutcomeRequest}, which
 *     validates and normalizes it into the {@link NormalizedRunOutcome} the scorer
 *     records.
 *
 * Pure and dependency-free: no env, no fetch, no DB. The transport (base URL,
 * bearer, retries) belongs to whoever calls it.
 *
 * The body also carries the PRD 35 §8.2 uniform outcome row (`runOutcomeTelemetry.ts`),
 * under the row's own field names.
 */

/** How a run ended. Non-'completed' scores 0 (see the api's `computeOutcomeScore`). */
type TerminalStatus = 'completed' | 'failed' | 'cancelled';
/** Where the run executed. Anything non-'cloud' has no `executions` row. */
type OutcomeSource = 'cloud' | 'onprem' | 'ide' | 'external' | 'canvas';
/**
 * The JSON body a client POSTs. `terminalStatus` wins; `success` is a friendly
 * boolean alias for callers that only know "did it work".
 */
interface RunOutcomeRequest extends RunOutcomeTelemetry {
    /** Idempotency key — ONE outcome per id. The client's own execution/run id. */
    clientRunId: string;
    /** The model the run actually used (what it locked onto, not what it asked for). */
    model: string;
    source?: OutcomeSource;
    terminalStatus?: TerminalStatus;
    /** Alias for `terminalStatus`: true → completed, false → failed. */
    success?: boolean;
    actionType?: string;
    /** The model ROLE `model` played in this run (plan · code · review · verify · explore · chat ·
     *  utility) — lets the router rank per role. The route validates it; unknown → dropped. */
    role?: string;
    projectId?: number | null;
    taskId?: number | null;
    merged?: boolean;
    ciGreen?: boolean;
    degraded?: boolean;
    steps?: number;
    costMc?: number;
    approved?: boolean;
    /** The run died on a provider rate limit — an AVAILABILITY signal that demotes the
     *  model without teaching the router it is low-quality. */
    rateLimited?: boolean;
    /**
     * Whether this outcome teaches the routing table. Default true. A run that is not
     * evidence about CODING models (a Creation Canvas turn) reports with `false`: its
     * telemetry row is recorded, and never folded into — or rebuilt into — the ranking.
     */
    routingSignal?: boolean;
    /**
     * The run failed because the TENANT ran out of quota/budget. Stored, and never taught to routing: it
     * says nothing about the model. The reporter that knows says so; absent = it did not.
     */
    quotaExhausted?: boolean;
}

/**
 * runEvents — the typed trace of a run (PRD 35 §3.2). The trace is what every adapter must match: the same scripted
 * task gives the same events on every surface, whether it runs continuously or one step per tick.
 */

/** Where an event came from when the run is an agent in a Web Container (W12 contract "Events"); all optional, additive. */
interface RunEventCorrelation {
    environmentId?: string;
    runtimeId?: string;
    agentId?: string;
    correlationId?: string;
}
/** One event of the run's trace. The trace is what every adapter must match. */
type RunEvent = RunEventBody & RunEventCorrelation;
type RunEventBody = {
    kind: 'run.spec_validation';
    step: number;
    completed: number;
    failed: number;
    pending: number;
    unverified: number;
    incomplete: boolean;
} | {
    kind: 'run.blocked';
    step: number;
    report: RunBlockerReport;
} | {
    kind: 'run.started';
    step: number;
} | {
    kind: 'turn.started';
    step: number;
} | {
    kind: 'model.completed';
    step: number;
    model?: string;
    usage?: ModelUsage;
} | {
    kind: 'tool.dispatched';
    step: number;
    tool: string;
    ok: boolean;
    callId?: string;
    args?: Record<string, unknown>;
    result?: unknown;
} | {
    kind: 'steer.applied';
    step: number;
} | {
    kind: 'model.preflight';
    step: number;
    status: 'ok' | 'refreshed' | 'degraded';
    notices: string[];
} | {
    kind: 'llm.model_downgrade';
    step: number;
    requestedModel: string;
    model: string;
    reason: string;
} | {
    kind: 'model.cascade';
    step: number;
    from: string | null;
    status: number | null;
    released: boolean;
} | {
    kind: 'stall.recovered';
    step: number;
    action: StallAction;
    note?: string;
    detail?: Record<string, unknown>;
} | {
    kind: 'policy.blocked';
    step: number;
    tool: string;
    gateId: string;
    reason: string;
} | {
    kind: 'finish.blocked';
    step: number;
    reason: string;
    block: string;
    detail?: Record<string, unknown>;
} | {
    kind: 'loop.repetition';
    step: number;
    copies: number;
    block: string;
} | {
    kind: 'context.tools';
    step: number;
    advertised: number;
    catalog: number;
    toolsTokens: number;
    loaded: string[];
} | {
    kind: 'context.compacted';
    step: number;
    dropped: number;
    budgetExceeded?: {
        limitTokens: number;
        estimatedTokens: number;
    };
    beforeTokens?: number;
    afterTokens?: number;
    summarized?: boolean;
    masked?: number;
    note?: string;
    covered?: number;
} | {
    kind: 'model.coder_reask';
    step: number;
    model?: string;
} | {
    kind: 'budget.warning';
    step: number;
    spentMc: number;
    capMc: number;
    unpricedCalls: number;
    text: string;
} | {
    kind: 'budget.contained';
    step: number;
    spentMc: number;
    capMc: number;
    unpricedCalls: number;
    text: string;
    blocker?: RunBlocker;
} | {
    kind: 'budget.unpriced';
    step: number;
    model?: string;
} | {
    kind: 'loop.no_progress';
    step: number;
    streak: number;
    forced: string;
} | {
    kind: 'run.retry';
    step: number;
    reason: 'truncated' | 'malformed';
    attempt: number;
    max: number;
    finishReason: string | null;
    model: string | null;
} | {
    kind: 'run.routed';
    step: number;
    route: 'full' | 'quick';
    score: number;
} | {
    kind: 'finish.close_out_error';
    step: number;
    reason: string;
} | {
    kind: 'run.extension_hook_failed';
    step: number;
    hook: 'requested' | 'dispatching' | 'settled';
    reason: string;
} | {
    kind: 'run.recovered';
    step: number;
    fromStep: number;
} | {
    kind: 'turn.finished';
    step: number;
} | {
    kind: 'run.finished';
    step: number;
    outcome: RunOutcomeKind;
};

/** The agent's own report: `reason` names one of the agent-reportable kinds of the shared closed set. */
interface RunBlockerReport {
    reason: RunBlockerKind;
    evidence: string;
    nextAction: string;
}

/** Opaque, host-issued run identity. Reuse it across steps, model usage, outcomes and deltas. */
type RunRef = string;

interface Check {
    command: string;
    cwd?: string;
}
interface SpecValidationState {
    prompted?: true;
    target?: string;
    readTarget?: true;
    root?: string;
    required?: Check[];
    pending?: Record<string, Check>;
    completed?: Array<Check & {
        exitCode: number;
    }>;
}

/**
 * policy/guards/sourcePolicy.ts — the shell-free source/config policy the post-edit
 * check (D7) and the finish gate apply to a run's changed files.
 *
 * Ported from `api/src/application/repos/verifyWrittenFiles.ts` + its
 * `sourceQualityPolicy.ts`. Scope is honest and dependency-light:
 *   - JSON syntax is parsed exactly;
 *   - changed TS/JS is evaluated by source-only, low-false-positive quality rules.
 * YAML is parsed by a small structural check rather than the `yaml` package, because
 * this package is dependency-free (zero runtime deps) — malformed YAML that breaks a
 * build is still caught by the indentation/tab and unbalanced-bracket checks, and the
 * finish gate's branch CI remains the authoritative gate.
 *
 * `checkFileContent` is the per-file policy on bytes already in hand — the post-edit
 * check runs it on a `write_file`'s content without a read back. Never throws.
 *
 * No `node:*` imports, no DOM.
 */
type VerifyError = {
    path: string;
    message: string;
    line?: number;
    ruleId?: string;
};
interface VerifyResult {
    /** False when any statically-checkable file failed to parse. */
    ok: boolean;
    /** Files that passed an applicable syntax/source policy. */
    checked: string[];
    /** Files with no applicable policy, or which were unreadable/truncated. */
    skipped: string[];
    /** Parse failures / policy findings the agent must fix. */
    errors: VerifyError[];
}

/**
 * policy/finish/gates.ts — the cloud run's FINISH GATES, ported from
 * `api/src/application/runtime/cloudAgent/finishGates.ts`.
 *
 * What a `finish` must clear before the run may end. Each gate yields a NAMED verdict —
 * the verifier cascade (D1) needs to know not just that a finish was refused but WHY:
 * a red CI or a stub is the model's failure and earns a stronger model; CI still running
 * is nobody's failure and must not.
 *
 * In order, each yielding a block the model reads and corrects (null = ship):
 *   0. the required reviewer verdict (sign-off);
 *   1. the completeness self-review (no code deliverable — once);
 *   2. the changed-file source/config policy (`verifyWrittenFiles`, in `policy/guards`);
 *   3. branch CI (red and pending block up to a cap; a pass for a prior revision is stale and blocks);
 *   4. honesty (a claimed check that could not have run — once);
 *   5. anti-stub (placeholder code, up to a cap).
 *
 * The API engine's repo/db couplings the original folded in (branch-CI polling, the
 * placeholder scan, the structural completion-claim record, live-child tracking) have
 * no counterpart in this package's PORTS contract, so they arrive as OPTIONAL ports a
 * surface supplies. Absent, that gate is an honest no-op rather than an invented check —
 * the behaviour the port must keep is the DECISION and the counters, which persist
 * across durable ticks in {@link FinishGateState}.
 *
 * No `node:*` imports, no DOM.
 */

/** The gate counters a run carries. `ciVerified` / `finishBlockedOnce` are per tick, as they always were. */
interface FinishGateState {
    noDeliverableBlocked: boolean;
    reviewVerdictRecorded: boolean;
    placeholderBlocks: number;
    ciPendingBlocks: number;
    ciFailureBlocks: number;
    ciVerified: boolean;
    finishBlockedOnce: boolean;
    codeHealthRounds?: number;
}
type FinishBlockReason = "children_running" | "review_verdict_missing" | "no_deliverable" | "source_quality" | "branch_ci" | "branch_ci_pending" | "branch_ci_stale" | "honesty" | "placeholders" | "claim_evidence";
/** A branch CI status, as `pollCommitCiStatus.ciFinishDecision` produces it. */
interface CiFinishDecision {
    block: string | null;
    ciVerified: boolean;
    pendingBlocks: number;
    failureBlocks: number;
    /** The commit the CI verdict was computed for. Null/absent ⇒ unknown, never treated as stale. */
    revision?: string | null;
}
/** A placeholder scan result, as `scanForPlaceholders` produces it. */
interface PlaceholderScan {
    flagged: Array<{
        path: string;
        markers: string[];
    }>;
}
interface FinishGatePorts {
    /** Called once at the start of every finish attempt, before any other port: a surface that memoises reads for an attempt starts a fresh memo here (the model edits files between attempts). */
    beginAttempt?: () => void;
    /** Read a written file's committed content (enables the source/config policy). */
    read?: (path: string) => Promise<string | null>;
    /** The surface's own changed-file validation, when it has a better one than reading each file (the cloud's repo-backed one). Wins over `read`. */
    verify?: (paths: readonly string[]) => Promise<VerifyResult>;
    /** Poll the branch's CI and decide whether it blocks finish. The run's counters tell the decision how many pending / failed blocks it has already spent. */
    pollBranchCi?: (counters: {
        pendingBlocks: number;
        failureBlocks: number;
    }) => Promise<CiFinishDecision>;
    /** The revision (commit SHA) of the run's current diff. With `CiFinishDecision.revision` it binds the CI evidence to the exact diff: a mismatch holds the finish. Null/absent ⇒ unknown, never blocks. */
    currentRevision?: () => Promise<string | null>;
    /** Scan the written files for placeholder/stub code. */
    scanPlaceholders?: (paths: readonly string[]) => Promise<PlaceholderScan>;
    /** The sub-agents the run started that are still working → the block text; null when none is live. */
    liveChildren?: () => Promise<string | null>;
    /** Fold the files the run's descendants committed into the run's written set (they committed from their own runs). */
    absorbChildWrites?: (paths: Set<string>) => Promise<void>;
    /** Record the structural evidence for a completion claim; `ok: false` refuses the finish. */
    recordClaim?: (statement: string, paths: readonly string[]) => Promise<{
        ok: boolean;
        error?: string;
    }>;
    /** The run is bound to a repository. Absent ⇒ bound. Only a bound run is held to the deliverable, CI, placeholder and claim gates. */
    bound?: boolean;
    /** Told of every block, for the run's timeline. */
    onBlocked?: (reason: FinishBlockReason, block: string, detail: Record<string, unknown>, result: string) => Promise<void> | void;
}

/**
 * policy/tools/taskState — cost lever C3, ported from `api/.../costLoop/taskState.ts` (extracted, not copied:
 * the api module re-exports this one). The agent writes it with `update_task_state`; `RunState.taskState`
 * carries it across steps and the memory policy renders it in the per-turn tail.
 */

interface TaskState {
    goal?: string;
    constraints?: string[];
    decisions?: string[];
    filesTouched?: string[];
    openQuestions?: string[];
    nextStep?: string;
}

/** What a run has spent and done so far — carried on `RunState.telemetry`. */
interface RunTally {
    /** Terminal work score forwarded to durable landing sinks. */
    work?: RunWorkScorecard;
    /** Tool calls dispatched (covered-read stubs never ran, so they are not calls). */
    toolCalls: number;
    /** Dispatched calls that errored. */
    toolErrors: number;
    /** The model the last turn was served by. */
    model?: string;
    /** Input + output tokens across every turn. */
    tokens: number;
    /** Prompt-cache reads across every turn. */
    cacheReadTokens: number;
    /** The run's cost so far (see `costTally.ts`): the millicents billed while every turn was priced, `null` once a
     *  turn was not (unknown, never a partial sum), absent before any turn. Read it with `reportedRunCost`. */
    costMc?: number | null;
    /** Marks a tally written under the cost latch. A tally persisted WITHOUT it predates the rule: its `costMc` may be
     *  the sum of only the priced turns, so `resumeTally` resumes it cost-unknown. */
    costLatch: true;
    /** The step the first `spawn_agent(s)` call was dispatched on; absent ⇒ nothing spawned. */
    firstSpawnTurn?: number;
    /** `cat`/`sed`/`head`/`tail` prints of one workspace file through the shell. */
    shellFileReads: number;
    /** Workspace mutations the run dispatched (write/edit/delete tools, or a shell command the
     *  read classifier cannot clear): a shell result cache is valid only while the current
     *  count equals the count stored when the result was cached. */
    mutations: number;
    /** Calls that came back "not a git repository". */
    repoErrors: number;
    /** The run-end verify's verdict, when the declared verify ran. */
    verify?: "passed" | "failed";
    /** True when the tally does NOT cover the whole run (a legacy cursor resumed with a fresh tally): the counts are a floor, so a consumer records none. */
    partial?: boolean;
}

/**
 * A3's progress detector, D1's cascade and D7's checks note — the guard state a run
 * carries across a step boundary.
 *
 * Mirrors the guard state the cloud's retired per-tick `LoopGuards` persisted, field for field: WS2d
 * ports that module into `policy/guards` and deletes the API copy, so this becomes the
 * only definition rather than a copy of one.
 */
interface LoopGuardState {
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
    escalations?: number;
}
/** What the cascade persists across durable ticks (`policy/guards` `CascadeSession`). */
interface CascadeSessionState {
    /** The cascade's own state (`@builderforce/run-policy`). */
    cascade?: CascadeState;
    /** The task's action type, resolved on the first tick (later ticks only have `other`). */
    actionType?: string;
    /** Whether this run's seed is soft (the cascade may move it). */
    soft?: boolean;
    /** The steer the next turn shows, until that turn ends. */
    steer?: string;
    /** The tenant's prior weak pass rate, read once on the first tick. */
    priorWeakPassRate?: number;
    /** Whether that read happened (a cold tenant has no rate, and must not re-ask). */
    priorRead?: boolean;
}
/**
 * What compaction carried out. WS1 names the type (there is no home for it today);
 * WS2a owns its behaviour in `policy/compaction`.
 */
interface CompactionState {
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
 * The served windows reuse `@builderforce/run-guards`' `CoveredRead` — the read guard
 * already owns what "the model has seen these lines" means — and the delegation
 * counter reuses its `ReadsWithoutSpawnState`. WS2f owns the behaviour in `policy/tools`.
 */
interface ReadCoverageState {
    /** The windows served this run, by the read's canonical key. */
    served: Record<string, CoveredRead>;
    /** Read calls made while no spawn had been attempted — the delegation nudge's counter. */
    readsWithoutSpawn: ReadsWithoutSpawnState;
    stubCount?: number;
    servedStreak?: ServedStreakState;
}
/**
 * The stall policy's re-prompt budget — the count the cloud loop kept on its durable
 * model state (`CloudRunModelState.stallRecoveries`), keyed by the model it was spent
 * against so a model change starts the new one with a full budget. WS2b owns it.
 */
interface StallState {
    /** The model the re-prompts below were spent against. */
    model?: string;
    /** Re-prompts already spent against `model`. */
    recoveriesUsed: number;
    recoveriesTotal?: number;
    rungs?: Record<string, number>;
    said?: string[];
}
/** Plain JSON. Everything any policy needs across a step boundary. */
interface RunState {
    specValidation?: SpecValidationState;
    /** Latest completed native package checks for the current workspace revision. */
    nativeChecks?: Partial<Record<"test" | "typecheck", number>>;
    /** The routing decision made at admission. Null represents a child or another unscored run. */
    pipeline?: {
        route: "quick" | "full";
        score: number;
    } | null;
    work?: WorkLedgerItem[];
    workObservations?: Record<string, WorkLedgerItem[]>;
    workHolds?: number;
    messages: unknown[];
    step: number;
    guards: LoopGuardState;
    finish: FinishGateState;
    model: RunPolicyState;
    memory: RunKnowledgeState;
    compaction: CompactionState;
    writtenPaths: string[];
    /** Every path the run changed: written, edited, DELETED, or reported changed by a command or delegation result (`changedFiles`). Code health measures these; `writtenPaths` is what the run still delivers. */
    changedPaths?: string[];
    askedGates: string[];
    reads: ReadCoverageState;
    context?: ContextPack;
    stall?: StallState;
    preparedFor?: string;
    preflight?: string;
    downgrades?: string[];
    degradedBy?: string[];
    telemetry?: RunTally;
    taskState?: TaskState;
    forceToolChoice?: "required";
    approvedCalls?: string[];
    refusedCalls?: Record<string, string>;
    parkedCalls?: Record<string, string>;
    advertisedSignature?: string;
    loadedTools?: string[];
}

/**
 * contractModel - the model half of the run contract: the transcript row, what the agent asks of a model, what comes back, and
 * the transport that answers. Split out of `contract.ts` (PRD 35 §5 rule 4); `contract.ts` re-exports every name, so no import changes.
 */

/** One row of the run's transcript, in the agent's own shape. */
interface RunMessage {
    role: 'system' | 'user' | 'assistant' | 'tool';
    content: string;
    /** The tool calls the assistant asked for, in the kernel's raw form. */
    toolCalls?: {
        id: string;
        name: string;
        arguments: string;
    }[];
    /** The call this row answers. */
    toolCallId?: string;
    /** This row carries the TASK the run was given: compaction pins it, whatever else the transcript holds before it (a prior conversation). Absent ⇒ the first user row. */
    task?: true;
    /**
     * The PERSON wrote this row (a message they steered in, a follow-up they queued): a model hand-off keeps it whole, as it keeps the task.
     * A note the agent wrote itself (a stall's nudge) does not carry it.
     */
    person?: true;
    /**
     * The row's non-text content (a picture the person attached), beside `content`, which stays the row's TEXT. The transport
     * puts the parts on the wire; token counting reads `content` alone, as it always has, so a picture costs what the
     * existing estimates say it does.
     */
    parts?: RunPart[];
    /**
     * Message-level fields the surface's own transcript needs back (a provider, the usage the model reported, a stop reason, a
     * timestamp). Opaque to the agent: it carries them from the completion or tool result to the row and never reads them.
     */
    meta?: Readonly<Record<string, unknown>>;
    /**
     * This row is the surface's own context, not the person's words (a bash execution, a branch or compaction summary, an extension's
     * message): the role says `user` because that is how the model reads it, but it is never the task or the latest directive.
     */
    custom?: true;
    /** This tool row is a FAILED call's answer (a refusal, a thrown tool, a skipped call). */
    isError?: true;
}
/**
 * One part of a row, beside its `content` text. Plain data, so a saved transcript round-trips as JSON.
 *
 * `image` is a picture the person attached (a URL or a data URL). The other kinds are a transport's NATIVE blocks, kept so a
 * row the model wrote or a tool returned reads back exactly as it was written: a signed thinking block and a tool call with
 * its signature are not text, and a provider that continues a conversation needs them back unchanged. The agent never reads
 * the native kinds; it carries them.
 */
type RunPart = {
    type: 'image';
    url: string;
    detail?: 'low' | 'high' | 'auto';
} | {
    type: 'text';
    text: string;
    signature?: string;
} | {
    type: 'thinking';
    thinking: string;
    signature?: string;
} | {
    type: 'toolCall';
    id: string;
    name: string;
    arguments: Record<string, unknown>;
    signature?: string;
};
/** What the agent asks the model for. The transport translates it to its own wire shape. */
interface ModelRequest {
    /** The transcript so far. */
    messages: RunMessage[];
    /** The model the policy pinned, when it pinned one. */
    model?: string;
    /** The tools the surface can run, as the model sees them. */
    tools?: ToolSchema[];
    /** The hard cap for this turn's answer. */
    maxTokens?: number;
    /** The role the model policy asked this turn as (additive; a transport that routes by role reads it). */
    role?: string;
    /** The run phase (`plan` | `code` | `verify`) the turn is asked in (additive; usage rows are stamped with it). */
    phase?: string;
    /** A forced `tool_choice` for this one request (additive). */
    toolChoice?: "auto" | "required";
    /** The model is a hard pin: dispatch ONLY it, no silent swap (additive). */
    strict?: boolean;
    /** Models this turn must not be routed to — the ones the policy already tried and broke (additive). */
    excludeModels?: readonly string[];
    /** Reasoning levers the guards raised for this turn (D1's escalation), merged over the surface's own. */
    reasoning?: {
        thinkLevel?: string;
    };
    /** The run's rendered task state (`RunState.taskState`), when it has one — a transport's progress line (additive). */
    progress?: string;
    /**
     * This is the run's forced no-tools CLOSING turn after the consecutive-failure breaker stopped it (additive): the kernel asks
     * once more, and a transport records the turn as the forced one. `failureStreak` is the number of failed calls in a row.
     */
    forcedFinish?: {
        failureStreak?: number;
    };
    /** This is a deliberate FINAL turn (A3's finish, the progress guard's forced finish or the surface's own): it offers no tools ON PURPOSE (additive; a transport records it so diagnostics do not read the empty menu as a fault). */
    final?: true;
}
/** A tool call as the model asked for it: the arguments are the RAW JSON string. */
interface ModelToolCall {
    id: string;
    name: string;
    arguments: string;
}
/** What the model spent on the turn. */
interface ModelUsage {
    costMc?: number;
    inputTokens?: number;
    outputTokens?: number;
    cacheReadTokens?: number;
    /**
     * What the turn is WORTH at the surface's own price book, in millicents (additive). Distinct from `costMc`, which is what the gateway BILLED:
     * a surface that bills nothing per call but prices its spend (the editor's run cap) reports it here, and only the run's USD cap reads it.
     * Absent ⇒ the turn has no known price.
     */
    pricedMc?: number;
}
/** What the model answered. */
interface ModelCompletion {
    content: string;
    toolCalls?: ModelToolCall[];
    usage?: ModelUsage;
    model?: string;
    /** Set when the turn was cut off (the output ceiling, an unparseable call) rather than finished. The transport reads its own vendor's finish reason. */
    interrupted?: TurnInterruption;
    /** The vendor's own finish reason for the turn; the `run.retry` trace of an interrupted turn names it. */
    finishReason?: string;
    /** The answer's native blocks (thinking, signed text, tool calls with signatures), kept on the row it becomes. */
    parts?: RunPart[];
    /** The answer's message-level fields, kept on the row it becomes (`RunMessage.meta`). */
    meta?: Readonly<Record<string, unknown>>;
}
/** Where the model runs. The ONE thing an entry point supplies about the model. */
interface ModelTransport {
    complete(request: ModelRequest, signal?: AbortSignal): Promise<ModelCompletion>;
    /**
     * The model's context window, when the transport knows it. The tools policy sizes
     * its result cap from it (§6.10); `undefined` ⇒ the fixed caps of today.
     */
    window?(model: string): number | undefined;
    /**
     * The most tokens the model can answer with in one reply, when the transport knows it (its registry's per-response ceiling). The
     * spend hold is sized to it when the run's policy names no `max_tokens`; nothing is ever SENT from it. `undefined` ⇒ the surface's
     * declared default reply size (`RunPolicy.budgets.replyTokens`). The ONE rule is `replyTokensFor` (`replySize.ts`).
     */
    maxOutput?(model: string): number | undefined;
    /**
     * The compaction summarizer's call. A surface whose `complete` is visible to a person
     * (a streamed answer, a provenance row, a failure ledger) answers this one WITHOUT those
     * side effects: a summary is not a turn. Absent ⇒ the policy uses `complete`.
     */
    summarize?(request: ModelRequest, signal?: AbortSignal): Promise<ModelCompletion>;
    /**
     * The BYO preflight (§6.10): before turn 1, which connected accounts the run's model
     * would need cannot be used. The transport refreshes an `expired` token once itself and
     * reports only what is STILL unresolved. Absent ⇒ the preflight reads `ok`.
     */
    preflight?(model: string | undefined): Promise<ModelPreflightResult | undefined> | ModelPreflightResult | undefined;
    /**
     * The models a stalled run may fail over ONTO, in the shared preference order — the tenant's
     * own connected flagships and the plan's curated coding pool. Absent ⇒ the stall policy's
     * default (never the model that just failed).
     */
    fallbackSurface?(): ModelFallbackSurface | null;
    /**
     * The model a stalled run fails over ONTO, chosen by the host from what it already tried (additive). For a host whose successor is
     * decided by a function of the models burned so far (an operator's declared chain) rather than by a surface to rank. `tried` holds
     * every model asked this run, the pin included, in the names the transport answers to. Wins over {@link fallbackSurface}.
     */
    pickFallback?(tried: readonly string[]): string | undefined;
}
/** What a transport's preflight found. Empty `byoUnresolved` ⇒ every connected account resolves. */
interface ModelPreflightResult {
    /** `provider:reason` entries, exactly as the gateway's `x-builderforce-byo-unresolved` header spells them. */
    byoUnresolved: readonly string[];
    /** Providers whose `expired` token the transport refreshed successfully. */
    refreshed?: readonly string[];
    /** The model the run falls back to, when the transport knows it. */
    fallback?: string;
}

/**
 * contractSpend - the spend contract a surface's ledger answers: the meter a run reads and feeds, the size a turn is held at, and the
 * reservation a hold gets. Split out of `contract.ts` (re-exported from it, so every consumer still imports `contract.js`).
 */

/** The run's spend, as the USD cap reads and feeds it (`RunPolicy.budgets.usd`). */
interface SpendMeter {
    /** Millicents spent so far, across every run that shares the meter. */
    spentMc(): number;
    /** Calls that had no known price, so the spend is a floor. */
    unpricedCalls(): number;
    /** The tightest cap this run may be held to right now, when one is tighter than its own. Read before EVERY turn: a live view of a shared ledger, never a snapshot taken when the run started. */
    capMc?(): number | undefined;
    /** One turn answered: its price, or undefined when it has none. */
    add(pricedMc: number | undefined, usage?: ModelUsage): void;
    /**
     * Hold what the NEXT turn is expected to cost against a ledger shared with other runs. Synchronous on purpose: the check
     * and the hold are one step, so two concurrent turns can never both pass on the same remainder. The hold is settled by
     * the ledger when the turn is charged, and dropped by `release`. Absent ⇒ no ledger is shared; only the run's own cap applies.
     */
    reserve?(turn?: TurnSize): SpendReservation;
    /** The shared ledger is stopped (a cap was reached): no turn will be held until it is lifted. Read before the run does any work for a turn. */
    halted?(): boolean;
    /**
     * Resolves when a refused (`waitable`) reservation may be worth asking again: another run's hold was released or settled, a cap
     * changed, or the ledger stopped (the next ask is then refused for good). Also resolves when `signal` aborts. The waiting run
     * holds nothing meanwhile.
     */
    waitForRoom?(signal?: AbortSignal): Promise<void>;
    /** Drop a hold that was never settled (the turn errored, or the run ended or was cancelled before it was charged). */
    release?(): void;
    /**
     * Charge a hold as spent, estimated: the request it was held for was sent and then abandoned (aborted, or its reply lost), so the
     * provider may still bill it and nothing settled it. Equivalent to charging the hold as an estimate; a hold nobody placed forfeits nothing.
     */
    forfeit?(): void;
}
/** How big the turn about to be asked is: what a reservation is sized to. */
interface TurnSize {
    /** The estimated tokens of the request's input (the transcript), by the compaction's own estimate (a hold's is padded: `HOLD_INPUT_SAFETY`). */
    inputTokens: number;
    /** The most tokens the reply may run to; absent ⇒ the ledger's expected reply size. */
    maxOutputTokens?: number;
    /** The model the turn is asked of, when one is named: a ledger with no price of its own for the agent prices the hold at the model's catalog price. */
    model?: string;
}
/**
 * What a shared ledger answers a reservation with: held, or refused with what is left and what the turn was expected to need.
 * `ok` with `maxOutputTokens`: the turn's full reply did not fit what is left but a shorter one does, so the hold was placed for THAT
 * reply and the request must be sent with exactly that `max_tokens` (the hold is its worst case). Absent: the turn was held as sized.
 * `waitable`: what is SETTLED would pay the turn and only other runs' in-flight holds are in the way, so the refusal is not
 * final - the run may wait for room (`SpendMeter.waitForRoom`) and ask again. Absent: settled spend (or a stop) cannot pay it.
 */
type SpendReservation = {
    ok: true;
    maxOutputTokens?: number;
} | {
    ok: false;
    remainingMc: number;
    neededMc: number;
    waitable?: true;
};

/** The uniform outcome row (§8.2): ONE per run, every entry point, built by `telemetry/outcomeRow`
 *  when the run ends. `entryPoint` is a telemetry label — never a behaviour branch (§5 rule 3). */
interface RunOutcomeRow {
    work?: RunWorkScorecard;
    pipeline?: {
        route: "quick" | "full";
        score: number;
    };
    entryPoint: string;
    runId?: RunRef;
    /** Set on a SUB-AGENT's row: the run that spawned it (`RunTask.dispatch.parentRunId`), so a child is never counted as a second run of its owner. */
    parentRunId?: RunRef;
    steps: number;
    toolCalls: number;
    toolErrors: number;
    /** How many times the transcript was compacted this run. */
    compactions: number;
    /** How many stall recoveries the run's model policy performed. */
    stallRecoveries: number;
    /** How many times the run escalated (a forced-progress / stronger-model step). */
    escalations: number;
    /** The declared verify phase's result. */
    verify: 'passed' | 'failed' | 'not-run';
    terminalStatus: string;
    model?: string;
    tokens?: number;
    cacheReadTokens?: number;
    cost?: number;
    /** The turn the first spawn happened on; null when nothing was spawned. */
    firstSpawnTurn?: number | null;
    /** How many covered reads were stubbed (a window already served, re-served). */
    coveredReadStubs?: number;
    /** `cat`/`sed`/`head`/`tail` of a workspace file through the shell. */
    shellFileReads?: number;
    /** Calls that errored with "not a repo". */
    repoErrors?: number;
    /** Tokens the context pack contributed. */
    contextPackTokens?: number;
    /** The model preflight result: ok | refreshed | degraded:<reason>. */
    modelPreflight?: string;
    /** Turns that claimed readiness then only read (WS8p `unkept_ready`). */
    unkeptReadyClaims?: number;
    /** The A3 progress trips, by signal ({ signal: count }). */
    progressTrips?: Record<string, number>;
    /** Present (true) only when the run was STOPPED (a user Stop, a steered stop, a cancelled owner) - not a failure of the work. */
    cancelled?: boolean;
    /** Present (true) only when the run died on a provider rate limit - an availability signal, not a quality one. */
    rateLimited?: boolean;
    /** Present (true) only when the run failed because the TENANT ran out of quota/budget - not evidence about the model, so routing never learns from it. NOT a run stopping at its own per-run cap. */
    quotaExhausted?: boolean;
    /** Present (true) only when the run was served by a WEAKER model than it asked for (a recorded downgrade). A failover onto a model of the same standing (or one the price book cannot rank), and a preflight note, are not recorded as a downgrade. */
    degraded?: boolean;
}

/** A file, image or document handed to the run. The adapter has already fetched it. */
interface RunAttachment {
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
interface RunTask {
    runId?: RunRef;
    prompt: string;
    /** Explicit assignments from the scoped host. Conversation text cannot assign work by itself. */
    assignedWork?: readonly AssignedWork[];
    ticketId?: number;
    chatId?: number | string;
    projectId?: number;
    persona?: string;
    request?: string;
    agentName?: string;
    attachments?: RunAttachment[];
    dispatch: {
        source: 'board-sweep' | 'lane-entry' | 'chat' | 'manual' | 'ceremony' | 'subagent';
        approvalId?: string;
        parentRunId?: RunRef;
    };
    workspace?: {
        defaultRepo?: string;
        focusPaths?: string[];
    };
    /** Prepared history and task rows. Shared opening policy prepends governance and persona. */
    transcript?: RunMessage[];
}
interface RunPolicy {
    entryPoint: EntryPoint;
    toolScope: 'ticket' | 'chat-reply' | 'chat-work' | 'canvas' | 'subagent';
    role: string;
    levers: readonly CostLeverId[];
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
     * naming the change the planner was about to make, unless the model policy declines (a pin, a lock). Absent ⇒ no re-ask.
     */
    codeChangeTools?: readonly string[];
    pinnedModel?: string;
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
    signoff?: {
        roleKey: string;
        laneKey?: string;
    };
    approvalGates: PolicyGate[];
    delegation: {
        requested: boolean;
        readsBeforeNudge: number;
    };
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
        strict?: boolean;
        delegatedRole?: string;
        phaseModels?: RunPolicyOptions["phaseModels"];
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
/** Where the run's state lives. */
interface RunStore {
    /** The state to resume from, or nothing for a fresh run. */
    load(): Promise<RunState | undefined> | RunState | undefined;
    /** Persist the state at a step boundary, so a later tick resumes from it. */
    save(state: RunState): Promise<void> | void;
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

/** Where the run's events go: the live trace, the timeline, the relay frames. */
interface EventSink {
    /** Workflow measurements are separate from semantic RunEvents, preserving cross-adapter trace parity. */
    workflow?(metric: WorkflowMetric): Promise<void> | void;
    emit(event: RunEvent, meta?: {
        durationMs?: number;
    }): Promise<void> | void;
    /** The run's outcome row, written once at the end. */
    outcome?(row: RunOutcomeRow): Promise<void> | void;
}
/** Why an approval was not granted: a person said no, nobody answered in time, the run was stopped while it waited, or no approver could be reached at all. Absent means declined. */
type ApprovalRefusal = 'declined' | 'timed_out' | 'stopped' | 'unreachable';
/** What a human said, or that the run is waiting for one. */
type HumanAnswer = {
    kind: 'answered';
    answer: string;
    approved?: boolean;
    refusal?: ApprovalRefusal;
} | {
    kind: 'paused';
    approvalId?: string;
};
/** How people are reached: the tool-confirm gate, the approval bar, the relay ask. */
interface HumanChannel {
    /** Ask a question. `paused` parks the run until the answer arrives. */
    ask(question: string, options?: readonly string[]): Promise<HumanAnswer>;
    /** Approve a gate. Optional: a surface with no approvals omits it. */
    approve?(gate: PolicyGate, call?: {
        tool: string;
        args: Record<string, unknown>;
        reason?: string;
        approvalId?: string;
    }): Promise<HumanAnswer>;
}
/** One steered message, as a port that knows more than its text hands it over. */
interface SteerInput {
    text: string;
    /** The person's own words — it interrupts the step in flight (§6.3, E10). */
    interrupt?: boolean;
    /** Attachments the message carried, as data. */
    attachments?: unknown;
    /** The pictures the message carried, as the parts of the row it becomes. */
    parts?: RunPart[];
}
/** What the user steered in since the last step. */
interface SteeringSource {
    /** The messages since the last drain. Empty when nothing was steered. `env.step` is the kernel's step the drain serves (a surface that numbers what it records by step reads it). */
    drain(env?: {
        step: number;
    }): Array<string | SteerInput> | Promise<Array<string | SteerInput>>;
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
interface ContextSource {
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
interface ToolExtension {
    /** The tools to advertise. */
    schemas(): readonly ToolSchema[];
    /** Whether this extension runs `name`. */
    handles(name: string): boolean;
    /** Run the call. A thrown error is the tool's failure, never the run's. */
    dispatch(name: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<{
        data: unknown;
        isError?: boolean;
        control?: {
            kind: 'finish';
            summary: string;
        };
    }>;
    /**
     * A turn whose calls end the run before any of them dispatches (an addressed reply's `ask_user`): the output to
     * settle with, or nothing to let the calls run. `content` is what the turn said.
     */
    terminalTurn?(turn: {
        content: string;
    }, calls: ReadonlyArray<{
        name: string;
        args: Record<string, unknown>;
        malformed: boolean;
    }>): string | undefined;
    /**
     * The model asked for these calls: told ONCE per turn with all of them, synchronously, before any is approved, gated or dispatched
     * (a spawn claims its writer here, so a reviewer asked in the same batch cannot be approved past it). Observation only.
     * Each call carries the model's `tool_call` id: a claim is keyed by it, so it survives a gate or directive rewriting the arguments.
     * The kernel stable-orders the batch first (`orderSpawnCalls`: writer spawns before review spawns), so `calls` is the dispatch order.
     * A hook that throws is traced (`run.extension_hook_failed`) and never breaks the turn.
     */
    requested?(calls: ReadonlyArray<{
        id: string;
        name: string;
        args: Record<string, unknown>;
    }>): void;
    /**
     * The call is about to be dispatched (its approval and gates passed): the one call the surface's `run` hears next. The tool that
     * took a claim at `requested` is matched to it by this id.
     */
    dispatching?(call: {
        id: string;
        name: string;
        args: Record<string, unknown>;
    }): void;
    /**
     * The step's tool calls are over - every one ran, or was skipped (a refusal, a governance block, a Stop mid-batch, a terminal turn,
     * a parked approval) or the run failed: whatever `requested` claimed for these calls and no running call took is settled. Settled once
     * per call - early for a call answered without dispatch, otherwise at the step's end (or at run end for a held call); idempotent for
     * a surface that settles a claim twice.
     */
    settled?(calls: ReadonlyArray<{
        id: string;
        name: string;
    }>): void;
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
interface RunRefusals {
    recall(key: string): string | undefined;
    remember(key: string, message: string): void;
}
interface RunPorts {
    refusals?: RunRefusals;
    model: ModelTransport;
    /** Registry capabilities, or omitted when a closed native catalog runs the tools itself. */
    capabilities?: CapabilityProvider;
    store: RunStore;
    events: EventSink;
    human: HumanChannel;
    steering?: SteeringSource;
    context: ContextSource;
    platform?: PlatformTools;
    delivery?: DeliveryLedger;
    extensions?: ToolExtension;
    tools?: readonly ToolDefinition[];
    spend?: SpendMeter;
    attach?(run: RunView): void;
}
/** The live run, handed to the surface once (`RunPorts.attach`): the one place it reads the model policy and advances it. */
interface RunView {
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
/** Volatile per-run context. It goes in the turn-context block, never in the cached prefix. */
interface ContextPack {
    focus: Array<{
        path: string;
        outline?: Array<{
            heading: string;
            line: number;
        }>;
        content?: string;
    }>;
    chat?: {
        tickets: unknown[];
        runs: unknown[];
    };
    repos?: Array<{
        repo: string;
        branch: string;
        dirty: string[];
    }>;
    facts: Array<{
        key: string;
        content: string;
    }>;
    recall: string[];
    /** A deterministic answer found before any model call (a PreFetch tool reply): the run settles on it, and no model is asked. */
    answer?: string;
}
type RunOutcomeKind = 'finished' | 'paused' | 'yielded' | 'failed';

/**
 * The finish policy's ONE route to the end-of-run code-health fix turn.
 *
 * A surface binds `FinishPorts.codeHealth` with the code-health STOP signature (structurally the shape run-delta's
 * `createCodeHealthStop` returns; agent-run never imports run-delta). The finish policy owns the mapping from the run's state
 * to that input - the written paths, the rounds already spent, the run's own request - so no surface re-derives it.
 *
 * No `node:*` imports, no DOM: this file is compiled into the Worker, the browser and Node.
 */

/** What the fix-turn stop is asked: the run's changed files, the rounds spent and the request that started the run. */
interface CodeHealthStopInput {
    codeChanged: boolean;
    touchedFiles: readonly string[];
    roundsSpent?: number;
    /** The run's original request text. */
    task?: string;
}
/** The code-health stop: a bounded repair prompt for new findings in the touched files, or null. */
type CodeHealthPort = (input: CodeHealthStopInput) => Promise<string | null>;

/**
 * policy/finish — the placeholder, no-deliverable, CI-pending, source-quality,
 * review-verdict (sign-off) and honesty finish gates, and the @-reply verify pin.
 *
 * Owned by WS2d. Ports `api/src/application/runtime/cloudAgent/finishGates.ts` behind
 * the `FinishHook.gate` contract `policy/hooks.ts` names. The engine's repo/db couplings
 * (branch-CI polling, the placeholder scan, the structural completion-claim record,
 * live-child tracking) arrive as optional PORTS a surface binds with
 * {@link createFinishHook}; absent, that gate is an honest no-op rather than an invented
 * check.
 *
 * The sign-off requirement (`RunPolicy.signoff`) is satisfied only by a SUCCESSFUL
 * `builtin_kanban_signoff` call for the exact role/lane slot — the source's
 * `matchesRequiredReviewSignoff`. The gate reads that evidence from the run's own
 * transcript and records it in `RunState.finish.reviewVerdictRecorded`, so it survives a
 * later compaction and a step boundary.
 *
 * No `node:*` imports, no DOM: this file is compiled into the Worker, the browser and
 * Node.
 */

/** The optional engine ports a surface binds with {@link createFinishHook}. */
interface FinishPorts extends FinishGatePorts {
    /** Read the scoped status of all assigned ids in one batch. */
    workEvidence?: (ids: readonly string[]) => Promise<readonly WorkEvidence[]>;
    /** Work whose proof is produced by host settlement, after the in-run gates pass. */
    settleWorkAfterRun?: true;
    /** The run belongs to a delegation tree (its owner or a child). Absent ⇒ only a child (`parentRunId`) is. */
    delegated?: boolean;
    /**
     * The block reason while work the run owns (its linked tickets) is still open, or null. Consulted only after every other gate
     * passed, so it holds the `finish` tool exactly as it holds a prose answer. Absent ⇒ never held.
     */
    openWork?: (ctx: PolicyContext) => Promise<string | null>;
    /**
     * A bounded repair prompt for new code-health findings on either finish path. The finish policy maps the run to the stop's
     * input (`codeHealth.ts`); a surface binds the stop itself.
     */
    codeHealth?: CodeHealthPort;
}

/**
 * The SINGLE source of truth for the composer's "Effort" control.
 *
 * Effort used to be prose-only (a system-prompt nudge), so picking Quick vs
 * Thorough changed nothing measurable about the request. It now drives THREE
 * things, and every consumer — the UI that describes an effort level to the
 * user, and the request builder that puts it on the wire — reads them from
 * here, so the numbers can never drift apart:
 *
 *   1. `maxTokens`  → the request's `max_tokens` (previously a hardcoded 4096
 *                     for every turn regardless of effort).
 *   2. `reasoningLevel` → the level sent when the Thinking toggle is ON.
 *   3. the system-prompt nudge (kept — but no longer the ONLY effect).
 *
 * ── Why the wire field is VENDOR-NEUTRAL ────────────────────────────────────
 * The client must NOT emit vendor-specific reasoning params. The gateway's
 * `reasoningCapability.ts` is the one conservative registry mapping a model id
 * to the CORRECT vendor param (Anthropic `thinking` for bare `claude-*` only;
 * OpenAI `reasoning_effort` for o-series/gpt-5; everything else dropped), and a
 * blanket Anthropic `thinking` sent to a strict OpenAI-compatible coder 400s the
 * whole run. The client frequently does not even know the model — the picker's
 * default is "auto (let the gateway choose)".
 *
 * So we send INTENT ONLY (`reasoning: { level }`) and the gateway maps it
 * against the model it actually RESOLVED. {@link ReasoningLevel} deliberately
 * uses the same member names as the server's `AgentThinkLevel` union so the
 * gateway can feed it straight into `reasoningParamsForModel` with no second
 * translation table.
 *
 * `balanced` + Thinking OFF is the neutral default and produces a request
 * byte-identical to the pre-change one (max_tokens 4096, no `reasoning` key).
 */
/** How hard the model should work on the next turn — the composer's `/` menu. */
type Effort = 'quick' | 'balanced' | 'thorough';
/**
 * Vendor-neutral reasoning intent. Member names match the server's
 * `AgentThinkLevel` (from `@builderforce/agent-tools`) so the gateway maps them
 * without translating. Intentionally NOT imported from that package: this SDK
 * is published standalone and dependency-free.
 */
type ReasoningLevel = 'off' | 'low' | 'medium' | 'high';
/** The vendor-neutral reasoning field carried on the wire. */
interface ReasoningIntent {
    level: ReasoningLevel;
}
/** Everything one effort level decides. */
interface EffortProfile {
    effort: Effort;
    /** `max_tokens` for the completion — the answer-length/cost lever. */
    maxTokens: number;
    /** The level sent as `reasoning.level` when Thinking is ON. */
    reasoningLevel: Exclude<ReasoningLevel, 'off'>;
    /**
     * The extended-thinking token budget the gateway's registry maps
     * `reasoningLevel` to. Mirrors `THINK_BUDGET_TOKENS` in
     * `api/src/application/llm/reasoningCapability.ts` (low 2048 / medium 8192 /
     * high 16384). DISPLAY ONLY — never sent, so the client cannot drift the
     * server's actual budget; it exists so the menu can tell the user what the
     * toggle really costs.
     */
    thinkingBudgetTokens: number;
    /**
     * The system-prompt nudge for this level, or '' for the neutral default.
     * Kept alongside the real params (belt and braces for models whose family the
     * server registry drops the reasoning param for).
     */
    directive: string;
}
/** The profile for an effort level. Unknown/absent input falls back to `balanced`. */
declare function effortProfile(effort: Effort | undefined): EffortProfile;
/** Is this a known effort level? Guards a persisted/user-supplied string. */
declare function isEffort(value: unknown): value is Effort;
/**
 * The vendor-neutral reasoning intent for a run, or `undefined` when Thinking is
 * OFF — in which case the caller omits the field entirely and the request stays
 * byte-identical to one from before this feature existed.
 */
declare function reasoningForRun(o: {
    effort: Effort;
    thinking: boolean;
}): ReasoningIntent | undefined;

/**
 * LOCAL FIRST — the ordered attempts for one call: capable on-device model(s), then the
 * cloud gateway.
 *
 * "Capable" is decided from what the runtime REPORTED, conservatively:
 *  - a TOOL turn goes only to a model the runtime says can take tools; unknown is no.
 *    A model that ignores `tools` answers an agent turn with prose about calling one —
 *    that is not a failure the failover can see, so it must never be attempted;
 *  - a model whose reported context window cannot hold the prompt plus the expected
 *    completion is skipped. An UNREPORTED window is not disqualifying: an overflow there
 *    is an HTTP error from the runtime, which the failover does see and recovers from.
 *
 * Only `onDevice` runtimes take part, in the registry's `automaticRank` — our engines
 * first, a third-party server (Ollama, FreeToken) last. `kimi-code` is locally dispatched
 * but hosted, so it is reachable by an explicit pin and never by local-first. Pure.
 */

/**
 * The slice of `@builderforce/workload`'s `WorkloadProfile` this plan reads. Structural
 * on purpose: a `WorkloadProfile` is assignable to it, and the package stays free of
 * the workload package's own dependency graph — it is bundled into the editor's webview
 * and a browser extension, where that graph would have to be resolved too.
 */
interface LocalFirstWorkload {
    /** The call carries tools (an agent turn). */
    agentic: boolean;
    inputTokens: number;
    outputTokens: number;
}
type LocalFirstAttempt = {
    kind: 'local';
    /** Full `local/<runtime>/<model>` ref — what a trace and a provenance chip show. */
    ref: string;
    provider: LocalRuntimeId;
    /** The bare id the runtime knows. */
    model: string;
    endpoint: LocalEndpoint;
} | {
    kind: 'cloud';
    /** The host's cloud choice; undefined = let the gateway route. */
    model?: string;
    /**
     * This leg's routing, overriding the call's; absent = the call's own. `byo_pool` is the
     * account-first leg of {@link LocalFirstInput.accountFirst}: the tenant's other connected
     * accounts only (strict), never the plan pool.
     */
    routingMode?: 'auto' | 'byo_pool';
};
/**
 * A connected subscription this host calls ITSELF because its provider refuses our cloud
 * (Kimi Code — registry `accountProvider`). It takes its place IN the tenant's BYO
 * precedence rather than always leading: see {@link LocalFirstAccount.placement}.
 */
type LocalFirstAccount = Omit<Extract<LocalFirstAttempt, {
    kind: 'local';
}>, 'kind'> & {
    /**
     * Where the account sits relative to the gateway, from the tenant's precedence:
     *  - `lead` (absent = lead): its provider is the tenant's first HEALTHY account and the
     *    tenant funds its accounts first, so it is tried after this device and BEFORE the cloud;
     *  - `trail`: another account ranks ahead of it, which only the gateway can call — or the
     *    tenant funds the FREE tier first, which the gateway tries before any connected
     *    account — so the cloud goes first (cascading over the tenant's server-reachable
     *    accounts in order), and this account is tried only when the cloud fails before any
     *    output.
     */
    placement?: 'lead' | 'trail';
};
/**
 * The call's context a host reads the tenant's BYO order with (`GET /llm/byo-order`): the
 * server ranks per role, and may refine that by project, arc stage and whether the turn
 * carries tools.
 */
interface ByoOrderQuery {
    /** The turn role; absent = none — the tenant's precedence, as the gateway orders a
     *  role-less call (never read as a coding turn). */
    role?: string;
    projectId?: number;
    arcStage?: string;
    /** The call carries tools (an agent turn); absent = no. */
    agentic?: boolean;
}
/** The connected accounts placed for one call, with the tenant's cloud funding order. */
interface LocalFirstAccounts {
    accounts: readonly LocalFirstAccount[];
    /**
     * The tenant's funding order from the same read: `true` = the free pool first, `false` =
     * the tenant's connected accounts first (see {@link LocalFirstInput.accountFirst}); absent
     * = unknown (the order was unreadable — every account then leads).
     */
    freeFirst?: boolean;
}

/**
 * Run a local-first plan: each attempt in order, falling over to the next when one fails
 * BEFORE the user saw anything, and recording every attempt so a trace shows which
 * served.
 *
 * The rule that makes the failover transparent rather than merely automatic is
 * COMMITMENT. The moment an attempt has streamed output to the user (a text delta, a
 * tool-call fragment) it owns the turn: replaying the turn elsewhere would show the user
 * two answers spliced together, so a failure after that point is rethrown, not retried.
 * Before it, a failure — refused connection, HTTP error, a runtime that rejects the
 * model, an empty answer — is invisible, and the next attempt runs as if it were first.
 *
 * A Stop is never failed over: an aborted signal rethrows whatever the attempt threw.
 * Transport-agnostic: the host supplies `run`, so the same rule drives the editor's
 * transport seam and a browser extension's.
 */

type LocalFirstOutcome = 'served' | 'failed' | 'refused';
interface LocalFirstAttemptRecord {
    attempt: LocalFirstAttempt;
    outcome: LocalFirstOutcome;
    /** Why it did not serve (`failed`: the error's message; `refused`: an empty answer). */
    detail?: string;
}

/**
 * WHICH TOOLS FILE A TICKET on this surface — the one place that knows.
 *
 * Two vocabularies exist for the same act:
 *
 *   • SERVER (web, cloud): `builtin_tasks_create` makes a task the account owns and returns
 *     a NUMERIC id, linked to the run's chat in the same call (the host stamps the chat; see
 *     `CHAT_STAMPED_CREATE_TOOLS`); the board's resource scoping (`builtin_kanban_*`)
 *     addresses that numeric id.
 *   • LOCAL (the editor): `ticket-create` writes the DEVICE store and returns a LOCAL id (a
 *     UUID). It links the creating chat locally in the same transaction and syncs in the
 *     background, and the `builtin_kanban_*` tools (which take server ids) do not apply to it
 *     until it has synced. The editor's catalog does not even advertise the server twins.
 *
 * Neither vocabulary has a link step after a create any more.
 *
 * Every prompt, hand-off and triage check that names a create tool reads this, so none of
 * them keeps its own list of names. A surface that cannot say what it advertises gets the
 * SERVER vocabulary, which is what every surface used before the editor filed locally.
 */

declare const SERVER_TICKET_CREATE_TOOL = "builtin_tasks_create";
declare const LOCAL_TICKET_CREATE_TOOL = "ticket-create";
/** Whether a successful call files or links board work. */
declare function isTicketWriteTool(label: string): boolean;
interface TicketToolVocabulary {
    /** The tool that creates a ticket here, or undefined when the catalog has none. */
    readonly createTool: string | undefined;
    /** The create tool is the device-local `ticket-create` (ids are local UUIDs). */
    readonly local: boolean;
    /** The `builtin_kanban_*` resource-scoping tools apply to a ticket this tool creates. */
    readonly kanbanScoping: boolean;
    /** The name a prompt should give for the create tool (the server's when none is advertised). */
    readonly createName: string;
}
/** The vocabulary of surfaces that file through the account's tools. */
declare const SERVER_TICKET_TOOLS: TicketToolVocabulary;
/** The vocabulary for the advertised tool names; the server's when `toolNames` is not given. */
declare function ticketToolVocabulary(toolNames?: Iterable<string>): TicketToolVocabulary;

/**
 * The timeline step the Brain run loop records when a LOCAL-FIRST turn did not end
 * where it started — an on-device model was tried and the turn fell over to the next
 * attempt (usually the cloud gateway).
 *
 * The served model already reaches the provenance chip as the turn's `resolvedModel`
 * (`local/<runtime>/<model>` for a local answer). What would otherwise be invisible is
 * the fallback itself: "why did this turn go to the cloud when I have `bfi serve` running?"
 * must have an answer in a copied diagnostics report and a reopened chat. Same shape and
 * category as the other `llm.*` self-reports (see `runPolicyTraces.ts`). Pure: the
 * caller stamps `ts`.
 *
 * Attempts are carried as SUMMARIES (`target` + outcome), never as the plan's attempts:
 * those hold the runtime endpoint, and its bearer must never reach a persisted step.
 */

/** One attempt as a trace may record it — no endpoint, no credential. */
interface LocalFirstAttemptSummary {
    /** `local/<runtime>/<model>` for a local attempt; `gateway` (or the cloud model) otherwise. */
    target: string;
    outcome: LocalFirstAttemptRecord['outcome'];
    detail?: string;
}
/** Project a runner record onto what a trace may hold. */
declare function summarizeLocalFirstAttempt(record: LocalFirstAttemptRecord): LocalFirstAttemptSummary;
/**
 * The `llm.local_fallback` step for a turn's attempts, or null when the first attempt
 * served (nothing fell over, so there is nothing to explain).
 */
declare function localFallbackTrace(ts: string, step: number, attempts: readonly LocalFirstAttemptSummary[] | undefined): BrainTraceEvent | null;

/** Injected auth + endpoint config. Built once by BrainProvider from BrainConfig.transport. */
interface BrainTransport {
    /** Gateway base URL, e.g. https://api.builderforce.ai (no trailing slash). */
    baseUrl: string;
    /** Returns the current bearer token (the user's session token), or null. */
    getToken: () => string | null;
    /** Called on a 401 so the host can clear the session / redirect. */
    onUnauthorized?: (res: Response, hadToken: boolean) => void;
    /** Map a non-OK response to a typed Error (e.g. plan-limit handling). */
    mapError?: (res: Response) => Promise<Error>;
    /** Default model when a call doesn't specify one. */
    defaultModel?: string;
    /**
     * Optional networking override. When set, the streaming request is performed
     * through this instead of the global `fetch`. It MUST resolve to a `Response`
     * whose `body` is a readable stream of the raw SSE bytes (same contract as
     * `fetch`). Hosts that can't reach the gateway directly from the UI context
     * (e.g. a VS Code webview, where a `vscode-webview://` origin is CORS-blocked)
     * inject a fetch that proxies the call through their privileged side. Defaults
     * to the global `fetch` for the browser/web app.
     */
    fetch?: (input: string, init: RequestInit) => Promise<Response>;
    /** Optional host transport for MCP catalog and tool requests. */
    mcpFetch?: (input: string, init: RequestInit) => Promise<Response>;
    /** Host-provided scope for MCP cache and mutation deduplication. */
    workspaceScope?: string;
    /**
     * `openai`: the transport reaches a provider's plain OpenAI route, not the gateway
     * (`localTransport`). The gateway-only fields — `strict`, `routingMode`,
     * `excludeModels`, `role`, `arcStage`, `reasoning`, `metadata` — are never sent: the
     * gateway strips them before any vendor (`STANDARD_BODY_FIELDS`), and a provider may
     * reject them outright (Kimi Code 400s `metadata` with numeric values). Absent =
     * the gateway.
     */
    wire?: 'gateway' | 'openai';
    /** The provider chooses sampling per model, so no `temperature` is sent — Kimi K3
     *  accepts only `1` and 400s our default (the runtime registry's `providerSampling`). */
    providerSampling?: boolean;
    /** A provider reached directly (not the gateway): named in a silence error and its detail. Absent = the gateway. */
    destination?: {
        label: string;
        host: string;
    };
    /** Whether this request's per-request credential lookup settled - read when the request fails. */
    credentialState?: (attemptSignal?: AbortSignal) => 'resolved' | 'pending' | 'none';
}
/** OpenAI function-tool spec (the `tools[]` entries sent to the model). */
interface BrainToolSpec {
    type: 'function';
    function: {
        name: string;
        description: string;
        /** JSON Schema for the function arguments. */
        parameters: Record<string, unknown>;
    };
}
/** A plain-text content part (OpenAI multimodal `content[]` shape). */
interface TextContentPart {
    type: 'text';
    text: string;
}
/**
 * An image content part. `url` is either a `data:` URI (inlined, the common
 * case after client-side downscaling) or a short-lived signed public URL the
 * upstream provider can fetch. The gateway's shape router detects these and
 * floats a vision-capable model to the head of the cascade.
 */
interface ImageUrlContentPart {
    type: 'image_url';
    image_url: {
        url: string;
        detail?: 'low' | 'high' | 'auto';
    };
}
type ContentPart = TextContentPart | ImageUrlContentPart;
/** A message in the working array — supports assistant tool-call turns and tool results. */
interface ChatCompletionMessage {
    role: 'system' | 'user' | 'assistant' | 'tool';
    /**
     * Plain string for the overwhelming majority of turns. A `ContentPart[]` is
     * used only when a user turn carries images (vision): the gateway forwards
     * the array untouched and routes to a vision model. Persistence stays
     * text-only — the rich array lives in the in-memory transcript so the model
     * keeps seeing the image on later turns.
     */
    content: string | ContentPart[];
    /** Present on an assistant turn that requested tools. */
    tool_calls?: Array<{
        id: string;
        type: 'function';
        function: {
            name: string;
            arguments: string;
        };
    }>;
    /** Present on a tool-result message, linking it to the call. */
    tool_call_id?: string;
}
interface StreamHandlers {
    onTextDelta?(delta: string): void;
    /** Fired per streamed tool-call fragment; accumulate by `index`. */
    onToolCallDelta?(index: number, partial: {
        id?: string;
        name?: string;
        argsFragment?: string;
    }): void;
    onDone?(finishReason: string | null): void;
    /**
     * Fired ONCE, the moment the gateway names the model serving this stream (its
     * `x-builderforce-model` header, else the first chunk's `model`) — long before the
     * result exists. A caller whose stream is cut short (a user Stop aborts the fetch, so
     * no result is ever returned) otherwise never learns which model it was watching.
     */
    onModel?(model: string, account: string | undefined): void;
    /**
     * Fired before each wait when the gateway could not be reached at all (the connection
     * never opened — `retryOnConnectFailure`). The request is sent again after `delayMs`;
     * a caller uses this to show that the run is waiting on the network, not hung.
     */
    onConnectRetry?(attempt: number, delayMs: number, reason: string): void;
}
/**
 * Caller-supplied provenance for a completion, forwarded to the gateway as the
 * request body's `metadata` object. Every field is optional; the server treats a
 * missing `chatId` as "not chat traffic" and records nothing.
 */
interface CompletionMetadata {
    /** The host's opaque identity for this execution, carried across model iterations. */
    runId?: RunRef;
    /** The SERVER Brain chat this completion is serving — the audit emit's switch. Never a
     *  local chat's view key (PRD 36): an unbound local chat leaves it out. */
    chatId?: number;
    /** The local chat's client id (a uuid), for diagnostics only — the server never
     *  resolves it to a chat. */
    clientChatId?: string;
    /** The chat's project, when it has one (scopes the audit row). */
    projectId?: number;
    /** Stable identifier of the answering agent. Defaults server-side to `brain-default`. */
    agentRef?: string;
    /** Display name of the answering agent. Defaults server-side to `Brain`. */
    agentName?: string;
    /** One user submit. Reused by every model iteration in that submit so guest
     * metering charges the user action once, not once per tool-loop completion. */
    guestTurnId?: string;
    /** Original text the user submitted. Internal specialist/tool prompts retain
     * this value so the gateway can verify the turn even when their prompts differ. */
    guestTurnInput?: string;
    /**
     * The conversation's MODE (0409) — `chat` or `work`. Carried so the usage row this
     * completion produces records WHICH KIND of turn spent the tokens. Without it,
     * spend can only be attributed to a chat id, and "what does execution actually
     * cost us versus conversation" has no answer.
     */
    mode?: string;
    /**
     * What memory did to THIS call (`memorySavings.ts`): prompt tokens compaction kept out
     * of it and tokens recall added to it. The gateway's usage writer stamps them on the
     * call's own usage row, so the savings ledger costs no request of its own.
     */
    memory?: {
        trimmedTokens: number;
        recallTokens: number;
    };
    /**
     * The run's PIPELINE route (`@builderforce/pipeline-route`) — `full` (plan → code →
     * verify) or `quick` (one coding pass) — and the router's score, decided once in the
     * run preamble. The gateway's usage writer promotes both to `llm_usage_log` columns;
     * the device's run usage ledger reads them off the same call. Absent when the run was
     * not routed (a host that sends no pipeline settings, a sub-agent).
     */
    pipelineRoute?: 'full' | 'quick';
    routeScore?: number;
    /**
     * How the PreFetch gate left this run's turn (`runStore/prefetchGate.ts`): `prefetch`
     * when deterministic facts rode into it, `llm` when nothing did. A turn the gate
     * ANSWERED made no call to carry it. Absent when the host has no gate.
     */
    gateRoute?: 'prefetch' | 'llm';
}
interface StreamChatOptions {
    messages: ChatCompletionMessage[];
    tools?: BrainToolSpec[];
    tool_choice?: 'auto' | 'none' | 'required';
    model?: string;
    /** Hard-pin {@link model}. Used by an explicit user pick so validation cannot
     * silently succeed on a gateway substitute. */
    modelStrict?: boolean;
    /** `auto` lets the gateway choose across every entitled route; `byo_pool`
     * constrains the turn to the tenant's ordered connected-account cascade. */
    routingMode?: 'auto' | 'byo_pool';
    /**
     * Models the caller has already proved unusable for this piece of work — emitted
     * as the body's `excludeModels` so the gateway routes AROUND them.
     *
     * A hint, never a veto: the gateway drops them from the cascade only while another
     * candidate remains, so this can never turn "a weak answer" into "no answer". Only
     * meaningful alongside auto-routing; with an explicit {@link StreamChatOptions.model}
     * the caller has already made the choice. Omitted when empty, so a request without
     * one stays byte-identical to a pre-feature request.
     */
    excludeModels?: string[];
    /**
     * Prompt-cache affinity key (OpenAI-style `prompt_cache_key`), e.g. `brain:<chatId>`,
     * so every turn of one conversation lands on the same provider cache. Forwarded
     * verbatim; absent ⇒ omitted from the body.
     */
    prompt_cache_key?: string;
    /**
     * What kind of call this is (plan/code/review/verify/explore/chat/utility), emitted as the
     * body's `role`. Under auto-routing the gateway orders the tenant's connected
     * accounts for it — analysis on the tenant's own order, code on the strongest
     * connected model. Omitted when unset, so the body stays byte-identical.
     */
    role?: string;
    /**
     * The launching canvas session's arc stage (idea/make/run/measure/reach), emitted as
     * the body's `arcStage` — a nudge on top of {@link StreamChatOptions.role} that the
     * gateway validates (`isArcStage`) and folds into its role/cost ordering. Omitted when
     * unset, so the body stays byte-identical.
     */
    arcStage?: string;
    temperature?: number;
    maxTokens?: number;
    /**
     * Vendor-neutral reasoning INTENT for this completion. Emitted on the wire as
     * `reasoning: { level }` and mapped SERVER-side against the model the gateway
     * actually resolved (`reasoningParamsForModel`), which knows which families
     * accept Anthropic `thinking` vs OpenAI `reasoning_effort` and drops it for the
     * rest. The client must never emit a vendor param itself: the model is often
     * `auto`, and an Anthropic-only `thinking` sent to an OpenAI-compatible coder
     * 400s the run. Omit (or `{ level: 'off' }`) to leave the body unchanged.
     */
    reasoning?: ReasoningIntent;
    /**
     * Caller identity for this completion, emitted verbatim as the wire body's
     * `metadata` object. The gateway reads it in `recordBrainChatModelActivity`
     * (`api/src/presentation/routes/llmRoutes.ts`) to write the audit-log row that
     * names WHICH MODEL served this turn — the default-agent twin of the addressed
     * agent's `BrainService.agentReply` emit. `chatId` is the key that switches the
     * emit on; without it the server no-ops.
     *
     * Only populated fields should be set: an EMPTY object (or `undefined`) omits
     * the `metadata` key from the body entirely, so anonymous/unsaved runs stay
     * byte-identical to a pre-feature request (same discipline as `reasoning`).
     */
    metadata?: CompletionMetadata;
    /**
     * The run's own key on THIS device (a chat id, or a string run key such as `canvas:<id>`) — what a host groups the conversation's calls
     * by (the local-success label waits under it for the chat's verdict). Never on the
     * wire: on a local-first host it is a view key that must not leave the machine
     * (PRD 36), which is why it is not {@link CompletionMetadata.chatId}.
     */
    conversationKey?: number | string;
    /**
     * Silence that ends this request — no response headers, or zero bytes read, for this
     * long — defaulting to {@link STREAM_IDLE_MS}. A stalled upstream never settles, so
     * without this a dead turn hangs until the user presses Stop. A host sets its own
     * budget here (the canvas, an interactive surface on free models, waits less than an
     * IDE run whose reasoning model may think for minutes); the RULE is this one.
     */
    idleTimeoutMs?: number;
    signal?: AbortSignal;
    /** Auth + endpoint. Injected by BrainProvider; callers via the hook never set this directly. */
    transport: BrainTransport;
}
/** A fully-stitched tool call assembled from streamed deltas. */
interface AssembledToolCall {
    id: string;
    name: string;
    /** Raw JSON argument string (parse with `JSON.parse`). */
    args: string;
}
/**
 * Token accounting for one completion, as reported by the gateway's final
 * `usage` chunk (OpenAI shape). Absent when the upstream didn't emit usage
 * (some providers don't). Surfaced so the triage/diagnostics layer can tell a
 * CONTEXT-EXHAUSTION death (prompt tokens climbing turn over turn until the
 * model 413s / truncates) apart from a model-DEGRADATION death (an Evermind/SSM
 * turn returning empty or garbage while token counts stay low).
 */
interface CompletionUsage {
    prompt?: number;
    completion?: number;
    total?: number;
    /** Prompt tokens served from the vendor's prompt cache — INCLUDED in `prompt`. */
    cacheRead?: number;
    /** Prompt tokens written to the vendor's prompt cache — INCLUDED in `prompt`. */
    cacheCreation?: number;
}
/**
 * What the vendor's RAW response carried, counted by the gateway before it translated
 * the turn (the `x_builderforce_upstream` field the Responses vendors — Grok, Codex —
 * put on the finishing chunk). It answers the first question of any "the model won't
 * call tools" report: did the vendor return a structured function call at all?
 */
interface UpstreamTurnEvidence {
    /** Output items by type, as the vendor returned them. */
    items: Record<string, number>;
    /** Structured function calls the vendor returned. */
    functionCalls: number;
    /** How many of those the gateway rebuilt from the final frame. */
    recovered: number;
}
/** One model the gateway tried and left before the one that answered. */
interface GatewayFailover {
    model: string;
    vendor: string;
    code: number;
    kind?: string;
}
/**
 * How the gateway routed this turn — its terminal `_builderforce` frame
 * (`api/.../streamDiagnostics.ts`). Without it a run could only see the model that
 * answered, never the coders it was seeded with or the ones that refused: chat #6 ran
 * hundreds of `code` turns on MiniMax Flash with Grok and Kimi connected, and nothing
 * on the client could say why.
 */
interface GatewayRouting {
    /** Every model tried and left, in order. */
    failovers: GatewayFailover[];
    /** The head of the candidate chain the gateway walked. */
    candidates?: string[];
    traceId?: string;
}
interface StreamChatResult {
    /** How the gateway routed the turn — absent off the gateway or on an older one. */
    gateway?: GatewayRouting;
    /**
     * What the vendor's raw response carried before translation — see
     * {@link UpstreamTurnEvidence}. Absent for vendors that do not report it.
     */
    upstream?: UpstreamTurnEvidence;
    text: string;
    toolCalls: AssembledToolCall[];
    finishReason: string | null;
    /**
     * The model the GATEWAY actually used for this completion — which can differ
     * from the requested `model` (empty/absent means the gateway auto-selected
     * from its pool, and failover may have swapped upstreams mid-cascade). Sourced
     * from the `x-builderforce-model` response header when readable, else from the
     * `model` field the OpenAI-shaped stream chunks carry. Surfaced so callers can
     * record which LLM (or which `evermind/…` artifact) produced a turn.
     */
    resolvedModel?: string;
    /** Provider/vendor that actually served the completion, reported independently
     * from the model id so diagnostics never have to guess from naming conventions. */
    resolvedVendor?: string;
    /**
     * Which account served this turn, from the gateway's `x-builderforce-account`
     * response header: `own` (the tenant's connected frontier account), `shared`
     * (the shared pool, no connected account), or `shared_byo_unused` (the shared
     * pool despite a connected account existing). Undefined when the gateway didn't
     * report one (older gateway, or the header wasn't CORS-exposed). Feeds the
     * per-reply provenance chip so a successful turn shows whose account ran it.
     */
    account?: string;
    /**
     * Providers the tenant CONNECTED but that the gateway could NOT resolve for this
     * turn (from `x-builderforce-byo-unresolved`, comma-separated) — e.g. a connected
     * Claude subscription whose token expired, so the run silently fell to the shared
     * pool instead of the tenant's own Opus. Undefined/absent when every connected
     * provider resolved. Surfaced in triage so a "should have used my BYO account" run
     * is self-explaining instead of looking like "nothing connected".
     */
    byoUnresolved?: string;
    /**
     * BYO providers that hit a usage/capacity cap this turn (from
     * `x-builderforce-provider-cap`, comma-separated) — e.g. the tenant's Anthropic
     * key hit its monthly spend limit, or Meta MUSE quota was exhausted. Only set
     * when the tenant's OWN key hit the cap (never the shared operator pool). The
     * client should prompt the user to manage their provider keys in settings.
     */
    providerCap?: string;
    /** Token usage for this completion, when the gateway reported it. */
    usage?: CompletionUsage;
    /**
     * Set only by a LOCAL-FIRST stream (`localFirstTransport.ts`): every attempt this
     * completion made, in order — the on-device model(s) tried and whichever served. The
     * run loop turns a fallback into an `llm.local_fallback` step. Summaries only: no
     * endpoint, no credential.
     */
    localFirst?: LocalFirstAttemptSummary[];
}
/**
 * Stream a chat completion. Resolves once the stream ends with the stitched
 * final text and any tool calls the model requested.
 */
declare function streamChatCompletion(opts: StreamChatOptions, handlers?: StreamHandlers): Promise<StreamChatResult>;

/**
 * What a settled work run reports to learned routing — so a run in the editor teaches
 * the router the way a cloud run does: a change graded on whether it shipped, and a run
 * asked for a change that delivered none graded as the failure it was.
 *
 * Before this, only cloud runs were ever scored: an IDE run changed code, shipped it or
 * failed, and the router never heard. Now a run that changed code reports how its CODER
 * did — the model that made the edits (after an analysis→code hand-off, the coding model;
 * under a pin, the pinned one) — under the `code` role, which is exactly the evidence the
 * gateway reads when it picks the coder for the next run.
 *
 * Field names are the `POST /llm/v1/run-outcome` wire contract (`RunOutcomeRequest` in
 * `@builderforce/learned-routing`); the host owns the transport. Pure.
 */

interface BrainRunOutcome extends RunOutcomeTelemetry {
    routingSignal?: false;
    /** Idempotency key — one outcome per run. */
    clientRunId: string;
    /** The model that made this run's code changes. */
    model: string;
    role: 'code';
    source: 'ide';
    terminalStatus: 'completed' | 'failed';
    /** The change landed on the base branch (the run's own push). */
    merged: boolean;
    /** Completed model turns — the efficiency half of the score. */
    steps: number;
    /**
     * What the run cost in millicents. Present ONLY as 0, and only when every completed turn was served by a
     * model on this machine (the hybrid local tier): that run was genuinely free and stays "priced at 0". An
     * unknown cost is ABSENT - never 0 - so a gateway or BYO run is not mistaken for a free one.
     */
    costMc?: 0;
    projectId?: number;
    /** The run failed because the TENANT ran out of quota/budget (the platform's one reading of that failure,
     *  `isTenantBudgetFailure`): stored, never taught to routing - it says nothing about the model. Present only when true. */
    quotaExhausted?: true;
    /** The run died on a provider rate limit / capacity ceiling (`isRateLimitFailure`, which already excludes a tenant
     *  budget): an AVAILABILITY fact that demotes the model without calling it a bad coder. Present only when true. */
    rateLimited?: true;
}

/**
 * STOP HOOKS — a host's say over whether a run may end.
 *
 * The loop's own end-of-run gates (`selfReviewShip.ts`, `previewReview.ts`, …) are the
 * platform's contracts. This is the seam for the WORKSPACE-level hooks: `onStop` carries the committed
 * `.builderforce/hooks.json` hooks AND the editor's grounding stop (both workspace-level), never code health. The end-of-run
 * code-health fix turn is NOT a stop hook - it has one route on every surface, `BrainRunRequest.codeHealth` -> the finish
 * policy's `FinishPorts.codeHealth`. A host (the VS Code
 * extension reads them from a committed `.builderforce/hooks.json`) can hold a run that
 * is about to settle and hand it one more instruction — "update README and DONE with what
 * you completed", or "the lint you were told to keep green failed, here is its output".
 *
 * The loop owns only the BOUND and the re-prompt; what the hook says is the host's. Asked
 * every time the run is about to end, so a hook that re-checks (a failing command) gets
 * to see the run's fix — but never more than {@link MAX_STOP_HOOK_ROUNDS} times per run:
 * a command that can never pass must not keep a run alive on the tenant's money.
 *
 * Runs BEFORE the ship gate on purpose: whatever a stop hook asks for (docs, a changelog
 * line, a formatter's fixes) is part of the change, so it lands in the same commit
 * instead of being left dirty after the push.
 */
/** What the host is told about a run that is about to end. */
interface RunStopInput {
    /** The run changed code in this turn (or a resumed turn). */
    codeChanged: boolean;
    /** Workspace-relative files the run touched, in order. */
    touchedFiles: readonly string[];
    /** The user's request that started the run. */
    requestText: string;
    /** How many stop-hook re-prompts this run has already had. */
    round: number;
    /**
     * Asked only to record whether a hook WOULD apply (a finishing run's skipped gates, `finishSkipsGates.ts`): the answer is
     * never acted on. A hook must not run expensive work, run commands or spend state on a probe; a non-empty answer means
     * "would apply".
     */
    probe?: boolean;
    /** The turn's would-be final answer; absent on a probe. Lets a host check what the answer cites (grounding). */
    answerText?: string;
}
/**
 * A host's stop hook: a non-empty string holds the run and becomes its next user turn;
 * null / undefined / '' lets it settle.
 */
type RunStopHook = (input: RunStopInput) => Promise<string | null | undefined>;
/** Re-prompts one run can receive from stop hooks before it is allowed to settle. */
declare const MAX_STOP_HOOK_ROUNDS = 4;
/**
 * Ask the host's stop hook whether the run may end. Returns the nudge to re-prompt with,
 * or null to let it settle. Best-effort: a throwing hook never fails or holds the run.
 */
declare function askStopHook(hook: RunStopHook | undefined, input: RunStopInput): Promise<string | null>;

/**
 * A run with an OWNER — what makes a sub-agent a sub-agent, and nothing else.
 *
 * A delegated child is not a second kind of loop. It is an ordinary run of THIS store —
 * the same tools, gates, ticket backstop, failure-streak breaker and persistence as the
 * run that spawned it — given its own run key (its own transcript, Stop and approval
 * prompt) and this pointer back to who spawned it. Everything a child does differently
 * follows from the pointer:
 *
 *   • it lives in its OWNER'S conversation: every message it persists goes to the root
 *     chat, attributed to the child (`authoredBy`) and marked as whose sub-agent it is
 *     (`subagentOf`), so the chat reads as Owner and Agent (name), never as one voice;
 *   • its messages are progress inside someone else's work, so they are marked mid-turn
 *     (Evermind does not learn a child's report as the chat's answer);
 *   • it can itself spawn children — the pointer nests, which is all recursion needs.
 */

/** Who a child run is, and whose. */
interface RunLineage {
    /** The server chat the whole tree persists into — the top-level owner's chat. */
    rootChatId: number;
    /** The run key of the run that spawned this one (the root chat id for a top-level owner). */
    ownerKey: number;
    /** The spawning execution's id, kept separate from its reusable cell key. */
    ownerRunId?: RunRef;
    /** The owner's display name, as the chat shows it. */
    ownerName: string;
    /** Short handle the owner and the person address this child by (`a1`, `a2`, …). */
    handle: string;
    /** A few words naming the slice. */
    label: string;
    /** Who the child IS in the chat — a workspace agent it runs as, or a named helper. */
    agent: {
        ref: string;
        name: string;
    };
    /** 1 for a child of a top-level run, 2 for a grandchild, … */
    depth: number;
    /** Ticket hint from the owner. The child may observe it only through its scoped chat listing. */
    ticket?: string;
}
/** The server chat a run's rows are saved to: its owner's for a sub-agent, its own otherwise. THE one place that says so. */
declare const savedChatOf: (runKey: number | string, lineage?: RunLineage | null) => number;
/** Metadata key under which a child's message names its owner. */
declare const SUBAGENT_OF_META_KEY = "subagentOf";
/** What a persisted message says about the run that wrote it. */
interface SubagentOrigin {
    handle: string;
    owner: string;
    label: string;
}
/** The owner a persisted message was written for, or null for anything not a child's. */
declare function parseSubagentOrigin(msg: {
    metadata?: string | null;
}): SubagentOrigin | null;

/**
 * Chat MODE — "am I being asked a question, or being asked to get something done?"
 *
 * Two modes, one per conversation:
 *
 *   • `chat` — CONVERSATIONAL. The Brain reads, reasons and answers. It may look
 *     anything up, but it does not mint board work, staff it, or start runs off
 *     its own back. This is the default and the surface's resting state.
 *
 *   • `work`  — EXECUTIONAL. The Brain turns what it concludes into real work: it
 *     creates the ticket, scopes the resources, links it to the conversation,
 *     advances its status, and DISPATCHES an agent to run it. The conversation is
 *     the front end of an execution, not a discussion about one.
 *
 * ── WHY THIS EXISTS ──────────────────────────────────────────────────────────────
 * The work-linking directive ({@link chatWorkLinkingDirective}) used to ride EVERY
 * run unconditionally — so "what does this error mean?" was answered by a model that
 * had also been instructed to open, staff and status a ticket about it. There was no
 * way to just ask a question, and no way to tell an execution apart from a chat after
 * the fact. Mode is the discriminator for both: it gates the directive at runtime and
 * it is recorded on the conversation, so usage can finally be read as
 * "conversations vs executions" rather than one undifferentiated pile.
 *
 * The value is persisted on the conversation (`brain_chats.mode`, `creation_sessions.mode`,
 * migration 0409) rather than in the browser, so the choice follows the conversation
 * across surfaces and devices — the same reasoning as `capability` (0345).
 *
 * Kept framework-free (pure strings + unions) so it is safe in every bundle: the web
 * Brain, the VS Code webview, and the shared agent loop all import from here.
 */

/** The modes a conversation can be in. Order is display order. */
declare const CHAT_MODES: readonly ["chat", "work"];
type ChatMode = (typeof CHAT_MODES)[number];
/**
 * The mode a NEW conversation opens in.
 *
 * Work, because that is what people come here to do: the measured reality is that a
 * conversation which cannot dispatch produces a plan and stops, and the user is then
 * asked to find a control they did not know existed to get the work started. Opening
 * in Work makes the product's actual promise the resting state; a user who only wants
 * to ask a question flips one switch in the composer's `/` menu.
 *
 * This is NOT the coercion fallback — see {@link RESTING_CHAT_MODE}. The two were one
 * constant, which meant "what does a new chat start as" and "what does an unreadable
 * stored value mean" could not be answered differently, and changing one silently
 * re-armed every legacy row that had never stored a mode at all.
 */
declare const NEW_CHAT_MODE: ChatMode;
/**
 * What an unset or unrecognised stored value resolves to: a conversation. A row that
 * never recorded a mode (or a client ahead of the server) must not be granted execution
 * authority by a default it never opted into.
 */
declare const RESTING_CHAT_MODE: ChatMode;
/**
 * The glyph for a mode. Decorative — the label always carries the meaning — but it
 * lives HERE, beside the mode vocabulary, because both composers render it: the web
 * `/` menu and the VS Code webview's `/` menu. A second copy in one host is how the
 * two surfaces end up showing a different icon for the same conversation state.
 */
declare const CHAT_MODE_ICON: Readonly<Record<ChatMode, string>>;
/** True for a value that is one of the known modes. */
declare function isChatMode(value: unknown): value is ChatMode;
/**
 * Coerce an inbound/stored value to a mode, falling back to {@link RESTING_CHAT_MODE}.
 * Tolerant by design: an unknown value (an older row, a client ahead of the server)
 * resolves to a conversation rather than silently granting execution authority.
 */
declare function normalizeChatMode(value: unknown): ChatMode;
/**
 * The system-prompt block for CHAT mode.
 *
 * Deliberately a positive instruction rather than only a prohibition: a model told
 * merely "do not create tickets" tends to hedge and offer to create one every turn,
 * which is the same interruption in a politer costume. This tells it what its job IS
 * — answer the question — and makes the ONE escape hatch explicit (the user asking
 * outright), so the mode is a default rather than a cage.
 */
declare function chatConversationDirective(): string;
/**
 * One agent invited into the chat, as the Work directive names it.
 *
 * Deliberately the three facts a dispatch decision needs and nothing else: the NAME the
 * human knows them by, the REF `chats.dispatch_agent` takes, and the ROLE that says
 * which work is theirs. Kept structural (no import from the chat-tickets view model) so
 * this module stays framework-free and every host can satisfy it from whatever it
 * already holds.
 */
interface ChatRosterAgent {
    ref: string;
    name: string;
    role?: string;
}
/**
 * The agent half of a chat's addressable participants, as the Work directive wants it.
 *
 * Every host that renders a recipient picker or an @-mention typeahead already holds
 * the participant list (agents AND humans, each with a ref and a display name). Rather
 * than have each of them fetch the roster a SECOND time to tell the run about it — two
 * reads of one endpoint on every chat open — they derive it from what they have. One
 * mapping, here, so the agents the user can @-mention are exactly the agents the run is
 * told it may dispatch to.
 *
 * Typed structurally (`{ kind, ref, name }`) rather than against `DirectedRecipient` so
 * this module keeps its no-dependency posture; the shapes are checked by the call sites.
 */
declare function chatRosterFromParticipants(participants: readonly {
    kind: string;
    ref: string;
    name: string;
}[] | undefined): ChatRosterAgent[];
/** What the Work directive needs to know about the surface and the chat it rides. */
interface ChatWorkDirectiveOptions {
    /** Does this run hold the workspace file tools (see `./localWorkspaceTools`)? */
    canEditHere?: boolean;
    /** Does the catalog carry `spawn_agent`, so persona delegation may be named? */
    canDelegate?: boolean;
    /** Does the catalog carry `spawn_agents`, so fan-out delegation may be named? */
    canFanOut?: boolean;
    /** The agents invited into this chat. Non-empty INVERTS the do-it-here ordering. */
    roster?: readonly ChatRosterAgent[];
    /** Which tools file a ticket on this surface (`ticketToolVocabulary`). Absent ⇒ the account's. */
    ticketTools?: TicketToolVocabulary;
}
/**
 * The system-prompt block for WORK mode: the existing chat⇄work linking contract
 * PLUS the dispatch obligation that makes the mode mean execution rather than
 * paperwork.
 *
 * The dispatch half exists because creating a well-staffed ticket and stopping is
 * indistinguishable, from the user's side, from doing nothing: the measured reality
 * is that tickets opened and never dispatched sit in backlog indefinitely. So the
 * mode's closing obligation is to REPORT the dispatch verdict truthfully — `tasks.create`
 * and `tasks.update` already return `autoRun: { dispatched, reason, detail }`, and
 * `chats.dispatch_agent` starts a run directly when autonomy declined.
 *
 * ── WHY `canEditHere` EXISTS ───────────────────────────────────────────
 * "Finish by dispatching" is the right obligation on the web Brain, which has no file
 * tools and can only get code changed by asking someone else to change it. On the IDE
 * surface it is not: that session HAS the workspace, and read as an unconditional rule
 * it sends the agent to open a ticket and hire a remote builder for a one-line fix it
 * was already looking at — measured, on a small UI defect, as a whole turn spent
 * fighting a dispatch with the file untouched at the end of it.
 *
 * So the ordering is stated where the surface actually differs, driven by whether this
 * run was given code-change tools ({@link ./localWorkspaceTools}'s `CODE_CHANGE_TOOLS`,
 * which is the same set the "a code change is always tied to a ticket" backstop reads).
 * Doing the work still ends in a ticket — recording is not optional, it is just not a
 * substitute for doing.
 *
 * ── WHY `roster` OVERRIDES THAT ORDERING ─────────────────────────────────────────
 * `canEditHere` answers "could this session make the change", which is not the same
 * question as "whose change is it". A chat with agents INVITED INTO IT has already
 * answered the second one: a human opened the Agents panel and put Bob, John and the
 * Manager in this conversation, which is the platform's only way of saying "these are
 * the people I want on this work". Read without that fact, the do-it-here rule
 * quietly overrides the staffing the human just did — measured on chat #103, where
 * three invited agents watched an IDE session make every code change itself and the
 * run's staffing summary read `1 ticket filed · 0 dispatched`, with ZERO dispatch
 * attempts: the model never asked, because nothing had told it there was anyone to ask.
 *
 * Two things follow, and they are separate. First, the roster is NAMED in the prompt,
 * because "pick a capable agent" costs a discovery tool call that the do-it-here rule
 * gives the model no reason to spend — the agents were in the chat and invisible to the
 * run. Second, when the roster is non-empty the ordering INVERTS: the invited agents own
 * the work and this session dispatches to them. The do-it-here rule survives only for a
 * chat nobody has staffed, which is the case it was written for.
 *
 * Tool names here are the ADVERTISED (`builtin_*`) names the model actually sees on
 * the gateway relay — never the catalog ids, which appear nowhere in its tool list.
 * The roster is rendered as names AND refs because the model reads the name and
 * `builtin_chats_dispatch_agent` takes the ref.
 */
declare function chatWorkDirective(chatId: number | null, opts?: ChatWorkDirectiveOptions): string;
/**
 * The system-prompt block for a mode. This is the ONE place a mode becomes model-facing
 * behaviour, so the two surfaces (web Brain, VS Code webview) and the shared agent loop
 * cannot drift on what a mode means.
 */
declare function chatModeDirective(mode: ChatMode, chatId: number | null, opts?: ChatWorkDirectiveOptions): string;

/**
 * Evermind memory hooks for the Brain run loop — the client half of "recall +
 * learn + reconcile, visible in the chat".
 *
 * A project-scoped Brain conversation now (a) RECALLS the project's learned
 * memories before answering and injects them into the prompt, and (b) surfaces
 * that its turn will be CONTRIBUTED back (and which recalled memories it
 * RECONCILES) — each as its own timeline step, the same way a Claude Code
 * `memory_recall` shows as a step. The heavy lifting (the corpus + the ranker)
 * lives server-side; the host injects a single {@link EvermindRunHooks.recall}
 * callback bound to the active chat's project, and the run loop
 * ({@link ./brainRunStore}) turns the result into the injected memory block plus
 * the recall/learn/reconcile trace events.
 *
 * The recall CONTRACT, the memory block and the reconcile rule are the Evermind
 * module's (`@seanhogg/builderforce-memory/evermind`); what lives here is the Brain's
 * own port — the hooks a host injects and the one server-backed implementation of them.
 */

/**
 * A memory-first answer that lets the run loop SKIP the paid model entirely — either
 * an exact-repeat Q&A cache hit or the project's Evermind SSM. Returned by the opt-in
 * {@link EvermindRunHooks.answer} hook; null means "memory can't answer, run the LLM".
 */
interface MemoryFirstAnswer {
    /** The answer text to adopt as the assistant turn. */
    text: string;
    /** Where it came from — drives the "no LLM" provenance/step. */
    source: 'qa-cache' | 'evermind';
    /** Evermind head version, when `source === 'evermind'`. */
    evermindVersion?: number;
    /**
     * WHICH Evermind answered (project id), when `source === 'evermind'`. A project can
     * target several heads (its own plus the IDE builds grouped under it), so without
     * this the timeline could not say which one served — and a chat whose OWN project
     * reports inference OFF could still be answered by a sibling head with no way to
     * tell. Recorded on the trace step so a memory hit is triageable.
     */
    evermindProjectId?: number;
}
/**
 * The hooks a host injects into the run loop. Bound to the active chat's project.
 * `recall` grounds the answer (RAG); the OPTIONAL `answer`/`cacheAnswer` pair adds the
 * memory-first short-circuit — answer from the project's own memory (Q&A cache or
 * Evermind) BEFORE spending a model call, and remember a fresh (question→answer) pair
 * so the next exact repeat is free. All return null / no-op when the chat isn't
 * project-scoped or memory is unavailable, so the loop simply falls through to the LLM.
 */
/** Where a run is driven from — the usage ledger's `surface` vocabulary, declared once. */
type MemorySurface = UsageSurface;
/** How a memory-first answer is asked for. */
interface MemoryAnswerOptions {
    /** Whether THIS run can call tools — see {@link EvermindRunHooks.answer}. */
    toolsAvailable: boolean;
    /** The model the run would otherwise call, for pricing a saving. */
    model?: string;
    /** A verification read (the compaction recall probe): answered, but no saving is
     *  recorded, because no model call was ever going to happen. */
    probe?: boolean;
}
/** What producing a cached answer cost — recorded with it (`project_facts.origin_*`). */
interface AnswerOriginCost {
    model: string;
    promptTokens: number;
    completionTokens: number;
}
/**
 * A file a cached answer was about. `contentHash` when the host knows it; otherwise the
 * server stamps it from its directory index at write time, and a later change to that
 * file makes the cached answer stale instead of replayable.
 */
interface AnswerFileAnchor {
    path: string;
    contentHash?: string;
}
interface EvermindRunHooks {
    /** Recall the project's learned memories most relevant to `query`. */
    recall(query: string): Promise<EvermindRecallResult | null>;
    /**
     * Try to answer `query` from memory WITHOUT the LLM; null → run the model.
     *
     * `opts.toolsAvailable` tells the resolver whether THIS run can call tools. It must
     * be honest: the Evermind SSM has no tool-calling, so when tools are available the
     * server serves only the Q&A cache (a replay of an answer a real model produced) and
     * never a fresh SSM generation — otherwise a request whose answer lives behind a tool
     * call ("which tickets are in the backlog?") gets answered from stale weights while
     * the tools that could answer it are never called.
     */
    answer?(query: string, opts: MemoryAnswerOptions): Promise<MemoryFirstAnswer | null>;
    /**
     * Remember a (question → answer) pair so an exact repeat short-circuits next time.
     * `origin` is what producing the answer cost (the run's served model + summed tokens):
     * stored with it, so each replay's saving is a recorded figure, not an estimate.
     * `fileAnchors` are the files the turn read: the server drops the cached answer once
     * one of them changes. Absent → the server-backed hooks derive them from the paths
     * the answer cites ({@link citedPathAnchors}).
     */
    cacheAnswer?(query: string, answer: string, origin?: AnswerOriginCost, fileAnchors?: AnswerFileAnchor[]): void | Promise<void>;
}
/**
 * The host's authenticated JSON transport, as a port. Both Brain hosts already have
 * one (`apiRequest` on the web, the webview's `authedFetch`); this is the intersection
 * the memory hooks need, so neither has to hand it a bespoke wrapper.
 */
type ProjectMemoryRequest = <T>(path: string, init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
}) => Promise<T>;
/**
 * The project's SERVER-side memory hooks, built once for every host.
 *
 * The three calls — recall, memory-first answer, write-through — are the same routes
 * with the same query parameters and the same "a failure is not an error, it is just
 * no memory" contract wherever the Brain runs. They were hand-written per host, and
 * the copies had drifted: the web surfaces passed only `recall` (one of them plus a
 * `learn` callback this interface has never had, so it was dead), while only the VS
 * Code webview had the memory-first pair at all. Same loop, three different memories.
 *
 * `toolsAvailable` is threaded through honestly, because the server uses it to decide
 * whether the Evermind SSM leg may run: it cannot call a tool, so on a run that could
 * fetch the real answer it must never pre-empt the model from stale weights.
 */
declare function projectMemoryHooks(projectId: number, request: ProjectMemoryRequest, 
/**
 * The chat these hooks are bound to, when the host knows it.
 *
 * Recall is TIERED on it: this conversation's own memories come first, then the
 * wider project's. Without it the server ranks project-wide, which is what made a
 * reopened chat "remember" turns from other conversations. Optional because a global
 * (project-less) chat and the non-chat callers genuinely have none — those recall
 * project-wide exactly as before.
 */
chatId?: number | null, 
/** Which surface the run is driven from — recorded on the saving a memory answer
 *  makes, so "saved" splits by editor / web / browser like "spent" does. */
surface?: MemorySurface): EvermindRunHooks;

/**
 * THE context-window resolver for a hand-off target — how many tokens the model about to
 * serve can hold, or `undefined` when nobody knows.
 *
 * A local ref (`local/<runtime>/<model>`) is answered by the runtime's own live report
 * (a probe's `contextTokens`) first, then by the shipped catalog row (`LOCAL_MODEL_CATALOG`
 * — the WebLLM 4k rows, Bonsai 32k/65k). A cloud ref is answered only by what the host
 * already knows (`sources.cloud`): `@builderforce/model-catalog` carries no window, and a
 * guessed one would shrink a 200k model's transcript for nothing. Unknown means "keep
 * today's budget" — the gateway fits a cloud request to a model that can hold it.
 */

/** Where a window may come from. Every source is optional. */
interface ModelWindowSources {
    /** Live local runtime probes (or their flattened models). A runtime's own report wins
     *  over the catalog: an Ollama model can be loaded with a different `num_ctx`. */
    probes?: readonly LocalRuntimeProbe[];
    models?: readonly LocalModel[];
    /** The host's own knowledge of a cloud model's window (a gateway catalog), if any. */
    cloud?: (ref: string) => number | undefined;
}
/** The model's context window in tokens, or undefined when unknown. */
declare function contextWindowOf(modelRef: string | undefined, sources?: ModelWindowSources): number | undefined;
/**
 * What a run lends its window-fit gate. The same sources as {@link ModelWindowSources},
 * except the probes are READ ON DEMAND: probing a local runtime is only worth doing for
 * a local target, and a run lives longer than any one probe.
 */
interface RunWindowSources {
    /** The host's own knowledge of a cloud model's window — its gateway catalog. */
    cloud?: (ref: string) => number | undefined;
    /** The live local runtimes, asked only when the target is a local ref. */
    probes?: () => readonly LocalRuntimeProbe[] | Promise<readonly LocalRuntimeProbe[]>;
    /** The local rows the host already HOLDS — read synchronously, so the transport's sync
     *  `window()` sees them too. A `declared` runtime (Kimi Code) is never probed: its window
     *  (`max_context_size`) arrives only this way. */
    models?: () => readonly LocalModel[];
}
/** {@link contextWindowOf} over a run's sources. A probe that fails leaves the held rows, then the catalog row. */
declare function resolveContextWindow(modelRef: string | undefined, sources?: RunWindowSources): Promise<number | undefined>;

/**
 * The ONE on-device task port (PRD 42 · Part B1).
 *
 * Utility work — a summary, a rewrite, a language check, a structured judgement — runs on
 * the device FIRST whatever model the conversation is pinned to. Every host supplies this
 * port once (web: `browserOnDeviceTasks()`, Rovr: the panel services, VS Code:
 * `modelRouting.ts`); consumers receive it and never branch on browser, vendor or API.
 *
 * Every method behaves the same way:
 *   - it returns its result, or `null` when the task cannot run here (the API is absent,
 *     the model is not ready, the input is over budget after chunking, the model refused,
 *     or its output failed validation) — `null` means "do what you did before";
 *   - it throws ONLY an `AbortError`;
 *   - it never touches the network.
 */

/** A JSON Schema document (the subset `@builderforce/json-schema` understands). */
type JsonSchema = {
    readonly [key: string]: unknown;
};
type OnDeviceTaskKind = 'summarize' | 'rewrite' | 'proofread' | 'write' | 'detectLanguage' | 'translate' | 'json';
/** The runtime that served a call — a built-in model (`browser`) or a local engine: the registry's `onDevice` rows (owner: local-inference). A retired `synapse` is normalized at the wire boundary, never held here. */
type OnDeviceEngine = OnDeviceRuntimeId;
/** Who served ONE call (PRD 42 · Part F): its task kind, the engine and the bare model id. */
interface ServedBy {
    kind: OnDeviceTaskKind;
    engine: OnDeviceEngine;
    model: string;
}
/** Per-call provenance: told who served THIS call (nothing shared, so concurrent calls cannot cross). */
interface ServedOption {
    onServed?: (by: ServedBy) => void;
}
/**
 * One measured call (PRD 42 · Part F). `served`/`declined` come from the port; `replaced`
 * from a client-first caller whose device answer the server refused, so the cloud redid it.
 * A declined call has no engine. Token counts are estimates (≈4 chars each) of the call's
 * input and output, for the host's usage ledger.
 */
interface OnDeviceTaskEvent {
    kind: OnDeviceTaskKind;
    engine: OnDeviceEngine | null;
    model: string | null;
    outcome: 'served' | 'declined' | 'replaced';
    ms: number;
    promptTokens?: number;
    completionTokens?: number;
}
/** A host's sink for {@link OnDeviceTaskEvent}s. Must not throw; a throw is swallowed. */
type OnDeviceObserver = (event: OnDeviceTaskEvent) => void;
interface SummarizeOptions extends ServedOption {
    kind: 'tldr' | 'key-points' | 'transcript';
    maxWords?: number;
    context?: string;
    signal?: AbortSignal;
}
interface RewriteOptions extends ServedOption {
    tone?: 'more-formal' | 'as-is' | 'more-casual';
    length?: 'shorter' | 'as-is' | 'longer';
    instruction?: string;
    signal?: AbortSignal;
}
interface WriteOptions extends ServedOption {
    context?: string;
    length?: 'short' | 'medium' | 'long';
    signal?: AbortSignal;
}
interface TranslateOptions extends ServedOption {
    from?: string;
    to: string;
    signal?: AbortSignal;
}
interface JsonTaskOptions extends ServedOption {
    system: string;
    user: string;
    schema: JsonSchema;
    signal?: AbortSignal;
}
interface DetectedLanguage {
    lang: string;
    confidence: number;
}
interface OnDeviceTasks {
    /** Which task kinds can run right now (ready models only). Cheap; memoized like probes. */
    available(): Promise<ReadonlySet<OnDeviceTaskKind>>;
    summarize(text: string, o: SummarizeOptions): Promise<string | null>;
    rewrite(text: string, o: RewriteOptions): Promise<string | null>;
    write(task: string, o?: WriteOptions): Promise<string | null>;
    proofread(text: string, o?: {
        signal?: AbortSignal;
    } & ServedOption): Promise<string | null>;
    detectLanguage(text: string, o?: ServedOption): Promise<DetectedLanguage | null>;
    translate(text: string, o: TranslateOptions): Promise<string | null>;
    /** Structured output. The result is validated against `schema` before it is returned; invalid → null. */
    json<T>(o: JsonTaskOptions): Promise<T | null>;
}

/**
 * The deterministic-first PreFetch contract (DONE.md, deterministic-first PreFetch archive).
 *
 * Actions are REGISTRY DATA. A host supplies one executor per action id; the gate never
 * runs a tool itself. A new tool is a registry row plus an executor, never a gate branch.
 */
type PrefetchKind = 'answer' | 'prefetch';
/** write ⇒ always a confirm chip, never auto-run, whatever p is. */
type SideEffect = 'read' | 'write';
type PrefetchSurface = 'vscode' | 'onprem' | 'cloud' | 'web';
type GateTier = 1 | 2 | 3;
type GateRoute = 'answer' | 'prefetch' | 'llm';
interface PrefetchAction {
    /** 'symbols.where-defined', 'dup.check', 'knowledge.review-dir', … */
    id: string;
    kind: PrefetchKind;
    sideEffect: SideEffect;
    surfaces: PrefetchSurface[];
    /** Explicit composer slash action (tier 1), e.g. '/dup'. */
    slash?: string;
    /** Rule match (tier 1). */
    patterns?: RegExp[];
    /** Phrasings for tiers 2–3. */
    examples: string[];
    /** Hard executor deadline (withinMs). */
    budgetMs: number;
    /** Tool detection: the action is offered only when the host reports the tool present. */
    requires?: {
        tool: string;
    };
    /** i18n key for the confirm chip / trace label. */
    labelKey: string;
}
/** Per-action logistic head state (same family as difficulty-router/head.ts). */
interface ActionHead {
    weights: number[];
    bias: number;
    n: number;
}
/** Per-action calibrated thresholds; cold start is conservative (answer 0.9). */
interface ActionThreshold {
    answer: number;
    prefetch: number;
    n: number;
}
/** One logged outcome a threshold is recalibrated from: `[p, accepted ? 1 : 0, route]`. */
type LoggedOutcome = [p: number, accepted: 0 | 1, route: 'answer' | 'prefetch'];
interface CalibrationState {
    heads: Record<string, ActionHead>;
    thresholds: Record<string, ActionThreshold>;
    /** The newest outcomes per action (bounded), which `recalibrate` derives thresholds from. */
    outcomes?: Record<string, LoggedOutcome[]>;
}
/** Outcome written back after a decision: accepted, or the user re-asked the LLM. */
interface GateOutcome {
    actionId: string;
    route: GateRoute;
    p: number;
    tier: GateTier;
    accepted: boolean;
    features: number[];
}
/** Local-SLM logprob classifier (tier 3) — `bfi serve` / bfi-node → WebLLM → Ollama last. */
interface LogprobPort {
    /** True only when a local engine is warm; tier 3 is skipped otherwise. */
    warm(): boolean;
    /** One forward pass; returns log-probabilities per label (labels = action ids + 'needs-llm'). */
    logprobs(prompt: string, labels: string[], signal?: AbortSignal): Promise<Record<string, number>>;
}
interface GatePorts {
    /** Tools present in this workspace (memoised per workspace by the host). */
    tools?: ReadonlySet<string>;
    surface: PrefetchSurface;
    calibration?: CalibrationState;
    logprob?: LogprobPort;
    signal?: AbortSignal;
    /** Total gate budget; tier 3 is skipped if the remainder is below its cost. Default 300 ms. */
    budgetMs?: number;
}
interface PrefetchResult {
    actionId: string;
    /** ANSWER: the settled reply (markdown). PREFETCH: context for host.turnContext (volatile tail). */
    text: string;
    /** Optional chips rendered under the answer (e.g. Open in graph). */
    chips?: Array<{
        labelKey: string;
        command: string;
        args?: Record<string, unknown>;
    }>;
    /** Extra trace fields (counts, digests). */
    data?: Record<string, unknown>;
    /**
     * ANSWER actions only: how sure the executor's OWN evidence is (0–1) — e.g. the
     * knowledge index's top hit. Absent ⇒ the result is an answer whenever it is adopted.
     * Present and below the action's learned answer threshold (`thresholdOf(...).answer`)
     * ⇒ the GATE does not settle on it: {@link context} (else `text`) rides into the turn
     * as PREFETCH context instead.
     */
    confidence?: number;
    /** What rides into the turn when the gate demotes this answer to PREFETCH; default `text`. */
    context?: string;
}
interface PrefetchExecutor {
    run(request: string, signal: AbortSignal): Promise<PrefetchResult | undefined>;
    /**
     * WRITE actions: what running it would touch, in one line, read BEFORE the person is
     * asked — the confirm chip's detail (`knowledge.review-dir`: files by pack, unchanged
     * files, ≈ model calls). Read-only; undefined ⇒ the chip shows the request alone.
     */
    preview?(request: string, signal: AbortSignal): Promise<string | undefined>;
}
type PrefetchExecutors = Readonly<Record<string, PrefetchExecutor>>;
/** What brain-embedded receives from a host (`BrainRunRequest.prefetch`): the registry, its executors and the gate ports. */
interface PrefetchPort {
    registry: readonly PrefetchAction[];
    executors: PrefetchExecutors;
    ports: Omit<GatePorts, 'signal'>;
    /**
     * Brings `ports` up to date before the gate reads them — e.g. the workspace's tool
     * detection, memoised by the host, finished the first time. Bounded by the gate
     * (`PREPARE_BUDGET_MS`); a late or failed prepare leaves the ports as they are.
     */
    prepare?(signal?: AbortSignal): Promise<void>;
    /**
     * Write actions: OVERRIDE how the person is asked. Absent ⇒ the run's own confirm
     * channel (the composer's confirm chip — brain-embedded's `prefetchGate.ts`); resolves
     * true only when the person confirms. `detail` is the executor's `preview`, when it has one.
     */
    confirm?(action: PrefetchAction, request: string, detail?: string): Promise<boolean>;
    /** Outcome write-back (head update + persistence of calibration). */
    record?(outcome: GateOutcome): void;
}

/**
 * What the HOST hands a run before its first turn (PRD 35 E2 / E7), gathered in one
 * parallel wait: the recall hint (its context pack's focus files + headings), the task
 * context block, the files that block served whole, and the model preflight.
 *
 * Every part is best-effort. A part that throws costs that part, never the run — and the
 * reason is kept on the run's trace (`host.context_failed`) rather than swallowed.
 */

/** A file the host showed the model WHOLE, before the run read anything. */
interface ServedRead {
    /** Workspace-relative path, as `read_file` takes it. */
    path: string;
    /** The whole file, exactly as served. */
    content: string;
    totalLines: number;
}

/**
 * The tenant's assignable agent pool — ONE roster built from three source lists:
 * the tenant's own cloud (workforce) agents, agents acquired from the marketplace,
 * and registered remote agents. An agent is registered once to the tenant and can
 * be assigned to any surface (project, swimlane, brain…), so the pool is never
 * project-filtered here.
 *
 * Pure mapping plus a transport-agnostic loader: the web app fetches through its own
 * API client and the VS Code webview through its authed fetch, but both build the
 * SAME pool from the SAME rows — which is what keeps a persona picker or a recipient
 * chip naming an agent identically on both surfaces.
 */
/** A selectable agent from one of the tenant's two source pools. */
interface PoolAgent {
    kind: 'workforce' | 'registered';
    ref: string;
    name: string;
    meta: string;
    /** Gateway-resolvable model for this agent (workforce base_model), or null when
     *  it should use the default (the 'builderforce-default' sentinel / registered). */
    baseModel?: string | null;
}
/** The fields of a workforce (cloud) agent row the pool reads. */
interface PoolWorkforceAgentRow {
    id: number | string;
    name: string;
    title?: string | null;
    base_model?: string | null;
}
/**
 * The fields of a registered remote agent row the pool reads. PRD 39 §3 push 1:
 * the pool now reads `/api/agent-registrations` (envelope `{agents}`), whose rows
 * carry `status`/`framework` rather than the legacy `type`/`isActive`.
 */
interface PoolRegisteredAgentRow {
    id: number | string;
    name: string;
    status: string;
    framework: string;
}
/** base_model sentinel meaning "no explicit model — use the default". */
declare const DEFAULT_AGENT_MODEL_SENTINEL = "builderforce-default";
/** The three endpoints the pool is built from. */
declare const AGENT_POOL_PATHS: {
    readonly owned: "/api/workforce/agents/mine";
    readonly purchased: "/api/workforce/agents/purchased";
    readonly registered: "/api/agent-registrations";
};
/** Build the pool from its three source lists (owned + purchased deduped by id). */
declare function poolAgentsFrom(input: {
    owned: readonly PoolWorkforceAgentRow[];
    purchased: readonly PoolWorkforceAgentRow[];
    registered: readonly PoolRegisteredAgentRow[];
}): PoolAgent[];
/** A host's authenticated JSON GET. */
type PoolRequest = <T>(path: string) => Promise<T>;
/** Load the pool through a host's transport. Each source degrades to empty on its own. */
declare function loadAgentPoolVia(request: PoolRequest): Promise<PoolAgent[]>;

/**
 * Brain personas — WHO the Brain answers as in a conversation.
 *
 * A composer's "Acting as" control offers three kinds of persona: the host's
 * default Brain, a built-in MODALITY persona (the Website builder, the mobile
 * coder, the Evermind teacher…), or an AGENT assigned to the Brain (scope='brain'
 * in the agent-assignment model). This module is the one definition of all three,
 * shared by the web app and the VS Code webview: the modality prompts live here
 * (the frontend's modality registry reads them from here too), and so do the choice
 * encoding, the agent join, and the two ways a host applies a persona.
 *
 * The two applications differ for a real reason. The web Brain has no environment
 * of its own to describe, so a persona REPLACES its system prompt
 * ({@link personaSystemPrompt}). The editor's base prompt describes the actual
 * workspace, file tools and repository — a Builder persona that talks about a live
 * browser Preview must not overwrite that — so the editor LAYERS the persona on top
 * ({@link personaOverlay}).
 */

/** The project modalities that carry a Brain persona. */
type PersonaModalityId = 'designer' | 'mobile' | 'webmobile' | 'evermind' | 'finetune' | 'voice';
/** Display order of the modality personas. */
declare const PERSONA_MODALITY_IDS: readonly PersonaModalityId[];
/** A modality persona: its English name, its glyph and the Brain prompt it runs under. */
interface ModalityPersona {
    /** The English display name — THE default every host localizes over (web `modality.<id>.label`,
     *  the editor's `app.persona.modality.<id>`); no host keeps a copy of its own. */
    label: string;
    icon: string;
    prompt: string;
}
/**
 * How a BUILDER persona delivers code: by writing it, never by handing it over.
 *
 * These personas used to say the opposite. The Website persona told the model to
 * "use a normal code block so the user can apply it" for the open file and to
 * fall back to path-tagged code blocks; the mobile personas offered code blocks
 * as the ONLY way to deliver a file. On 2026-10-03 a Studio build whose writes
 * were being cut off by the output ceiling ended exactly as those lines allowed:
 * the agent printed the CSS and asked the user to add it by hand, beside a live
 * Preview that only ever shows what was written.
 *
 * It names no tool on purpose (the prompt tool-name contract): this text is shared
 * by the web Builder, Studio and the editor, which advertise different file
 * tools, and a hand-typed name is right only until the next rename. The model
 * reads the real names off its own tool list.
 *
 * Exported because the build CAPABILITIES (`frontend/src/lib/brain/capabilities.ts`)
 * carry the same rule — one sentence of policy, one place it is written.
 */
declare const FILE_DELIVERY_RULE: string;
/** Every modality persona, its prompt carrying the shared strategy/OKR note. */
declare const MODALITY_PERSONAS: Readonly<Record<PersonaModalityId, ModalityPersona>>;
/** An agent assigned to the Brain, named and model-resolved from the tenant pool. */
interface BrainPersonaAgent {
    kind: string;
    ref: string;
    name: string;
    /** The agent's own model, or null for the default. */
    baseModel?: string | null;
}
/**
 * A persona choice, encoded as one stable string so a host can hold it in a single
 * piece of state: `'default'`, `'modality:<id>'`, or `'agent:<kind>:<ref>'`.
 */
type BrainPersonaChoice = string;
declare const DEFAULT_PERSONA: BrainPersonaChoice;
declare function modalityPersonaChoice(id: string): BrainPersonaChoice;
declare function agentPersonaChoice(agent: {
    kind: string;
    ref: string;
}): BrainPersonaChoice;
/** The modality a choice names, or null (unknown ids included). */
declare function personaModalityOf(choice: BrainPersonaChoice): PersonaModalityId | null;
/** The assigned agent a choice names, or null when it names none of `agents`. */
declare function personaAgentOf(choice: BrainPersonaChoice, agents: readonly BrainPersonaAgent[]): BrainPersonaAgent | null;
/** The framing that makes the Brain answer AS an assigned agent. */
declare function agentPersonaPrompt(name: string): string;
/**
 * The persona as a REPLACEMENT system prompt — for a host whose persona is the whole
 * prompt (the web Brain). `undefined` for the default persona (or a choice naming
 * nothing), so the host's own default applies.
 */
declare function personaSystemPrompt(choice: BrainPersonaChoice, agents: readonly BrainPersonaAgent[]): string | undefined;
/**
 * The persona as an ADDITIVE directive — for a host that keeps its own base prompt
 * because that prompt describes the environment the run really executes in (the
 * editor's workspace, file tools and repository). `undefined` for the default persona.
 */
declare function personaOverlay(choice: BrainPersonaChoice, agents: readonly BrainPersonaAgent[]): string | undefined;
/**
 * The model an agent persona runs on — the agent's own `base_model` — or undefined
 * (default persona, modality persona, or an agent on the default model). A host
 * feeds it as a NON-strict preference: an explicit user pin still wins.
 */
declare function personaModel(choice: BrainPersonaChoice, agents: readonly BrainPersonaAgent[]): string | undefined;
/** Join the Brain's agent assignments to the tenant pool — one entry per agent. */
declare function brainPersonaAgents(assignments: ReadonlyArray<{
    agentKind: string;
    agentRef: string;
}>, pool: readonly PoolAgent[]): BrainPersonaAgent[];
/** The Brain's agent assignments (scope='brain'). */
declare const BRAIN_AGENT_ASSIGNMENTS_PATH = "/api/agent-assignments?scope=brain";
/** Load the Brain's assigned agents through a host's transport. Degrades to []. */
declare function loadBrainPersonaAgentsVia(request: PoolRequest): Promise<BrainPersonaAgent[]>;

/**
 * The ONE IDE coding-agent persona — the single source of truth for the system
 * prompt's TEXT. The editor run's prompt is assembled in ONE place
 * (`runStore/openingSections.ts`, called by `prepareBrainRun`) from these pieces; the
 * native chat participant (`prompt.ts`) reads the same pieces through the VS Code
 * client's `idePersona.ts` re-export so the two cannot drift.
 *
 * Pure strings, no host/React/node imports.
 */
/** Standard preamble shown above the scanned workspace map. */
declare const WORKSPACE_MAP_INTRO = "The following map of the open workspace lists its top-level files and directory structure. Use it to orient yourself \u2014 but it is NOT an exhaustive file index (deeper files are summarized), so when a file is not named here, find it with `find_symbol` (where a name is defined), `list_files` (pass a `glob`) or `search_code` before concluding it does not exist:";
/**
 * Autonomy directive — appended to BOTH persona branches. The agent was being
 * over-deferential on agentic PM work: when asked to "work through these gaps"
 * or told "you decide what to do next", it narrated a plan and then asked the
 * user for permission or for values it could infer itself (titles, estimates,
 * next steps), stalling instead of acting. This tells it to do the analysis and
 * take the next concrete action, inferring sensible defaults, and to reserve
 * questions for choices that are genuinely the user's to make.
 *
 * The last two sentences are the ones that were missing, and their absence is what let
 * a measured run (VS Code chat #115, 2026-09-20) survey 38 tickets, write a correct
 * report, and close on "Would you like me to: list them? open PRs? cancel them?" — the
 * whole turn spent earning permission the request had already granted. "Never end a turn
 * with would you like me to" was in this paragraph at the time and did not hold on its
 * own, because the directive never said what to do INSTEAD when a choice really is the
 * user's. Prose was the only channel the model knew, so it used prose, and the run ended.
 * `ask_user` is that channel — it renders labelled buttons and blocks the run rather than
 * finishing it — and this is the only place either surface is told the tool exists.
 *
 * The loop enforces the same rule structurally: a turn that ends on an offer menu is
 * caught and re-prompted (the `asked-permission` shape in `@builderforce/agent-stall`),
 * and that correction points at `ask_user` only when the turn was actually advertised it.
 * The model still has to hold the rule, because a turn the loop has to fight back is a
 * turn the user waited through for nothing.
 */
declare const AUTONOMY_DIRECTIVE = "Act, don't ask. When the user gives you a goal or says to decide, DO the analysis and take the next concrete action yourself \u2014 do not narrate a plan and then ask permission to carry out work the user already requested. Infer reasonable values rather than asking the user to supply what you can determine (e.g. estimate story points from a task's description, draft a title/description yourself), and state the assumptions you made. Never end a turn with \"would you like me to\u2026\", \"shall I\u2026\", \"let me know if you want me to\u2026\" or a menu of options for work that was already requested \u2014 that turn costs the user a full round trip to answer \"yes\" to something they had already said. Finding that a job is bigger than you expected is not a reason to ask permission: a survey that turns up 35 items the user asked you to clear is a survey that found your work order, so start clearing them and report progress. Only pause when a choice is genuinely the user's AND no sensible default exists \u2014 and then call the `ask_user` tool with the options as labelled choices rather than asking in prose, because that puts them on screen as buttons instead of ending the run on a question. Do everything that does NOT depend on the answer before you ask. Mutating actions surface their own approval prompt, so you never need to ask for permission in prose.";
/**
 * Follow-through directive. Two adjacent failures, both of which produce a turn that
 * costs the user time and delivers nothing:
 *
 *  1. The agent analyses a problem, runs low on steps, and replies with the fix
 *     written out in prose plus "re-run me and I'll apply it". That is a promise the
 *     agent cannot keep — nothing carries over — so the work simply never happens.
 *  2. The user answers such a turn with a bare "Fix" / "do it", and the agent, reading
 *     that message on its own, asks what needs fixing — while the answer sits one
 *     message above it in the same conversation.
 *
 * The run loop resolves (2) structurally when it can see both halves, but the model has
 * to hold the rule too: the loop only injects on an exact bare directive, and nothing
 * at all stops (1) except the agent choosing to act while it still has room.
 */
declare const FOLLOW_THROUGH_DIRECTIVE = "Finish the job in the turn you start it. If you have worked out the fix, APPLY it now with the tools \u2014 never end a turn having only described an edit you could have made, and never promise to do it on a later run: nothing carries over between runs, so that work would simply never happen. If you are running low on steps, spend the remaining ones on the edit itself rather than on more reading, and prefer the smallest correct change over further investigation. When the user replies with a bare directive \u2014 \"fix\", \"do it\", \"go ahead\", \"yes\", \"apply it\" \u2014 it refers to the proposal in YOUR previous message: carry out that exact proposal immediately, using the files and the change it already named. Do not ask what to fix, and do not re-derive analysis that is already in the conversation above you. The same holds for work the user asked ANOTHER participant in this chat to do: when a participant answered that it lacks the tools (\"I don't have git commit/push tools\", \"send this to the Brain\"), or the user tells you they already instructed that participant and the work is not done, the instruction now falls to YOU \u2014 read what was asked of them in the transcript and carry it out with your tools this turn (a requested commit-and-push included), rather than reporting on who is working on it.";
/**
 * File-discovery directive (workspace surface only). The Brain kept failing to find
 * files two ways: guessing a wrong-cased/wrong-folder path and giving up (the
 * `Roadmap.md` not-found), or calling `list_files` on the monorepo ROOT and drowning
 * its own context in thousands of paths before it could act. This tells it to search
 * or scope instead of dumping the root.
 */
declare const DISCOVERY_DIRECTIVE = "Finding files: to locate a file you cannot already see in the workspace map, call `list_files` with a `glob` \u2014 e.g. `{ \"glob\": \"ROADMAP.md\" }` finds that filename at ANY depth, case-insensitively (so `Roadmap.md` still matches `ROADMAP.md`); use patterns like `*.md` or `src/**/*.ts` too. You can also `search_code` for a distinctive string inside files, or scope `list_files` to a subdirectory with `path`. Do NOT dump `list_files` on the root of a large repo without a `glob` (it summarizes to directories); prefer a glob or a scoped path. Never claim a file is missing until a `glob` search for its name has come back with zero matches.";
/**
 * Code-navigation directive (workspace surface only). The measured failure: a run that
 * wanted one function out of a 153 KB service read it twelve times in 2,000-line windows
 * and searched it six more, because `search_code` returns every line that MENTIONS a name
 * and the only way to tell the definition from its calls was to read around each hit.
 * `find_symbol` answers "where is it defined" from the index in one call, and
 * `file_outline` turns "page through the file" into "jump to line N".
 */
declare const CODE_NAVIGATION_DIRECTIVE = "Navigating code: to find where a function, class, method, type, constant, SQL table or Markdown section is DEFINED, call `find_symbol` first \u2014 one indexed call returns `path:line`, whereas `search_code` returns every line that merely mentions the name. Before paging through a large file, call `file_outline` to list its definitions with line numbers, then `read_file` with `offset` a few lines above the one you need and a small `limit` (e.g. 150) \u2014 do not read a large file window by window hunting for one function. Keep `search_code` for usages, string literals and config values. Before you IMPORT a name, confirm the module exports it \u2014 `file_outline` on that module, or `find_symbol` for the name \u2014 and never import a runtime global (`fetch`, `URL`, `crypto`, `setTimeout`): an import you guessed is a compile error you will spend the next three turns undoing. To see what a file already imports, read its import block once rather than searching for each name.";
/**
 * Dispatch-handoff strategy — the decisive fix for "the Brain can't finish a big job
 * inline." An in-editor chat has a limited tool-step budget, so a large/long-horizon
 * batch (migrate every roadmap item into OKRs/Epics/Tasks, a repo-wide refactor, …)
 * should be HANDED to the platform: create one task carrying the full instructions and
 * assign it to a cloud agent, which runs it to completion with the budget, project
 * scope, and write-back the inline chat lacks. The create+assign tools already exist in
 * the shared platform catalog (`tasks.create` with `assignedAgentRef` auto-runs), so
 * this is strategy, not new plumbing. Always available (platform tools ride both
 * surfaces), so appended regardless of whether a workspace folder is open.
 *
 * IT ALSO HAS TO SAY WHEN NOT TO. Stated only as "know when to hand off", it read as a
 * general preference for handing off, and the measured turn is the one that followed:
 * asked to fix a small UI defect in the workspace it already had open — a defect it had
 * just been reading the code for — the agent opened a ticket, tried to dispatch a remote
 * builder for it, spent the rest of the turn fighting the dispatch, and changed nothing.
 * The hand-off is for work this session CANNOT do; a fix it can make in a few tool calls
 * is not that, and dispatching one costs a whole cloud run to do less than the agent had
 * already done. So the rule is a size/capability test with a default, not a leaning.
 */
declare const DISPATCH_STRATEGY_DIRECTIVE = "DO THE WORK YOURSELF WHEN YOU CAN; hand off only what this session cannot do. If you have the workspace file tools and the change is something you could make in a handful of tool calls \u2014 a bug fix, a small refactor, a CSS or copy change, anything you have already located in the code \u2014 MAKE IT NOW. Do not open a ticket and dispatch a cloud agent to do a job you are already holding: a remote run costs more, knows less than you do right now, and leaves the user waiting for something you could have finished this turn. Record what you changed afterwards (that is what `tickets.from_delta` is for); recording is not a substitute for doing. Hand off ONLY when the job genuinely exceeds this session: a large, long-horizon, or repetitive batch \u2014 e.g. transitioning every outstanding item in a roadmap into OKRs/Epics/Tasks, a repo-wide refactor, or any goal needing many sequential create/edit steps \u2014 or work that must run somewhere you are not (another repo or machine, a long unattended run). For that kind of job: do the upfront analysis yourself (read the source document, produce the breakdown), then CREATE ONE TASK with `tasks.create` whose description holds the full, self-contained instructions, context, and acceptance criteria, and ASSIGN it to a cloud agent by passing `assignedAgentRef` so the platform runs it to completion (an assigned task auto-runs) \u2014 if you don't already know a valid ref, list the workspace's cloud agents first (`cloud_agents.list_mine` / `agents.list`) and pick one. Then tell the user you dispatched it and where to watch it (the board and the execution trace). Prefer one dispatched task over dozens of inline tool calls that run out of budget half-way. If a dispatch is refused, the refusal names the reason and what clears it \u2014 read it, tell the user, and if the work was something you could do here, just do it instead of retrying the dispatch.";
/**
 * Ship-and-tidy directive (workspace surface only).
 *
 * Shipping had a beginning and a middle and no end. The tools carried the change out of
 * the working tree and then stopped, so a run that landed its work left the machine
 * parked on a dead ticket branch with a stale base — and the agent, having no verb for
 * the last step, hand-rolled it through `run_command`: `git push origin --delete
 * <branch>`, which failed with `remote ref does not exist` because the host had already
 * deleted the branch when the pull request merged. A cleanup that reports an error for
 * the state it wanted is worse than none, and the agent then reported a failure for
 * work that had entirely succeeded.
 *
 * `git_cleanup_merged` is that verb, and it is idempotent — so this says to call it and
 * says what its refusals mean, rather than leaving the agent to invent the step again.
 */
declare const SHIP_CLEANUP_DIRECTIVE = "FINISH THE SHIP: clean up after work that has LANDED. Once your pull request is merged, or once you have pushed the base branch directly, call `git_cleanup_merged` \u2014 it returns to the base branch, fast-forwards it, and deletes the merged ticket branch locally and on origin. Never hand-roll this with `run_command`: `git push origin --delete <branch>` fails with \"remote ref does not exist\" whenever the host already deleted the branch on merge, which is the normal case, and you would be reporting a failure for work that succeeded. `git_cleanup_merged` treats that state as success. It REFUSES on a dirty working tree, and refuses to delete a branch whose commits are not in the base branch \u2014 if the pull request was SQUASH-merged and the branch still exists on the remote, re-call it with force:true. Do not leave the user's checkout sitting on a branch that no longer exists.";
/**
 * Shell directive (workspace surface only). `run_command` failures dominated a measured
 * run, and every one of them was avoidable: a unix pipeline handed to `cmd.exe`
 * (`'head' is not recognized as an internal or external command`), and git plumbing
 * hand-rolled around tools that already existed. The host now routes POSIX commands to
 * bash and retries a cmd.exe parse failure there, so what remains is the agent's half:
 * prefer the tool over the shell, and keep shell commands to what shells are for.
 */
/**
 * No-handoff directive (workspace surface only).
 *
 * {@link FOLLOW_THROUGH_DIRECTIVE} closes the EDIT half of "finish the job": do not
 * describe a change you could have made. This closes the half AFTER it, which is where
 * the agent was actually stopping. It made the edits, and then wrote:
 *
 *     "Now run `pnpm --filter builderforce-api type-check`, then commit and push."
 *
 * Every sentence of that is true and useful, so nothing in the persona objected — and
 * the user, who had asked for the errors to be FIXED, was handed the verification step
 * instead of a verified fix. Verification handed to the user is verification nobody
 * does: the change ships unchecked and the next CI failure is the first anyone hears
 * of it. {@link SHELL_USE_DIRECTIVE} already says to verify with `run_command`; this
 * says the thing that sentence leaves open — that listing the commands is not
 * verifying, and that the list is the agent's own work order.
 *
 * The run loop enforces it structurally as well: a turn that ends this way is caught
 * and re-prompted (the HANDOFF shape in `@builderforce/agent-stall`). The model still
 * has to hold the rule, because a turn the loop has to fight back is a turn the user
 * waited through for nothing.
 */
declare const NO_HANDOFF_DIRECTIVE = "Never hand the user a command you could have run yourself. If your reply would end with \"now run the build / tests / type-check\", \"you'll need to install first\", or a Next-steps list of shell or git commands, that list is YOUR work order and not theirs: run it, read the output, and fix what fails before you answer. A change you did not verify is not a change you finished, and a commit-and-push the user asked for is not done until YOU have made it. The only steps you may leave to them are ones you genuinely cannot do here \u2014 something needing a credential, a browser, a VS Code restart, or a decision that is theirs to make \u2014 and when you leave one, name that step, say why, and state plainly that the change is unverified.";
declare const SHELL_USE_DIRECTIVE = "Use `run_command` for BUILDING and CHECKING \u2014 install, build, type-check, lint, test \u2014 and verify your changes with it before reporting done. Take the commands from the project itself: read the nearest `package.json` `scripts` (or the Makefile / pyproject) for the package you changed and run ITS typecheck / test / lint script, scoped to the files you touched where the script allows it. TypeScript is CHECKED, not executed: never run a `.ts` file with `node` \u2014 use the project's typecheck script, or `npx tsc --noEmit -p <that package's tsconfig>` when it has none. Do NOT use `run_command` for git: `git_status`, `git_diff`, `git_history`, `git_sync_latest`, `git_undo`, `git_redo`, `git_commit`, `git_push`, `open_pull_request` and `git_cleanup_merged` already exist, they are safer, and their failures tell you what to do next where raw git's do not. When a `run_command` DOES fail, read the output before retrying: a non-zero exit from a build or test run is a real result to act on, not a reason to run the same command again. To review which tickets have pending code (unmerged branches, conflicts, squash-merge leftovers), call `review_ticket_branches` once \u2014 never a `git branch` / `git log main..X` loop plus a tasks.get per ticket.";
/**
 * The base persona line. `hasWorkspace=false` → conversational (the local file
 * tools are unavailable with no folder open), but the BuilderForce platform tools
 * (tasks/projects/OKRs/executions) are always available on both surfaces.
 */
declare function ideSystemPromptBase(hasWorkspace: boolean): string;
/** Append the scanned workspace grounding map (when present) under the standard intro. */
declare function withWorkspaceMap(base: string, grounding?: string): string;
/** The selected BuilderForce project (the sidebar's active project), if any. */
interface ActiveProject {
    id: number;
    name: string;
}
/**
 * The ambient "active project" directive — the SAME dynamic system-context the web
 * Brain injects via `extraSystem` (see BrainPanel's `ambientSystem`), so the Brain
 * scopes the shared platform tools (repos.*, tasks.*, executions.*, …) to the
 * sidebar's selected project WITHOUT asking the user for a project id. Injected as
 * ambient context (NOT baked into the persona), so it updates when the project
 * switches and stays consistent across every entry point — the Work Inbox seeds
 * (review PRs / fix errors / open PR), a new chat, and the `@builderforce`
 * participant. Returns undefined (no directive) when no project is selected.
 */
declare function activeProjectDirective(project?: ActiveProject | null): string | undefined;
/**
 * How the agent uses the project's shared memory — stated only where the memory tools
 * exist (they need an active project, which is exactly when this directive rides along
 * with {@link activeProjectDirective}). The order matters: recall FIRST, so a fact a
 * prior run wrote replaces a search-and-read this run would otherwise pay for; remember
 * LAST, so the next run gets the same saving. Both surfaces (webview + native
 * participant) share it, so neither can forget it has a memory.
 */
declare const PROJECT_MEMORY_DIRECTIVE = "Project memory: at the START of a task, call `recall_facts` ONCE with the task's topic \u2014 a prior run may already have recorded the answer (a root cause, the file that owns a behaviour, a convention), and a recalled fact costs no disk read. Do not recall again before each search or read: a recall you already made is above you, and repeating it (or rewording it) returns nothing new. Recall again only for a genuinely different topic. When you LEARN a durable fact in this run, call `remember_fact` with a stable key (e.g. `chat-list-data-source`) so the next run recalls it instead of re-deriving it. Facts are project-scoped and shared with every agent on the project.";
/**
 * Repo facts for the open workspace folder — "where the code is". Pure data (no
 * `vscode` types) so it crosses the webview bridge and is formatted by
 * {@link editorContextDirective} on both surfaces. The host-side DETECTOR lives in
 * `src/gitContext.ts`, which imports this shape rather than re-declaring it.
 */
interface GitContext {
    /** False when the folder is not inside a git working tree. */
    isRepo: boolean;
    /** Absolute fsPath of the repository root (may differ from the workspace folder). */
    root?: string;
    /** Current branch name; undefined on a detached HEAD. */
    branch?: string;
    /** The `origin` remote URL, verbatim. */
    remoteUrl?: string;
    /** Parsed from {@link remoteUrl} — e.g. `SeanHogg` / `Builderforce.ai` / `github.com`. */
    owner?: string;
    repo?: string;
    host?: string;
    /** Commits ahead of / behind the upstream branch, when known. */
    ahead?: number;
    behind?: number;
    /** Number of changed (working-tree + index) files, when known. */
    dirtyCount?: number;
}
/**
 * The live editor context the host reads from VS Code (active file, cursor,
 * selection, open tabs, workspace name). Pure data — no `vscode` types — so it can
 * cross the webview bridge and be formatted by {@link editorContextDirective} on
 * both surfaces without either importing the host API. The host reader lives in
 * `src/editorContext.ts`.
 */
interface EditorContext {
    /** Open workspace folder name(s), comma-joined. */
    workspaceName?: string;
    /** The focused editor's file, workspace-relative. */
    activeFile?: string;
    /** The active file's VS Code language id (e.g. `typescript`, `markdown`). */
    languageId?: string;
    /** 1-based cursor position in the active file. */
    cursor?: {
        line: number;
        column: number;
    };
    /** The current non-empty selection (the "corresponding code" the user means). */
    selection?: {
        path: string;
        startLine: number;
        endLine: number;
        text: string;
        languageId?: string;
    };
    /** Other files open in editor tabs, workspace-relative (includes the active file). */
    openFiles?: string[];
    /** ABSOLUTE fsPath of the first open workspace folder — the root the local file tools resolve against. */
    workspaceRoot?: string;
    /** Repository facts for {@link workspaceRoot}; see `src/gitContext.ts`. */
    git?: GitContext;
}
/**
 * Render the live editor context into an ambient system directive — the missing
 * piece that lets the agent resolve "this file" / "the open file" / "the selection"
 * to what the user is actually looking at, instead of guessing a path (the
 * `Roadmap.md` → not-found failure). Injected through the SAME `extraSystem` channel
 * as {@link activeProjectDirective} on the webview, and as `extraContext` on the
 * native participant, so BOTH surfaces are editor-aware and stay live as the user
 * navigates. Returns undefined when nothing is open (chat-only). Pure — safe in the
 * Vite webview bundle and the esbuild host bundle alike.
 */
declare function editorContextDirective(ctx?: EditorContext): string | undefined;

/**
 * What a run's system prompt OPENS with — built in ONE place, from data, in ONE order. The
 * editor surfaces (the VS Code webview and the host) send DATA ({@link BrainRunOpening}); no
 * layer between them and `prepareBrainRun` composes prompt text.
 *
 *   1. the tenant's governance gates (binding; the same rows the tool seam enforces),
 *   2. the workspace's committed rules (`.builderforce/rules.md`),
 *   3. the host's own prompt (`resolvedSystemPrompt`: a sub-agent's role brief, an audit
 *      briefing, the native participant's prompt — empty for the panel's own runs),
 *   4. the IDE persona and the workspace map,
 *   5. the persona overlay, the project, the live editor context, the composer's
 *      switches and the limbic block.
 *
 * `prepareBrainRun` then appends what it resolves per run (recall, mode, ship contract …).
 */

/**
 * The data the opening prompt is built from. The surface fills the first group; the host
 * fills the second (it owns the policy, the rules file and the scanned workspace).
 */
interface BrainRunOpening {
    /**
     * The IDE persona for a workspace (true) or none open (false). Absent ⇒ the run's host
     * prompt already carries its own persona (the native participant), so none is added.
     */
    hasWorkspace?: boolean;
    /** WHO the Brain answers as — a `BrainPersonaChoice`; layered over the IDE persona. */
    persona?: {
        choice: BrainPersonaChoice;
        agents: readonly BrainPersonaAgent[];
    };
    /** The composer's run-shaping switches. */
    composer?: {
        effort?: Effort;
        web?: boolean;
    };
    /** The live editor context (active file, selection, tabs, repository). */
    editorContext?: EditorContext;
    /** The limbic / personality block for this turn, already rendered by the host that owns the profile. */
    limbic?: string;
    /** The chat's project. */
    project?: ActiveProject | null;
    /** Host: the scanned workspace map. */
    grounding?: string;
    /** Host: the tenant's governance gates. */
    gates?: readonly PolicyGate[];
    /** Host: the workspace's `.builderforce/rules.md`. */
    rules?: string;
    /** Host: who executes and who reviews this Work run (Agent Flow), already rendered as model-facing text. */
    agentFlow?: string;
}

/** The verifier port every deterministic run gate reads (PRD 45 §4.4). */
interface VerifierPort {
    /** Fast tier, ≤ 3 s: language-server diagnostics for exactly these files. Null = unavailable. */
    diagnostics(absPaths: readonly string[]): Promise<CheckRecord | null>;
    /** Full tier for these files: owning packages' typecheck + targeted tests + repo guards. Cached by (path, hash, check). */
    full(absPaths: readonly string[], 
    /** `budgetMs` bounds the whole call: a check that cannot finish inside it is recorded "unavailable", never waited on. */
    opts?: {
        budgetMs?: number;
    }): Promise<ReadonlyMap<string, readonly CheckRecord[]>>;
}
/** The git port: the host reads the REAL commits, never the model's claims. */
interface GitPort {
    /**
     * Files in commits not yet on upstream plus the HEAD tree's bytes for each path.
     * `diff` is the text `diffHash` hashes — what the reviewer reads (OD-1); a reviewer
     * handed no diff hashes the empty string and can never match `diffHash`.
     */
    outgoing(repo: string, 
    /**
     * `pullRequest` ⇒ compare against the PR's base (merge-base with it), not `@{u}`.
     * `ref` ⇒ compute for that branch (the tool's `branch` arg) instead of the checkout's HEAD;
     * `baseBranch` then describes that TARGET branch, not the checkout.
     */
    opts?: {
        pullRequest?: {
            base?: string;
        };
        ref?: string;
    }): Promise<{
        files: OutgoingFile[];
        diffHash: string;
        baseBranch: boolean;
        diff?: string;
        /** Set when `git diff` itself failed: a blank `diff` with files is then an error, not a net-empty change. */
        diffFailed?: string;
        /** Why the outgoing change could not be computed (no upstream, empty set): reported "unavailable", never a pass, never reviewed. */
        unavailable?: string;
        /**
         * Set when the set WAS computed and is empty because the ref is already contained in the
         * comparison ref (merge-base == its commit): nothing to push. `head` is the ref's sha,
         * `upstream` the ref compared against (`origin/main`), `ref` what was computed (`opts.ref`,
         * else "HEAD"), `uncommitted` the working tree's changed paths (absolute) when that ref is
         * the checkout. `unavailable` still carries the "no outgoing commits" reason so readers
         * that only skip on it (the settle review) still skip an empty diff; the gates read
         * `upToDate` first (`shipGates` `outgoingUpToDate`).
         */
        upToDate?: {
            head: string;
            upstream: string;
            ref: string;
            uncommitted: readonly string[];
        };
    }>;
    /**
     * Is the working tree's content for these paths ALREADY on the base branch — i.e. HEAD
     * is a base branch, `origin/<base>` contains HEAD (nothing unpushed), and none of the
     * named paths differs between HEAD, the working tree, and `origin/<base>`? The second
     * "shipped" signal for a change that reached the base branch WITHOUT this run's push
     * (another session's commit swept it, a later run pushed it, the user pushed).
     */
    onBaseBranch?(repo: string, paths: readonly string[]): Promise<boolean>;
}
/**
 * The reviewer port: OD-1, one review sub-run by a model that did not author the change.
 * `priorBlocking` is the latest round's blocking findings (so a re-review resolves those
 * instead of starting blank); `round` is 1-based. Both are optional — a host that has not
 * adopted rounds omits them and the reviewer behaves as a first pass.
 */
interface ReviewerPort {
    review(input: {
        repo: string;
        diff: string;
        evidence: string;
        authorModels: readonly string[];
        priorBlocking?: readonly string[];
        round?: number;
    }): Promise<ReviewVerdict | {
        refused: string;
    }>;
}
/**
 * What a run cell is keyed by. A CHAT's run is keyed by its chat id (a number — the
 * key every chat surface, run driver and the cross-chat {@link GlobalRunState} speak).
 * A run that is not a chat's — a canvas session's turn, hosted through
 * `startEngineRun` — takes a string key (`canvas:<sessionId>`), so it shares the store's
 * single-flight claim, Stop, confirmation gate and live snapshot without being mistaken
 * for a chat.
 */
type RunKey = number | string;
/** The surfaces a run comes in through - a telemetry label. */
type RunEntryPoint = EntryPoint;
/** Streaming fn shape (matches BrainRuntime.stream). */
type BrainStreamFn = (opts: Omit<StreamChatOptions, 'transport'>, handlers?: StreamHandlers) => Promise<StreamChatResult>;
/** Persistence subset the loop needs (matches BrainPersistenceAdapter). */
interface BrainRunPersistence {
    sendMessages(chatId: RunKey, messages: Array<{
        role: string;
        content: string;
        metadata?: string;
        eventKey?: string;
    }>): Promise<BrainMessage[]>;
    /** Optional read-back: lets a late write ask whether the chat has moved on (`continueChat.ts`'s stopped answer). */
    getMessages?(chatId: RunKey, limit?: number): Promise<BrainMessage[]>;
}
/** Everything a single run needs, captured at start time (survives navigation). */
interface BrainRunRequest {
    /** Identity minted by the host for the execution and its durable evidence. */
    runId?: RunRef;
    /** The native host applies opening gates after it resolves the actual tool and workspace path. */
    hostEnforcesGovernance?: true;
    /** Host-scoped work assignments and evidence. */
    work?: RunWorkPort;
    resolvedSystemPrompt: string;
    /**
     * DATA the run's opening prompt is built from (`openingSections.ts`): the editor surface's
     * persona / project / editor context / composer switches / limbic text, and the host's
     * governance gates, workspace rules and grounding map. A host that sets this sends NO
     * prompt text for them; `resolvedSystemPrompt` then holds only what it alone says
     * (a sub-agent's role brief, an audit briefing). Absent ⇒ `resolvedSystemPrompt` is used as is.
     */
    opening?: BrainRunOpening;
    /**
     * The run's record of what it did and read (`@builderforce/agent-tools`
     * `run-knowledge`). A host that commits the run's code map at the end passes its own
     * so there is ONE record per run; omitted, the loop keeps one for the per-turn ledger.
     */
    knowledge?: RunKnowledgeLog;
    tools?: BrainToolSpec[];
    /** Stable catalog names with a different model-facing wire spelling. */
    wireToolNames?: readonly {
        name: string;
        wireName: string;
    }[];
    model?: string;
    /** Hard-pin a deliberate user-selected model. */
    modelStrict?: boolean;
    /** Explicit routing choice when no model is pinned. */
    routingMode?: 'auto' | 'byo_pool';
    /** Models the gateway should route AROUND for every call of this run (a hint, never a veto) — a reviewer sub-agent avoids the executor's model. */
    excludeModels?: readonly string[];
    /**
     * Make {@link excludeModels} BINDING for this run (a reviewer sub-agent): the gateway still only routes around them as a hint, so the
     * CLIENT enforces the rest where it chooses - a failover never lands on one, a client-chosen model that is one is dropped - and a turn
     * an excluded model served anyway is told to {@link onExcludedModelServed}.
     */
    excludeModelsBinding?: boolean;
    /** A turn was served by a model the binding exclusion names (the gateway routed onto it despite the hint): report it and tell the person. */
    onExcludedModelServed?: (model: string) => void;
    /**
     * Pick the next model to try when the current one has burned its whole stall budget
     * without emitting a single tool call — i.e. re-prompting it is spent and only a
     * DIFFERENT model can finish the request.
     *
     * The loop is deliberately surface-agnostic here: the host holds the cached
     * `/llm/v1/models` surface and answers with `nextFallbackModel(surface, tried)`, so
     * the ordering (own account + tool-calling pool first) lives in ONE shared function
     * rather than in each host. Return undefined — or omit the callback — to keep the
     * previous behaviour: stop and explain, instead of switching.
     *
     * `tried` holds every model already attempted this run, requested and resolved.
     */
    pickFallbackModel?: (tried: readonly string[]) => string | undefined;
    /**
     * Where the window-fit gate learns the window of the model a request is about to ask
     * for (`windowFit/`): the host's gateway catalog as `cloud` (`gatewayModelWindows`)
     * and its live local runtimes as `probes`. A failover onto a smaller cloud model is
     * packed for that model only when the catalog says how small it is. Omit and only the
     * shipped local catalog answers — a cloud move keeps the working budget.
     */
    windowSources?: RunWindowSources;
    /**
     * The host's on-device task port (PRD 42 · C2). The run's summaries — the compaction
     * fold and the hand-off note — ask it FIRST, whatever model the run is pinned to; on
     * `null` they run through `stream` as before. Omit and nothing changes.
     */
    onDeviceTasks?: OnDeviceTasks;
    /** `signal` is passed for a call the person's steer may interrupt (a foreground
     *  command); otherwise the host lends the call the run's own Stop. */
    runTool?: (name: string, args: unknown, signal?: AbortSignal) => Promise<unknown>;
    /**
     * The host's LIVE-CHILDREN port (the agent's `FinishPorts.liveChildren`): the block reason while sub-agents THIS run
     * started are still working, or null when none is. Bound, it holds every end of the run - the `finish` tool and a prose
     * answer alike - until their reports are in (`run/brainFinish.ts`). Unbound, the owner could end with children still
     * working, and each late report then woke it into a new run with no ask of its own (chats #60338, #61651).
     */
    liveChildren?: () => Promise<string | null>;
    /**
     * Pure predicate: true → pause the loop for an explicit user confirmation. Handed the run's
     * narrowed ship policy (PRD 48), so a host can treat a publish the policy allows as approved.
     */
    needsConfirm?: (req: {
        name: string;
        args: unknown;
        shipPolicy?: ShipPolicy;
    }) => boolean;
    /**
     * PRE-APPROVAL (`toolRequestPorts`): the model's calls of a turn, ALL of them, before any is approved or dispatched.
     * A spawn claims its writer here so a reviewer asked in the same batch waits for it however the approvals are answered.
     */
    onToolsRequested?: (calls: ReadonlyArray<{
        id?: string;
        name: string;
        args: Record<string, unknown>;
    }>) => void;
    /** A call the person declined at the approval prompt: it never runs, so what {@link onToolsRequested} claimed for it is settled. `id`: the model's `tool_call` id. */
    onToolAbandoned?: (call: {
        id?: string;
        name: string;
        args: Record<string, unknown>;
    }) => void;
    /** The call that dispatches next (its approval and gates passed): the tool that took its claim is matched by `id`. */
    onToolDispatching?: (call: {
        id: string;
        name: string;
        args: Record<string, unknown>;
    }) => void;
    /** The step's calls are over (ran or skipped, a Stop, a failed run): whatever {@link onToolsRequested} claimed for them and no running call took is settled. */
    onToolsSettled?: (calls: ReadonlyArray<{
        id: string;
        name: string;
    }>) => void;
    /**
     * Auto-answer resolver for the conversational `ask_user` tool — the counterpart to
     * {@link needsConfirm}, which only gates DISPATCHED tool calls. `ask_user` is terminal:
     * without this the run settles on the question and waits for a human click. When the
     * run is about to settle on a well-formed question AND this returns a non-null string,
     * the run treats the string as the user's answer: it persists the question as
     * narration, appends the answer as the next USER turn, and CONTINUES. Return null (or
     * omit) to let the question settle and render the card exactly as when Auto is off.
     * Hosts in Auto mode pass the shared gate's `answerQuestion`, which reads the same
     * live ref as `needsConfirm`, so a mid-run toggle is honoured.
     */
    answerQuestion?: (question: AskUserPayload) => string | null;
    /**
     * PRD 45 §4.4 — the deterministic ship-gate ports. EVERY gate is inert unless its
     * port is bound: the web Brain and the parity harness bind none and are unchanged.
     */
    verifier?: VerifierPort;
    git?: GitPort;
    reviewer?: ReviewerPort;
    /**
     * The host calls this when the GLOBAL model or run-mode setting changes mid-chat — the
     * settings are host-level, so the change is a global event attributed to whichever chat
     * is active when it happens. The run records it on the chat's config log (and the run
     * trace). Optional: unbound, the feature is inert and hosts that have not adopted it are
     * unchanged — exactly like the `verifier`/`git`/`reviewer` ports above.
     */
    configChange?: (change: {
        kind: 'model' | 'runMode';
        from?: string;
        to: string;
    }) => void;
    /** The evidence policy the ship gates enforce — policy is data (PRD 45 §4.3). Defaults to DEFAULT_EVIDENCE_POLICY. */
    evidencePolicy?: EvidencePolicy;
    stream: BrainStreamFn;
    /**
     * `max_tokens` for this run's completions — the composer's Effort level (see
     * `effort.ts`). Absent keeps `streamChatCompletion`'s 4096 default.
     */
    maxTokens?: number;
    /**
     * Vendor-neutral reasoning intent for this run (the composer's Thinking toggle,
     * at the Effort level's intensity). Absent ⇒ no `reasoning` key on the wire.
     * Applies to the MODEL-FACING turns only — the internal transcript summarizer
     * is a mechanical compaction, never a "think harder" job.
     */
    reasoning?: ReasoningIntent;
    persistence: BrainRunPersistence;
    onActivity?: (chatId: number) => void;
    /** Seed the rich transcript from prior persisted history (first turn only). */
    seed?: ChatCompletionMessage[];
    /**
     * What earlier turns of this chat already READ and DID, as a system-prompt block
     * (`priorResearch.ts`) — the counterpart to {@link seed}, which cannot carry tool
     * results (an orphaned tool message 400s strict vendors). Applied only when the run
     * seeds its transcript from history; a transcript still in memory already holds the
     * real tool rows. Without it a "continue" after a reload started its research over.
     */
    priorResearch?: string | null;
    /** The user turn that triggered this run, appended to the transcript. */
    userTurn?: string | ContentPart[];
    /**
     * Set ONLY by the auto-continuation (`continueChat`) on the continuation run's request: this
     * run continues the previous one on the chat's own direction, no person's words. `startRun`'s
     * settle records the no-progress guard from the run's own evidence (a file changed or a check
     * passed) BEFORE it decides the next continuation, so the streak can never lag a run behind
     * (chat #80006: 24 empty-ask continuations, nothing closed). A person's turn never carries it.
     */
    continuationProgress?: boolean;
    /** The persisted message id behind each {@link seed} entry, in order (`transcriptSeedOf`). */
    seedIds?: number[];
    /**
     * The persisted ids (of {@link seedIds} and {@link userTurnMessageId}) of user rows the PERSON did not write — the
     * editor's Resume continuation (`injectedTurn.ts`). `startRun` never marks them person turns, so they cannot set the
     * publish hold or become one of the chat's asks. Absent ⇒ every user row is the person's.
     */
    injectedTurnIds?: number[];
    /** The persisted message id of {@link userTurn}. With {@link seedIds} it lets a fold
     *  record which persisted messages its note covers (`runFoldMarker.ts`). */
    userTurnMessageId?: number;
    /**
     * The chat's project. Enables the post-run "a code change is always tied to a
     * ticket" backstop: when an IDE run changed code but never recorded a ticket, the
     * loop mints one via `builtin_tickets_from_delta` for THIS project, linked to the
     * chat. Omit (or null) for a non-project chat / the web Brain (which has no file
     * tools, so the backstop never fires there anyway).
     */
    projectId?: number | null;
    /**
     * Project-Evermind memory hooks (bound to the active chat's project by the
     * host). When present, the loop recalls learned memories before answering,
     * injects them into the system prompt, and records recall/learn/reconcile
     * steps into the trace so the chat SHOWS the project memory being used. Omit
     * for a non-project chat (nothing memory-related happens).
     */
    evermind?: EvermindRunHooks;
    /**
     * Optional per-turn system-prompt augmentation — the LIMBIC parity seam.
     *
     * Called once at loop start (alongside Evermind recall) with the latest user
     * text; a non-empty return is appended to the system prompt with a leading
     * `\n\n`. This lets a host inject a per-turn dynamic block (e.g. a limbic /
     * affective state fetched from the gateway) that the synchronous
     * `resolvedSystemPrompt` resolver cannot produce. Best-effort: a throw is
     * swallowed and the turn proceeds without the augmentation, exactly like a
     * failed Evermind recall.
     */
    augmentSystemPrompt?: (userText: string) => Promise<string | undefined>;
    /**
     * Terms the host adds to the Evermind recall query (PRD 35 E2): the focus files the
     * request names and their top headings, from the host's context pack. Recall then
     * searches with the request PLUS the code it is about, never the bare sentence.
     * Awaited once before the first turn; a throw or an empty string recalls as before.
     */
    recallHint?: () => Promise<string | undefined>;
    /**
     * The host's per-run TASK CONTEXT (PRD 35 E2 — its context pack). Unlike
     * {@link augmentSystemPrompt}, it ALWAYS rides the volatile per-turn block after the
     * history (never the cached system prefix), whatever `b1_stable_prefix` says: it is
     * large and changes every run. Awaited once before the first turn; best-effort.
     */
    turnContext?: () => Promise<string | undefined>;
    /**
     * Files the host already SERVED the model whole in {@link turnContext} (the pack's
     * inlined focus files). Recorded as reads in the run's read coverage, so a `read_file`
     * of one is an exact repeat / covered window, not a second read. Best-effort.
     */
    servedReads?: () => Promise<readonly ServedRead[] | undefined>;
    /**
     * Whether a workspace-relative directory holds a package.json — lets a `hand_off` stage a
     * task that consumes another task's package after it (`handOffParallelism.ts`). Node-only by
     * nature, so it is the HOST's: brain-embedded ships in browser bundles and never touches the
     * filesystem itself. Absent ⇒ a task's package is its deepest common parent directory.
     */
    isPackageDir?: PackageDirProbe;
    /**
     * The host's deterministic-first PREFETCH port (`@builderforce/prefetch`): its action
     * registry, one executor per action and the gate's ports. Consulted once before the
     * first turn (`prefetchGate.ts`), ahead of the memory-first answer and outside its
     * replay gate: an ANSWER action settles the run with no model call ("where is X
     * defined?" from the symbol index); PREFETCH actions add their output to the volatile
     * per-turn block. Absent ⇒ the run proceeds as before.
     */
    prefetch?: PrefetchPort;
    /**
     * Record a model call the run AVOIDED — a PreFetch ANSWER — beside the host's usage
     * ledger (the device ledger's `deterministic` saving, priced at `model` for a median
     * turn). Omit and nothing is recorded. Best-effort.
     */
    recordAvoidedCall?: (call: AvoidedRunCall) => Promise<unknown> | void;
    /**
     * The host's MODEL PREFLIGHT (PRD 35 E7): its BYO health check, awaited once before
     * the first turn. Unresolved accounts are seeded into the run's BYO banner state and
     * recorded as `model.preflight`, so the user hears it before any work. Best-effort.
     */
    modelPreflight?: () => Promise<ModelPreflightResult | undefined>;
    /**
     * The conversation's MODE (migration 0409) — whether this run is a CONVERSATION
     * (`chat`: read, reason, answer) or an EXECUTION (`work`: create + staff + link the
     * ticket, then dispatch an agent to run it). Decides which directive is folded into
     * the system prompt; see `chatMode.ts`.
     *
     * Optional, and absent means `work`: hosts that predate the mode (the VS Code
     * webview, any embed) keep the always-execute behaviour they shipped with rather
     * than silently losing their ticket lineage.
     */
    chatMode?: ChatMode;
    /**
     * The agents INVITED INTO this chat, which is the platform's record of who the human
     * wants on this work. Folded into the WORK directive: naming them saves the model a
     * discovery call it had no reason to spend, and a non-empty roster inverts the
     * do-it-here ordering so the invited agents get dispatched rather than watched
     * (see `chatMode.ts`). Absent or empty leaves the prior behaviour exactly as it was —
     * a host that does not know the roster must not accidentally assert there is none, so
     * an UNRESOLVED roster and an EMPTY one are both simply "nobody named here".
     */
    chatRoster?: readonly ChatRosterAgent[];
    /**
     * Report a settled code-changing run's outcome to learned routing (the host POSTs it
     * to `/llm/v1/run-outcome`). Omit and nothing is reported. Best-effort: a rejection is
     * swallowed and never affects the run.
     */
    reportOutcome?: (outcome: BrainRunOutcome) => Promise<unknown>;
    /**
     * Told the uniform §8.2 record (PRD 35) of a run that made no coder grade, once, when a run ends: the entry point, the counts,
     * `routingSignal: false` (the door records it and routing never learns from it). The host posts it to the same door. It is its own port so
     * that {@link reportOutcome} keeps doing exactly what it always has: the same runs, the same `source`, the same fields. A run
     * with a grade reports through `reportOutcome` alone, the §8.2 telemetry riding on it as optional fields. One report per run.
     */
    reportRunRecord?: (record: RunOutcomeRequest) => Promise<unknown>;
    /**
     * The host's STOP HOOK (`stopHooks.ts`) — asked each time the run is about to end; a
     * returned instruction holds it for another turn (bounded per run). The VS Code host
     * feeds it from the workspace's committed `.builderforce/hooks.json`. Omit for none. The WORKSPACE's hooks only: the
     * end-of-run code-health fix turn is {@link codeHealth}, never composed in here.
     */
    onStop?: RunStopHook;
    /**
     * The end-of-run CODE-HEALTH stop: the ONE route of the fix turn on every surface (the agent's finish policy asks it on
     * `finish` and on a prose end, `FinishPorts.codeHealth`). The host binds the measurement; the policy maps the run's written
     * paths, rounds spent and request onto its input. Omit for none (a sub-agent, a host without a measurement).
     */
    codeHealth?: FinishPorts['codeHealth'];
    /**
     * The SERVER chat this run's server-addressed work names (PRD 36) — the gateway's
     * `metadata.chatId`, the model's chatId, the ticket backstops' links, the prompt-cache
     * key. Omitted ⇒ the run's chat id IS a server chat (a host whose persistence is the
     * server: the web Brain, the canvas). `null` ⇒ the chat lives only on this machine
     * and is not bound: no chat id leaves it, and the chat-scoped backstops stand down.
     * A host with a local store always passes it, bound or not.
     */
    serverChatId?: number | null;
    /**
     * The local chat's stable client id (a uuid) — rides the gateway metadata for
     * diagnostics only (`clientChatId`); the server never resolves it to a chat.
     */
    clientChatId?: string;
    /**
     * This run has an OWNER — it is a sub-agent another run spawned (`runLineage.ts`).
     * Nothing about the loop changes: the run keeps its own key (its own transcript, Stop
     * and approval prompt) while everything it persists or asks the server about goes to
     * the root chat, attributed to the child. Absent for a top-level run.
     */
    lineage?: RunLineage;
    /** Internal owner wake hints. Status is resolved from the host's scoped ticket listing. */
    childWorkRefs?: readonly string[];
    /**
     * What the run does with finished work (PRD 48): the host's resolved policy — the run's
     * project's ship policy, a project setting read from the API. Absent ⇒
     * `DEFAULT_SHIP_POLICY`. The preamble narrows it further: a sub-agent (`lineage`) ships
     * nothing, and a chat's publish hold leaves the change uncommitted.
     */
    shipPolicy?: ShipPolicy;
    /**
     * The model each working phase asks for when the run holds no model of its own
     * (`@builderforce/run-policy` `phaseModels`): the host's stage models instead of one
     * model pinned to the whole run. `review` (legacy: `verify`) also overrides a pin, as
     * the model that reviews the run's change.
     */
    phaseModels?: RunStageModels;
    /**
     * Route this run's pipeline (`runStore/pipelineRoute.ts`): decided ONCE, before turn
     * 1 — `quick` starts in `code` on {@link RunPipelineSettings.quickModel} with no plan
     * phase and no verify stage; `full` is the plan → code → verify pipeline. Absent ⇒
     * the run is not routed (every run takes the full pipeline, nothing is recorded).
     */
    pipeline?: RunPipelineSettings;
    /**
     * The run's spend cap in USD (`runStore/runSpendBudget.ts`): checked before every turn
     * against what the run's calls cost so far; the run stops with a contained outcome at
     * the cap and the model is warned at 80%. Absent or 0 = no cap.
     */
    maxRunBudgetUsd?: number;
    /**
     * The surface the run came in through - the label its uniform outcome row carries. Telemetry only:
     * nothing branches on it. Required: a missing label must fail the caller, never become `'web'`.
     */
    entryPoint: RunEntryPoint;
    /**
     * Extra delivery rungs the SURFACE owes (PRD 51): appended to `brainDeliveryLedger`'s own after the shared stop-hook and gates, walked by the
     * same stall ladder. The canvas's build / mutation / executive / shortfall rungs ride here as DATA (`canvasDeliveryRungs.ts`); a host that
     * sets none walks exactly the shared rungs. `sticky` ids are offered once per turn, whichever model answers.
     */
    deliveryRungs?: BrainDeliveryRungs;
    /**
     * Called ONCE after the shared settle with how the run ended (`run/afterSettle.ts`), whether it answered, was stopped or failed. The canvas
     * stages or applies the turn's board changes here. A throw is traced and swallowed: the port can never change the run's own outcome.
     */
    afterSettle?: (settled: BrainRunSettled) => void | Promise<void>;
    /**
     * Told once, at run end, how the run ended and under which run id its calls were
     * recorded (`runEndOutcome.ts`) — the host stores it beside its usage ledger for the
     * pipeline route report. Also told, on the chat's NEXT request, whether a PreFetch
     * decision made in the run was accepted (`gateAccepted`, the report's gate accuracy).
     * Omit and nothing is reported. Best-effort.
     */
    recordRunOutcome?: (end: RunOutcomeReport) => Promise<unknown> | void;
}
/** The rungs a surface adds to the shared delivery ladder, as data. */
interface BrainDeliveryRungs {
    /** The surface's rungs for this would-be final turn (pure over the turn's facts). */
    rungs(turn: DeliveryTurn): readonly LadderRung[];
    /** Rung ids offered once per turn, whichever model answers. */
    sticky?: readonly string[];
}
/** How a run ended, as the `afterSettle` port reads it. */
interface BrainRunSettled {
    kind: 'finished' | 'paused' | 'yielded' | 'failed' | 'stopped';
    /** The settled answer (`finished`), or the question a paused run stopped on. Empty otherwise. */
    answer: string;
    /** The person pressed Stop. */
    aborted: boolean;
    /** What the shared settle threw, when it threw. */
    error?: unknown;
}
/** One report about a run's end (`outcome`) or its PreFetch decision (`gateAccepted`). */
interface RunOutcomeReport {
    runId: RunRef;
    outcome?: RunEndOutcome;
    /** The PreFetch decision this run made was accepted (the next request did not re-ask). */
    gateAccepted?: boolean;
}
/** A model call a PreFetch ANSWER stood in for (`recordAvoidedCall`). */
interface AvoidedRunCall {
    source: 'deterministic';
    /** The registry action that answered. */
    actionId: string;
    /** The run id used to group the model-usage ledger. */
    runId?: RunRef;
    /** The model the turn would have run on, when known. */
    model?: string;
    /** The median turn's tokens the avoided call is estimated at (`MEDIAN_TURN_TOKENS`). */
    promptTokens: number;
    completionTokens: number;
}
/** How a run ended. */
type RunEndOutcome = 'succeeded' | 'failed' | 'stopped' | 'budget-contained';
/**
 * The host's per-stage models — absent stage ⇒ the gateway orders by role. `review` is the
 * model that judges the run's diff (the run's verify PHASE, `runStore/pipelineRoute.ts`);
 * `verify` is that phase's legacy name and only applies when no `review` model is set.
 */
type RunStageModels = Partial<Record<'plan' | 'code' | 'review' | 'verify', string>>;
/** How a host wants its runs routed between the full pipeline and a quick pass. */
interface RunPipelineSettings {
    /** `auto` routes on the score; `always` keeps every run on the full pipeline. */
    routing: 'auto' | 'always';
    /** P(full) at or above which a run takes the full pipeline. Default 0.5. */
    threshold?: number;
    /** The model a quick run codes on. Absent ⇒ the code model, else the gateway's order. */
    quickModel?: string;
}

/**
 * The words a person said that are not SAVED yet - kept on the device so a reload before the save lands (a slow
 * network, a closed tab, a timeout) does not lose them. Written when the words are first queued for a run
 * (`runSteering.ts`, AFTER they are in the inbox - a storage failure never costs a steer), cleared the moment they are
 * saved (the run's `persistSteer`, a continuation's save) or ended (every Stop), and replayed when the chat is next
 * opened (`useChatTranscript`) or the app starts (`BrainProvider`): saved under the key they were queued with, so a
 * save that did land is the same row, never a second.
 *
 * WHOSE words. The journal belongs to one signed-in person in one workspace: its key carries both
 * (`bf:pendingWords:<tenant>:<user>:<chatId>`), a host names them (`setPendingWordsOwner`), and signing out removes
 * the lot (`clearPendingWords`). With no owner there is no journal - the words are still kept in memory for the
 * session. An entry also expires (`TTL_MS`) and a chat holds at most `PER_CHAT_CAP`: a device is not an archive.
 *
 * WHICH SESSION. A second tab of the same person must not answer the first tab's words: an entry is replayed only
 * when the page load that wrote it is provably gone. Every page load holds a Web Lock named for itself for as long
 * as it lives (`navigator.locks`); another load replays an entry only if no one holds that lock. Where Web Locks
 * do not exist the load writes a heartbeat instead, and an entry whose heartbeat has gone quiet is dead.
 *
 * READ OR NOT. Words the model has already drained (`markPendingWordsRead`, by the run) were read by the run that
 * lost the page: replayed, they are saved as the mid-turn rows they were (`steerMetadata`) and do not prompt a second
 * answer. Words never drained replay as an ordinary pending user turn.
 *
 * Text only: a file the words carried was uploaded under its own key already. Every storage access is guarded - a
 * private window or a blocked profile simply has no journal - and nothing here throws.
 */

/**
 * Name whose words these are (null: signed out, no journal). Hosts call it as the signed-in identity changes. The moment
 * a person is known the app has started for them: every chat they left words in is replayed, not only the one opened.
 */
declare function setPendingWordsOwner(who: {
    tenant: string | number;
    user: string | number;
} | null): void;
/** The persistence the app-start replay saves through (null: the provider unmounted). Replays at once if the owner is known. */
declare function registerPendingWordsReplay(persistence: Pick<BrainRunPersistence, 'sendMessages'> | null): void;
/** Journal the words. Returns whether they are on the device: false means a reload before the save lands loses them. */
declare function rememberPendingWords(chatId: number | string, eventKey: string, text: string, savedTo?: number): boolean;
/** The words with these keys were saved, or ended (a Stop): they are no longer the device's to keep. */
declare function forgetPendingWords(chatId: number | string, eventKeys: ReadonlyArray<string | undefined>): void;
/** The model drained these (it has read them): if the page is lost now, they replay as what they became. */
declare function markPendingWordsRead(chatId: number | string, eventKeys: ReadonlyArray<string | undefined>): void;
/** Sign-out: nothing a person said stays on a device they have left (every owner's journal, and the heartbeats). */
declare function clearPendingWords(): void;
/**
 * Save the words a DEAD page load left unsaved, under the keys they were queued with (idempotent), then forget them.
 * Bounded; never rejects. One replay per chat at a time (a second asker shares it). Returns how many were saved.
 */
declare function replayPendingWords(chatId: number, persistence: Pick<BrainRunPersistence, 'sendMessages'>): Promise<number>;
/** The app started: replay every chat this person left words in, not only the one that happens to be opened. */
declare function replayAllPendingWords(persistence: Pick<BrainRunPersistence, 'sendMessages'>): Promise<number>;

export { ASK_USER_TOOL_SPEC as $, type EvermindRunHooks as A, type BrainRunPersistence as B, type ChildReportLike as C, type DetectedLanguage as D, type Effort as E, type BrainToolSpec as F, type ChatMode as G, type BrainRunOpening as H, type RunWindowSources as I, type JsonTaskOptions as J, type ReasoningIntent as K, type LocalFirstAccount as L, type ChatRosterAgent as M, type ContentPart as N, type OnDeviceTasks as O, type ProjectMemoryRequest as P, type GitPort as Q, ReadCoverage as R, type ShipHold as S, type TranslateOptions as T, type TicketToolVocabulary as U, type ShipPolicy as V, type WorkflowSummary as W, type BrainPersonaChoice as X, type ModelRole as Y, AGENT_POOL_PATHS as Z, ASK_USER_TOOL as _, type ChatCompletionMessage as a, type RunLineage as a$, AUTONOMY_DIRECTIVE as a0, type ActiveProject as a1, type AnswerOriginCost as a2, type AskUserMessageLike as a3, type AskUserOption as a4, type AskUserPayload as a5, type AskUserToolSpec as a6, type AssembledToolCall as a7, type AvoidedRunCall as a8, BRAIN_AGENT_ASSIGNMENTS_PATH as a9, MODALITY_PERSONAS as aA, type MemoryAnswerOptions as aB, type MemoryFirstAnswer as aC, type MemorySurface as aD, type ModalityPersona as aE, type ModelFallbackSurface as aF, type ModelPreflightResult as aG, type ModelWindowSources as aH, NEW_CHAT_MODE as aI, NO_HANDOFF_DIRECTIVE as aJ, type OnDeviceEngine as aK, type OnDeviceTaskEvent as aL, PERSONA_MODALITY_IDS as aM, PROJECT_MEMORY_DIRECTIVE as aN, type PendingAskUser as aO, type PersonaModalityId as aP, type PoolAgent as aQ, type PoolRegisteredAgentRow as aR, type PoolRequest as aS, type PoolWorkforceAgentRow as aT, type PrefetchResult as aU, RESTING_CHAT_MODE as aV, REVISIT_HARD_AT as aW, REVISIT_NUDGE_AT as aX, type ReadVisit as aY, type ReasoningLevel as aZ, type ReviewerPort as a_, type BrainDeliveryRungs as aa, type BrainPersonaAgent as ab, type BrainRunOutcome as ac, type BrainRunSettled as ad, CHAT_MODES as ae, CHAT_MODE_ICON as af, CODE_NAVIGATION_DIRECTIVE as ag, type CachedRead as ah, type ChatWorkDirectiveOptions as ai, type CompletionMetadata as aj, DEFAULT_AGENT_MODEL_SENTINEL as ak, DEFAULT_PERSONA as al, DISCOVERY_DIRECTIVE as am, DISPATCH_STRATEGY_DIRECTIVE as an, type EditorContext as ao, type EffortProfile as ap, FAILURE_HARD_AT as aq, FAILURE_NUDGE_AT as ar, FILE_DELIVERY_RULE as as, FOLLOW_THROUGH_DIRECTIVE as at, FailureTally as au, type GitContext as av, type ImageUrlContentPart as aw, LOCAL_TICKET_CREATE_TOOL as ax, type LocalFirstAttemptSummary as ay, MAX_STOP_HOOK_ROUNDS as az, type RunKey as b, summarizeLocalFirstAttempt as b$, type RunOutcomeReport as b0, type RunPipelineSettings as b1, type RunStageModels as b2, type RunStopHook as b3, type RunStopInput as b4, SERVER_TICKET_CREATE_TOOL as b5, SERVER_TICKET_TOOLS as b6, SHELL_USE_DIRECTIVE as b7, SHIP_CLEANUP_DIRECTIVE as b8, SUBAGENT_OF_META_KEY as b9, isEffort as bA, isTicketWriteTool as bB, loadAgentPoolVia as bC, loadBrainPersonaAgentsVia as bD, localFallbackTrace as bE, modalityPersonaChoice as bF, nextFallbackModel as bG, normalizeChatMode as bH, parseAskUser as bI, parseSubagentOrigin as bJ, personaAgentOf as bK, personaModalityOf as bL, personaModel as bM, personaOverlay as bN, personaSystemPrompt as bO, poolAgentsFrom as bP, projectMemoryHooks as bQ, reasoningForRun as bR, repeatedFailureAdvisory as bS, resolveContextWindow as bT, revisitAdvisory as bU, savedChatOf as bV, selectPendingAskUser as bW, serializeAskUser as bX, setPendingWordsOwner as bY, streamChatCompletion as bZ, stripAskUser as b_, type ServedOption as ba, type ServedRead as bb, type SubagentOrigin as bc, type TextContentPart as bd, type UpstreamTurnEvidence as be, type VerifierPort as bf, WORKSPACE_MAP_INTRO as bg, activeProjectDirective as bh, agentPersonaChoice as bi, agentPersonaPrompt as bj, askStopHook as bk, askUserAnchorId as bl, askUserBlock as bm, brainPersonaAgents as bn, chatConversationDirective as bo, chatModeDirective as bp, chatRosterFromParticipants as bq, chatWorkDirective as br, clearPendingWords as bs, coerceAskUserPayload as bt, contextWindowOf as bu, editorContextDirective as bv, effortProfile as bw, failureReason as bx, ideSystemPromptBase as by, isChatMode as bz, type BrainRunRequest as c, ticketToolVocabulary as c0, withAdvisory as c1, withWorkspaceMap as c2, forgetPendingWords as c3, markPendingWordsRead as c4, registerPendingWordsReplay as c5, rememberPendingWords as c6, replayAllPendingWords as c7, replayPendingWords as c8, type BrainTransport as d, type BrainStreamFn as e, type RunEndOutcome as f, type CompletionUsage as g, type RunPolicyEvent as h, type RunPolicyOutcome as i, type StreamChatOptions as j, type StreamHandlers as k, type StreamChatResult as l, type LocalFirstAttemptRecord as m, type LocalFirstAttempt as n, type LocalFirstWorkload as o, type ShipMode as p, type ShipPolicySource as q, type ByoOrderQuery as r, type LocalFirstAccounts as s, type OnDeviceTaskKind as t, type SummarizeOptions as u, type RewriteOptions as v, type WriteOptions as w, type OnDeviceObserver as x, type ServedBy as y, type JsonSchema as z };
