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

import type { FileErrorCode, ScanResult } from "@builderforce/code/scan";
import type { SymbolKind } from "@builderforce/code/parse";
import type { ModelRole } from "./modelRoles.js";
import type { ShellFailureCode, ShellJobStart, ShellJobStatus, ShellRunOptions } from "./shell-job-types.js";
export type { ShellFailureCode, ShellJobStart, ShellJobStatus, ShellRunOptions } from "./shell-job-types.js";
import type { LocalResearchCapability } from "./research-capability.js";
export type { LocalResearchCapability, LocalResearchMessage, ResearchFileFingerprint, ResearchAnswerStore } from "./research-capability.js";
import type { DossierCapability, VisualizerViewCapability } from "./knowledge/dossier/capability.js";
export type { DossierCapability, VisualizerViewCapability, ViewDrawn } from "./knowledge/dossier/capability.js";

/**
 * The set of capabilities a tool can require / a surface can provide. Adding a new
 * capability here is the ONLY place a new class of tool↔surface gating is declared
 * (Open/Closed: register a tool against an existing capability without editing any
 * dispatch switch).
 */
export type Capability =
  /** An injected, session-scoped browser tab port. */
  | "browser"
  /** List + read the working tree. */
  | "repo.read"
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
  /** Compare caller-supplied source snapshots without filesystem access. */
  | "source.compare"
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
  /** Accept a batch of independent children. A shared writable checkout must
   *  serialize blocking children. Concurrent writers need isolated scopes and
   *  serialized commits. */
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
// (Intentionally empty: capability service shapes live with their owners; the
//  provider bag below keys them by capability name.)

/** List/read/search the working tree. Backed by git-over-HTTP (cloud) or disk (Node). */
export interface RepoReadCapability {
  /** List working-tree files. `subdir` scopes to a folder; `glob` filters by name
   *  (e.g. `ROADMAP.md`, `**\/*.test.ts`) — case-insensitive, and a slash-free glob
   *  matches the basename at any depth. A `glob` also bypasses the big-repo directory
   *  summary so a matched file is always returned in full. */
  listFiles(subdir?: string, glob?: string, opts?: RepoListOptions): Promise<RepoListResult>;
  readFile(path: string): Promise<RepoReadResult>;
  /** Read a registered scan dependency that exceeds the ordinary tool result limit. */
  readAnalysisInput?(path: string): Promise<RepoReadResult>;
  /** Search the tree for `query`. Pass `scope` (a repo-relative subdirectory) to
   *  restrict the search — essential on a large monorepo where an unscoped walk can
   *  be truncated before it reaches the relevant subtree. `opts.signal` stops this one
   *  search (a caller's deadline or the run's Stop): a surface that spawns a searcher
   *  kills it. */
  searchCode(query: string, scope?: string, opts?: { signal?: AbortSignal }): Promise<RepoSearchResult>;
}

/** Look up where symbols are DEFINED (capability `repo.symbols`). The surface owns the
 *  index — how it is built, kept fresh and persisted; the tool only asks it. */
export interface RepoSymbolsCapability {
  /** Definitions whose name matches `query` (case-insensitive; exact matches first).
   *  `scope` narrows to a repo-relative subdirectory, `kind` to one {@link SymbolKind}. */
  find(query: string, opts?: { scope?: string; kind?: SymbolKind; limit?: number; staleOk?: boolean }): Promise<SymbolFindResult>;
}

/** Semantic code search and repo mapping (capability `repo.semantic`). Powered by a local
 *  embeddings index — the surface owns the index and its persistence; the tool only asks it.
 *  Distinct from `repo.search` because it answers questions phrased in words by meaning. */
