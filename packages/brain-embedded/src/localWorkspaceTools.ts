/**
 * The LOCAL WORKSPACE TOOLSET — the tools a surface has only because it is running
 * beside the user's files.
 *
 * ── WHY THIS EXISTS ──────────────────────────────────────────────────────────
 * The per-turn tool selector (`selectTools.ts`) trims a ~440-tool catalog to ~64 by
 * LEXICAL relevance against the turn's text, keeping (a) tools the system prompt
 * names and (b) tools this run has already called. Both of those are the right
 * instincts and both missed these tools:
 *
 *   - "tools the prompt names" is resolved by `toolNamesMentionedIn`, whose pattern
 *     matches only `builtin_*` / `mcp__*` identifiers. The IDE persona names
 *     `run_command`, `read_file`, `edit_file` and the rest in plain prose, so
 *     naming them pinned nothing at all.
 *   - "tools already called" cannot help a tool that has not been called YET.
 *
 * So on the turn where it mattered, `run_command` scored zero against "commit the
 * change and push to main" — no shared word stems — and was dropped from the 64.
 * The agent, whose own system prompt had just told it to "use run_command for git…
 * to commit, push, and open a PR", searched its tool list, could not find it, and
 * spent the rest of the run looking: 78 tool calls, 44 minutes, the same two files
 * read 14 and 13 times, and the commit never made. It reported, correctly, that the
 * tool it had been promised did not exist.
 *
 * These are not one domain among many that a query can be relevant to — they are
 * WHAT THIS SURFACE IS. Relevance must never decide whether the agent can touch the
 * workspace it is sitting in, so the run loop pins every one of them that the host
 * actually advertised. Nothing is pinned that the host did not offer: on the web
 * Brain this set matches no advertised tool and the selection is unchanged.
 *
 * Framework-free (plain Sets and predicates) so it is safe in every bundle.
 */

import { CODE_CHANGE_TOOLS as AGENT_CODE_CHANGE_TOOLS, canChangeCode } from '@builderforce/agent-run';
import { WORKSPACE_CODE_WRITE_TOOLS, WORKSPACE_INSPECTION_TOOLS } from '@builderforce/agent-tools';
import { REPO_PUBLISH_TOOLS } from '@builderforce/agent-tools/run-guards';

/**
 * Every local workspace tool, by the name the host advertises. The run loop pins the
 * intersection of this set with the run's own catalog — a host that adds a tool must
 * add it here to have it pinned, which is deliberate: this is a declaration of what
 * "working in the user's workspace" means, not a prefix match on whatever appears.
 */
export const LOCAL_WORKSPACE_TOOLS: ReadonlySet<string> = new Set([
  ...WORKSPACE_INSPECTION_TOOLS,
  // The semantic index (Builderforce Desktop). Pinned for the same reason and more so:
  // its whole purpose is the question phrased in words — "how do refunds reach the
  // ledger?" — which is exactly the turn whose text shares no stem with the tool name.
  // Inert where the host does not advertise them (desktop app not running, web Brain).
  'semantic_search',
  'repo_map',
  // The free-token readers (cost levers, WS-L): a long doc read compressed, and a question
  // answered by a LOCAL model over the files it names. "summarize the design notes" shares
  // no stem with either name, and they exist to be reached for BEFORE a paid read.
  // Inert where the host did not advertise them (no compressor / no local model).
  'read_compressed',
  'local_research',
  ...WORKSPACE_CODE_WRITE_TOOLS,
  'run_command',
  // A background command's companions (PRD 35 E6): a turn that started `npm test` in the
  // background and now asks "did it pass?" shares no stem with `command_status`.
  'command_status',
  'command_stop',
  // The git tools, read and publish alike. They belong here for exactly the reason the
  // file tools do: "commit the change and push to main" is not one domain among many a
  // query can be relevant to, it is the surface doing its job. The turn that produced
  // this set is the proof — `run_command` shared no stem with that request, missed the
  // relevance cut, and the agent spent the run unable to find the tool its own persona
  // had just told it to use. `git_status` before a commit, and `open_pull_request`
  // after one, are dropped by the same mechanism on a turn phrased "ship this".
  'git_status',
  'git_diff',
  'git_history',
  'git_sync_latest',
  'git_undo',
  'git_redo',
  'git_commit',
  'git_push',
  'open_pull_request',
  // Cleanup after a merge is the LAST step of shipping and the one most easily trimmed:
  // by the time the agent reaches it, the turn's text is about the change, not about
  // branches, so "cleanup" shares no stem with anything the user said. Unpinned, the
  // agent falls back to hand-rolled `run_command` git — which is exactly how
  // `git push origin --delete <branch>` → `remote ref does not exist` happened.
  'git_cleanup_merged',
  // Delegation to a sub-agent. It belongs here for the same reason and fails the same
  // way: a turn phrased "where does the auth middleware live?" shares no stem with
  // "delegate", so relevance drops the one tool that would answer it cheaply, and the
  // agent burns the turns delegation exists to save. Nothing is pinned that the host
  // did not advertise — the web Brain offers no `spawn_agent`, so this is inert there.
  'spawn_agent',
  // Its side-by-side twin — what a planner's `hand_off` fans out to; editor-only.
  'spawn_agents',
  // The owner's verbs for children running in the background (editor-only): a turn about
  // "check on Ada" or "tell a2 to stop" shares no stem with the tool names either.
  'wait_agents',
  'message_agent',
  'stop_agent',
]);

/**
 * Workspace tools whose success means the agent CHANGED code — the surface-specific
 * signal that a ticket must exist. Two surfaces have them: the VS Code (IDE) surface's
 * files on disk, and the Studio's project workspace (`canvas_*_build_file`, the build
 * vocabulary in `frontend/src/lib/canvasBuildTools.ts`). A chat with neither never trips
 * the ticket backstop. `run_command` is intentionally excluded: it usually runs tests /
 * build / lint, not a durable code change, so treating it as one would mint
 * spurious tickets.
 *
 * The Studio writers were missing until chat #129 measured the cost: the Studio changed
 * a site twice, nothing counted it as a code change, so no ticket was opened for it, the
 * change was never verified, and the two tickets the model filed by hand sat at
 * `in_review` (75%) with nothing in the loop that would ever move them.
 *
 * The names are the agent's ONE code-change set (`@builderforce/agent-run` `CODE_CHANGE_TOOLS`, which every surface's run policy
 * names so the planning phase ends on the same calls everywhere); this is that list as a set.
 */
export const CODE_CHANGE_TOOLS: ReadonlySet<string> = new Set(AGENT_CODE_CHANGE_TOOLS);

/**
 * The tool that reviews a change in the RUNNING preview (`canvas_inspect_preview`,
 * declared as `CANVAS_INSPECT_PREVIEW_TOOL` in `@builderforce/creation-canvas-contract`;
 * a frontend test pins the two spellings together). Only the Studio advertises it, so
 * its presence is how the run loop knows it is in the Studio — see `previewReview.ts`.
 */
export const PREVIEW_REVIEW_TOOL = 'canvas_inspect_preview';

/**
 * The Studio's workspace vocabulary: what that surface IS, pinned for the reason
 * {@link LOCAL_WORKSPACE_TOOLS} is. Measured (chat #129): with these left to relevance,
 * the agent spent calls on `builtin_tools_find` to rediscover `canvas_search_build_files`
 * and `builtin_tools_describe` to learn `canvas_read_build_file`'s arguments. Pinned only
 * where the review tool is advertised (see {@link studioToolsIn}), so the creation canvas,
 * which shares the `canvas_*` build tools, keeps its own relevance-driven selection.
 */
export const STUDIO_WORKSPACE_TOOLS: ReadonlySet<string> = new Set([
  'canvas_list_build_files',
  'canvas_read_build_file',
  'canvas_search_build_files',
  'canvas_write_build_file',
  'canvas_edit_build_file',
  'canvas_read_build_diagnostics',
  'canvas_read_preview_console',
  'canvas_list_build_file_history',
  'canvas_restore_build_file',
  // Install / build / type-check / test in the browser runtime: "does it build?" shares
  // no stem with the tool's name, the same miss that dropped `run_command` on the IDE.
  'canvas_run_build_command',
  PREVIEW_REVIEW_TOOL,
]);