export interface RepoSemanticCapability {
  /** Search code by MEANING, not exact substring. Returns whole functions/classes ranked
   *  by identifier-aware keyword match plus local embeddings. */
  search(query: string, opts?: { scope?: string; limit?: number }): Promise<SemanticSearchResult>;
  /** Get the repository's shape: files ordered by how much the rest of the code depends on
   *  them, each with its most-referenced definitions. */
  repoMap(opts?: { focus?: string[]; maxTokens?: number; query?: string }): Promise<RepoMapResult>;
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
export interface RepoWriteCapability {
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
export interface WebCapability {
  fetch(url: string): Promise<WebFetchResult>;
  search?(query: string): Promise<WebSearchResult>;
}

/** Run a real shell command. Present only on surfaces with a true process (the
 *  cloud Container, on-prem Node) — never on the bare Worker/DO. */
export interface ShellCapability {
  run(command: string, opts?: ShellRunOptions): Promise<ShellResult>;
  /** A host can apply its configured approval or allowlist policy before a command is launched. */
  authorize?(command: string, options: ShellRunOptions): Promise<{ allowed: boolean; reason?: string }>;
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
  poll?(id: string, opts?: { waitMs?: number; signal?: AbortSignal }): Promise<ShellJobStatus>;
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
export interface ShellGit {
  /** Bring `origin/<tracked branch>` and `origin/<base>` up to date in the clone. `baseBranch` names the base; absent ⇒ the run's. */
  sync(opts?: { baseBranch?: string }): Promise<{ ok: boolean; error?: string; baseBranch?: string }>;
  /** Push the clone's checked-out run branch. `force` is a lease-guarded rewrite (undo / redo). */
  publish(opts: { force: boolean }): Promise<{ ok: boolean; error?: string; output?: string }>;
}

/** Static, shell-free validation of written config files. */
export interface StaticCheckCapability {
  verify(): Promise<StaticCheckResult>;
}

/** Human-in-the-loop. Returns a marker the engine uses to PAUSE the run; the answer
 *  arrives on resume, so this never blocks the loop in-process on the cloud. */
export interface HumanCapability {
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
export interface PrdWriteCapability {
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
export interface SkillAuthoringCapability {
  /** Draft a skill for review. Re-using a slug revises that draft, never an
   *  approved skill — an approved procedure changes only through a human. */
  propose(input: SkillProposal): Promise<SkillProposalResult>;
  /** The skills already available to this run (approved) or awaiting review, so a
   *  run can revise its own draft rather than proposing a near-duplicate. */
  list(): Promise<SkillListResult>;
}

/** What an agent proposes as a skill. */
export interface SkillProposal {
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

export interface SkillProposalResult {
  ok: boolean;
  slug?: string;
  /** 'created' for a new draft, 'revised' when an existing draft was rewritten. */
  outcome?: "created" | "revised";
  error?: string;
}

export interface SkillListResult {
  ok: boolean;
  skills?: Array<{ slug: string; name: string; description: string; status: "draft" | "approved" | "rejected" }>;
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
export interface OrchestrationCapability {
  /** A blocking host with one writable tree must finish a child before starting the next. */
  readonly serialWorkstreams?: boolean;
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
export interface LiveChildControls {
  /** Until the named (or all live) children settle, or the timeout. */
  wait(handles: readonly string[], timeoutMs: number, signal?: AbortSignal): Promise<LiveWaitResult>;
  /** Put direction in front of a running child's next turn. */
  message(handle: string, text: string): Promise<{ ok: true } | { ok: false; error: string }>;
  /** Stop children by handle, or every live one. Returns the handles stopped. */
  stop(handles: readonly string[] | "all"): Promise<string[]>;
}

export interface LiveWaitResult {
  /** Reports collected by this wait (each reaches the owner only once). */
  reports: ChildReportLike[];
  /** Handles still running at the timeout. */
  running: string[];
  /** What the owner should know about this wait — that its reports arrive as messages
   *  instead, or that the person interrupted it. */
  note?: string;
}

/** A finished child, as its owner reads it. */
export interface ChildReportLike {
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
export interface SubagentRequest {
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

export interface SubagentResult {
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
  asAgent?: { ref: string; name: string };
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
export interface PrdUpdateResult {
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
export interface MemoryCapability {
  /** Store one durable fact under `key`. Re-using a key overwrites it. */
  remember(key: string, content: string, opts?: MemoryWriteOpts): Promise<MemoryRememberResult>;
  /** Return the entries most relevant to `query` (semantic where backed, else lexical),
   *  capped to `limit`. */
  recall(query: string, limit?: number): Promise<MemoryRecallResult>;
  /** Delete the entry stored under `key`. OPTIONAL — present iff the surface
   *  advertises `memory.forget` (see that capability's note). */
  forget?(key: string): Promise<MemoryForgetResult>;
}

export type WorkspaceMemoryMatch = {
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

export type WorkspaceMemorySearchOptions = { maxResults?: number; minScore?: number };
export type WorkspaceMemoryReadOptions = { from?: number; lines?: number };

export type WorkspaceMemorySearchResult = {
  results: WorkspaceMemoryMatch[];
  provider?: string;
  model?: string;
  fallback?: { from: string; reason?: string };
  citations?: "on" | "off" | "auto";
  mode?: string;
  disabled?: boolean;
  error?: string;
};

export type WorkspaceMemoryReadResult = {
  path: string;
  text: string;
  disabled?: boolean;
  error?: string;
};

/** Recall by path and line range from the run's configured workspace notes. */
export interface WorkspaceMemoryCapability {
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
export type MemoryScopeKind = "tenant" | "project" | "ticket" | "agent";

/** Write-side options for {@link MemoryCapability.remember}. */
export interface MemoryWriteOpts {
  tags?: string[];
  importance?: number;
  /** Visibility of this fact. Defaults to the run's own narrowest scope. */
  scope?: MemoryScopeKind;
  /** Forget automatically after this many days. Omit for a durable fact. */
  ttlDays?: number;
  /** Files the fact names (`contentHash` = the file's hash at write time, when known), so
   *  it joins the knowledge graph and goes stale when they change. Stored where the
   *  backing store anchors facts (project scope); ignored elsewhere. */
  fileAnchors?: Array<{ path: string; line?: number; contentHash?: string }>;
}

/** One recalled memory entry. `key`/`content` are the model-facing pair; the rest is
 *  PROVENANCE — where the belief came from, how wide it is, and when it lapses. */
export interface MemoryEntry {
  key: string;
  content: string;
  scope?: MemoryScopeKind;
  /** Free-form origin marker, e.g. `cloud-run`, `ide`, `brain`, `user`. */
  origin?: string;
  /** ISO-8601 expiry, when the entry carries a TTL. */
  expiresAt?: string | null;
  /**
   * MEM-02 (additive, optional): what the entry is. Absent = a remembered fact (every
   * surface that predates the knowledge arm); `knowledge` = a hit from the project's
   * knowledge index, ranked into the same list. `key` is then the graph node ref.
   */
  kind?: "fact" | "knowledge";
  /** Knowledge hits: where the hit came from — the root-relative source path, or the node ref when it has none. */
  source?: string;
  /** Knowledge hits: the revision the hit reflects — the commit its knowledge was read at when known (a stale root: its reviewed commit), else the index digest. */
  revision?: string;
  /** Knowledge hits: the knowledge root the hit belongs to. */
  root?: string;
  /** Knowledge hits: true when the root's review is behind the code it describes (treat as a lead, not a fact). */
  stale?: boolean;
}

/**
 * MEM-02: the knowledge arm's state for one recall. Absent when the recall had no
 * knowledge arm (no project scope, or a caller that does not wire one).
 *   ok          the index answered; its relevant hits are ranked into `entries`.
 *   empty       there is nothing indexed for the project (no root, or no candidate).
 *   stale       the index answered, and at least one RETURNED entry comes from a root whose
 *               review is behind its code (that entry carries `stale: true`).
 *   unavailable the index could not be read; `entries` holds the memory facts alone.
 */
export interface MemoryRecallKnowledgeState {
  state: "ok" | "empty" | "stale" | "unavailable";
  /** The token naming the knowledge version and the searched roots' revisions. */
  revision?: string;
  /** Why the state is not `ok`. */
  reason?: string;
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
export interface CoordinationCapability {
  /** Take a lease on `resource`. Fails (never throws) when another live holder has it. */
  claim(resource: string, opts?: { mode?: LeaseMode; reason?: string; ttlSeconds?: number }): Promise<LeaseClaimResult>;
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
export type LeaseMode = "exclusive" | "shared";

/** A surface's bag of capability services. A service is present iff the matching
 *  capability is in {@link capabilities}; the registry guarantees a tool's handler
 *  only runs when every required service is present, so handlers may assert them. */
export interface CapabilityProvider {
  /** Every capability this surface can physically back. */
  readonly capabilities: ReadonlySet<Capability>;
  readonly repoRead?: RepoReadCapability;
  readonly repoWrite?: RepoWriteCapability;
  readonly symbols?: RepoSymbolsCapability;
  readonly semantic?: RepoSemanticCapability;
  readonly research?: LocalResearchCapability;
  readonly shell?: ShellCapability;
  readonly staticCheck?: StaticCheckCapability;
  /** The host's tree parser for the source performance checks. Not a capability of its own: a host that cannot load one
   *  (the Worker, a browser) omits it, and those checks then answer `unmeasured` for the languages that need it. */
  readonly sourceTreeParse?: import("./treePerformance.js").SourceTreeParse;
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

// Surfaces declare their capability set EXPLICITLY (it is the source of truth for
// gating). A set is intentionally NOT auto-derived from which services are wired:
// e.g. the cloud Container wires a repo-read service but does NOT advertise
// `repo.search` (it greps via its shell), so the two must be decoupled.

// ── Result shapes (shared so both runtimes return identical tool output) ──────────

/** Why a workspace operation failed, the same on every host (`workspace.ts` re-exports it). */
export type WorkspaceErrorCode = FileErrorCode;

/** How a listing is taken. */
export interface RepoListOptions {
  /** Return EVERY matching file (no file-count cap). For a consumer that streams the list (the repo graph), never for a model-facing tool. A surface that cannot honour it still answers with its usual cap and `truncated: true`. */
  unbounded?: boolean;
}

export interface RepoListResult {
  ok: boolean;
  ref?: string;
  paths?: string[];
  truncated?: boolean;
  /** Set when a glob matched nothing — an incomplete walk must say so, never "no such file". */
  note?: string;
  error?: string;
  code?: WorkspaceErrorCode;
}
export interface RepoReadResult {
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
export type RepoSearchResult = ScanResult;
/** One definition a {@link RepoSymbolsCapability} found. */
export interface SymbolMatch {
  path: string;
  line: number;
  kind: SymbolKind;
  name: string;
  exported: boolean;
}
export interface SymbolFindResult {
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
export interface RepoWriteResult {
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
export interface RepoDeleteResult {
  ok: boolean;
  deleted?: boolean;
  branch?: string;
  commitUrl?: string | null;
  note?: string;
  code?: WorkspaceErrorCode | "error";
  error?: string;
}
export interface RepoEditResult {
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
  nearest?: { line: number; excerpt: string };
  /** On success: the 1-based line span of the first replacement (see `StringEditResult.region`). */
  region?: { startLine: number; endLine: number };
  /** On success: the edited lines plus context, numbered (see `StringEditResult.excerpt`). */
  excerpt?: string;
}

/** One semantic search hit — a function/class that matched the query by meaning. */
export interface SemanticSearchHit {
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

export interface SemanticSearchResult {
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

export interface CompressResult {
  ok: boolean;
  /** The compressed text, present only when ok is true. */
  text?: string;
  /** Model tokens before / after compression. */
  originalTokens?: number;
  keptTokens?: number;
  error?: string;
}

export interface RepoMapResult {
  ok: boolean;
  /** The map string, present only when ok is true. */
  map?: string;
  /** True when the index is still being built — the map may be incomplete. */
  indexing?: boolean;
  error?: string;
}

export interface ShellResult {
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
export interface WebFetchResult {
  ok: boolean;
  url?: string;
  status?: number;
  contentType?: string;
  content?: string;
  truncated?: boolean;
  error?: string;
}
export interface WebSearchResult {
  ok: boolean;
  query?: string;
  results?: Array<{ title?: string; url?: string; snippet?: string }>;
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
  research_request?: { id: string; status: 'crawling' | 'failed'; queued_urls: number } | null;
}
export interface StaticCheckResult {
  ok: boolean;
  ran: boolean;
  kind?: string;
  checked?: string[];
  skipped?: string[];
  errors?: Array<{ path: string; message: string }>;
  note?: string;
}
export interface HumanAskResult {
  /** True when the run must pause until a human answers (cloud surfaces). */
  paused: boolean;
  /** Opaque id the engine parks the run against. */
  approvalId?: string;
  /** Inline answer when the surface can resolve synchronously (e.g. standalone Node). */
  answer?: string | null;
  note?: string;
  error?: string;
}
export interface MemoryRememberResult {
  ok: boolean;
  key?: string;
  error?: string;
}
export interface MemoryRecallResult {
  ok: boolean;
  query?: string;
  entries?: MemoryEntry[];
  /** MEM-02 (additive, optional): the knowledge arm's state; absent when the recall had none. */
  knowledge?: MemoryRecallKnowledgeState;
  error?: string;
}
export interface MemoryForgetResult {
  ok: boolean;
  key?: string;
  /** False when no entry matched (benign — the fact is gone either way). */
  deleted?: boolean;
  error?: string;
}

/** A live lease as the coordination capability reports it. */
export interface LeaseInfo {
  resource: string;
  mode: LeaseMode;
  /** Display name of the agent holding it. */
  holder: string;
  /** True when THIS run is the holder. */
  mine: boolean;
  reason?: string | null;
  expiresAt?: string | null;
}
export interface LeaseClaimResult {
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
export interface LeaseReleaseResult {
  ok: boolean;
  resource?: string;
  released?: boolean;
  error?: string;
}
export interface LeaseListResult {
  ok: boolean;
  leases?: LeaseInfo[];
  error?: string;
}
export interface WorkspaceNoteResult {
  ok: boolean;
  key?: string;
  error?: string;
}
export interface WorkspaceReadResult {
  ok: boolean;
  notes?: Array<{ key: string; content: string; author: string; updatedAt: string; mine: boolean }>;
  error?: string;
}