/**
 * Local tools that can change ARBITRARY files — a shell command may run a codemod, a
 * formatter, `git checkout`, or nothing at all, and the call site cannot tell which.
 * The three git tools that REWRITE the working tree belong here for the same reason: a
 * merge of the base branch, an undo or a redo can change any file in the checkout, and
 * name none of them. Consumers that invalidate per-target state (see `readCoverage`)
 * must treat these as invalidating everything, because the honest answer to "what did
 * that touch?" is "unknown". `git_commit` / `git_push` / `open_pull_request` are NOT
 * here: they move work out of the tree without changing a byte a read would see.
 */
export const UNSCOPED_MUTATION_TOOLS: ReadonlySet<string> = new Set([
  'run_command',
  // The Studio's twin: the same shell, run in the browser runtime, whose changed files
  // are saved back to the workspace — so a cached `canvas_read_build_file` is as stale
  // after it as a `read_file` is after `run_command`.
  'canvas_run_build_command',
  'git_sync_latest',
  'git_undo',
  'git_redo',
  // Cleanup checks out the base branch and fast-forwards it, so every file in the
  // checkout can differ from what a read before it returned — the same reason the
  // three above are here.
  'git_cleanup_merged',
  // An agent team writes a manifest and the briefs under `agents/`, without naming them in its
  // arguments: a read of the manifest before it is stale after it, so it forgets every cached
  // answer. The Studio's twin is here for the same reason.
  'workspace_add_agent_team',
  'canvas_add_agent_team',
]);

/**
 * The PROJECT MEMORY tools an editor host offers beside the workspace tools — the
 * run's `memory_recall` / `memory_remember` twins against the shared project facts
 * store. Pinned for the same reason the workspace tools are: "recall what a prior run
 * learned before re-reading the codebase" shares no word stem with most requests, so
 * relevance alone drops exactly the tool that would have saved the re-read. Not part of
 * {@link LOCAL_WORKSPACE_TOOLS} because they touch no file and need no workspace (they
 * work in a chat with no folder open), so the read guards must not treat them as
 * workspace reads.
 */
export const PROJECT_MEMORY_TOOLS: ReadonlySet<string> = new Set(['recall_facts', 'remember_fact']);

/**
 * Local tools that publish work OUT of the checkout — they change no byte a file read
 * would see (which is why they are correctly absent from {@link UNSCOPED_MUTATION_TOOLS}),
 * but they do change what a PLATFORM read of branch and pull-request state returns.
 *
 * The distinction did not exist when `readCoverage` was written, and the comment above
 * still records the assumption it shipped with: "`git_commit` / `git_push` /
 * `open_pull_request` … move work out of the tree without changing a byte a read would
 * see." True of `read_file`; false of `tickets.pending_changes` and
 * `manager.stalled_tickets`, which answer "which ticket branches are ahead of base, and
 * which have a PR?" by reading exactly the state a push just changed. Without this set, a
 * run that surveyed the board, pushed thirty branches and surveyed again would be served
 * the PRE-PUSH answer from the read cache — a stale picture presented as current, which
 * is worse than the re-read it saved.
 *
 * The set itself is `REPO_PUBLISH_TOOLS` in `@builderforce/agent-tools/run-guards` (`shipPolicy.ts`),
 * the ONE list the ship-policy publish matcher reads too. It includes `git_cleanup_merged`:
 * cleanup deletes the merged branch locally and on origin, so the branch inventory a
 * platform read returns is different after it. It is ALSO an unscoped mutation (it checks
 * out and fast-forwards the base), and that set already clears everything — listing it
 * there states the second reason rather than relying on the first.
 *
 * So: does this local tool change repository state that a PLATFORM read observes
 * (branches ahead of base, open pull requests)?
 */
export function isRepoPublishTool(name: string): boolean {
  return REPO_PUBLISH_TOOLS.has(name);
}

/**
 * HOST reads whose answer is REPOSITORY STATE — branches, ahead/behind counts, merge
 * checks, PR state — rather than file bytes. `review_ticket_branches` (the VS Code
 * host's one-call branch review) is the one today: read-only, and 21–31s a call, so an
 * identical repeat inside one run is worth answering from the read cache.
 *
 * It was kept OUT of the read-dedupe because nothing said which mutations stale it: a
 * cached review that survived a `git_push` would present the pre-push branch picture as
 * current. Naming the class here is what lets `ReadCoverage.invalidate` forget these on
 * exactly the calls that move repository state — every {@link REPO_PUBLISH_TOOLS} entry,
 * every {@link UNSCOPED_MUTATION_TOOLS} entry (sync, undo/redo, a non-read-only shell
 * command), and any platform call (a PR merge, a ticket update — the review composes the
 * ticket list) — and keep them across a file edit, `git_status` or `git_diff`, which
 * change no branch.
 */
export const REPO_STATE_READ_TOOLS: ReadonlySet<string> = new Set(['review_ticket_branches']);

/** Is this a host read of repository state? See {@link REPO_STATE_READ_TOOLS}. */
export function isRepoStateReadTool(name: string): boolean {
  return REPO_STATE_READ_TOOLS.has(name);
}

export function isLocalWorkspaceTool(name: string): boolean {
  return LOCAL_WORKSPACE_TOOLS.has(name);
}

export function isProjectMemoryTool(name: string): boolean {
  return PROJECT_MEMORY_TOOLS.has(name);
}

export function isCodeChangeTool(name: string): boolean {
  return CODE_CHANGE_TOOLS.has(name);
}

export function isUnscopedMutationTool(name: string): boolean {
  return UNSCOPED_MUTATION_TOOLS.has(name);
}

/**
 * Whether THIS run can change code itself — i.e. the host advertised the local
 * workspace writers. The IDE surface does; the web Brain does not.
 *
 * Read by the WORK-mode directive, so "do it yourself rather than dispatching a cloud
 * agent for it" is stated only where it is true, and by nothing else — the post-run
 * ticket backstop reads the same set through {@link isCodeChangeTool}, so the two
 * can never disagree about what "this session can change code" means.
 */
export function canChangeCodeHere(toolNames: readonly string[]): boolean {
  return canChangeCode(toolNames);
}

/**
 * Whether THIS run can PUBLISH its own change — commit AND push. The VS Code host
 * advertises both; the web Brain advertises neither. Read by the self-review ship
 * contract (`selfReviewShip.ts`): only a session that can land its change is told it is
 * that change's reviewer, and only such a session is re-prompted for leaving it unshipped.
 */
export function canShipHere(toolNames: readonly string[]): boolean {
  return toolNames.includes('git_commit') && toolNames.includes('git_push');
}

/**
 * The local workspace tools this run actually has, out of a catalog. Handed to the
 * per-turn selector as always-advertised, so the surface's own capability is never a
 * casualty of relevance trimming.
 */
export function localToolsIn(toolNames: readonly string[]): string[] {
  return toolNames.filter(isLocalWorkspaceTool);
}

/**
 * Whether THIS run can review its own change in a live preview — the host advertised
 * {@link PREVIEW_REVIEW_TOOL}. The Studio does; the VS Code host and the web Brain do not.
 */
export function canReviewInPreview(toolNames: readonly string[]): boolean {
  return toolNames.includes(PREVIEW_REVIEW_TOOL);
}

/** The Studio workspace tools this run has — always advertised, and only in the Studio. */
export function studioToolsIn(toolNames: readonly string[]): string[] {
  return canReviewInPreview(toolNames) ? toolNames.filter((name) => STUDIO_WORKSPACE_TOOLS.has(name)) : [];
}

/** The project memory tools this run actually has, out of a catalog — always advertised. */
export function memoryToolsIn(toolNames: readonly string[]): string[] {
  return toolNames.filter(isProjectMemoryTool);
}
