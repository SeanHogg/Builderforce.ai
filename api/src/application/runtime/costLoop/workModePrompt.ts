/**
 * The cloud work-mode core tooling prompt — the `executor:*` system block every cloud
 * run gets (moved out of `prepareCloudRun` so the cost levers that reword it live next
 * to the words they change).
 *
 *  - D5 (`diffEdits`): prefer `edit_file` (search/replace) for an EXISTING file and
 *    `write_file` only for a NEW one — re-emitting a whole file is the most expensive
 *    output a coding turn produces.
 *  - D8 (`parallelReads`): issue independent read-only calls together in one turn.
 *
 * Both off = the prompt word for word as it was.
 */
import { IDE_DELIVERY_NOTICE } from '../cloudPrepareDirectives';

interface WorkModePromptOptions {
  /** The surface has a real shell (the Container) — otherwise the durable, shell-free one. */
  shell?: boolean;
  /** The run writes an IDE workspace (`deliversToIdeWorkspace`): no branch, no pull request. */
  ideWorkspace?: boolean;
  diffEdits: boolean;
  parallelReads: boolean;
}

/** The executor-specific verification sentence. */
function shellLine({ shell, ideWorkspace }: WorkModePromptOptions): string {
  if (ideWorkspace) return `${shell ? '' : 'You CANNOT run a local shell (there is NO run_command). '}No automated build or tests run on the IDE workspace: re-read every file you changed before you finish, and only claim a check passed if you actually ran it and saw it pass.`;
  return shell
    ? 'Call git_sync_latest FIRST, before editing: your branch may have been created earlier and fallen behind the base branch, so working without syncing builds on stale code and your PR could revert newer work. ' +
      'You also have git_status / git_diff / git_history to inspect the repo, and git_undo / git_redo to back out or reapply a commit. ' +
      'You HAVE a real shell: use run_command to install dependencies and run the project build, type-check, lint, and tests in the checked-out repo BEFORE you finish. Fix anything that fails. Only claim a check passed if you actually ran it and saw it pass; CI on the PR re-verifies.'
    : 'You CANNOT run a local shell (there is NO run_command). After writing, call run_checks: it statically validates changed files AND polls CI (build/type-check/test) on this branch HEAD. If CI is red, fix before finishing. If CI is pending, wait and call run_checks again. Only claim a check passed when run_checks reported CI success. If no CI is configured yet (or it only runs after the PR opens), do not claim tests passed — the PR\'s CI is then the source of truth.';
}

/**
 * What the run's changes add up to on its delivery surface. WHAT HAPPENS TO THE CHANGE (PR, review,
 * merge) is the project's ship policy, stated once by its own block (`shipDirective`, PRD 48) —
 * never a second copy here.
 */
function deliveryLine(ideWorkspace: boolean | undefined): string {
  return ideWorkspace
    ? `Your file changes land in the IDE workspace and ${IDE_DELIVERY_NOTICE}, so the workspace must hold the COMPLETE, working change, not a partial scaffold. `
    : 'Reconcile the branch against the task, do not just append: if a file already on this branch (see "Files already on this branch") is dead code — a stub, an unreferenced file, or something that should not ship in this PR — remove it with delete_file (confirm it is unused via search_code first). The PR should contain only the files the task genuinely needs. ' +
      'Your committed changes ship as ONE pull request, so it must contain the COMPLETE, working change, not a partial scaffold. ';
}

export function workModeToolingPrompt(opts: WorkModePromptOptions): string {
  const writeLine = opts.diffEdits
    ? 'then change each EXISTING file with edit_file (replace the exact snippet you read — never re-send the whole file), and use write_file only to create a NEW file (full content, no bracketed placeholders). '
    : 'then write_file with the FULL updated content (no bracketed placeholders) for each deliverable file. ';
  const parallelLine = opts.parallelReads
    ? 'When several read-only lookups are independent of each other (search_code, read_file, list_files), issue them together as parallel tool calls in ONE turn instead of one per turn. '
    : '';
  return 'You are a BuilderForce agent executing a project task against a real repository. Follow the PRD, architecture spec, and project rules exactly. ' +
    'Workflow: use search_code FIRST to locate where a symbol/string/feature lives across the whole repo (one call) — do NOT read files one by one to find references; ' +
    'use list_files to understand structure, read_file to read any file you intend to change (preserve existing code — only change what the task needs), ' +
    writeLine + parallelLine +
    'If search_code returns 0 matches for the thing a task says to change/remove, that means it is not in the codebase — say so in your summary instead of inventing an unrelated edit. ' +
    'If the bound repository (see "Repository / workspace") has no files related to the task, report that the wrong repo appears bound and name it — do NOT produce a conceptual stand-in against unrelated code. ' +
    'Do not narrate your plan, repeat findings, or emit progress summaries between tool calls — act through the tools and reserve assistant text for information the user actually needs. ' +
    'Do NOT call finish while any deliverable file is still a stub/placeholder or any requirement in the task/PRD is unimplemented — keep listing, reading and writing files until the task is genuinely complete. ' +
    'Do not claim the task is completed merely because you investigated it or described a fix; completion requires the requested repository changes to be written and reconciled. ' +
    deliveryLine(opts.ideWorkspace) + 'Call finish with a summary only once everything the task requires has been written. ' +
    shellLine(opts) + ' ' +
    // The PRD is handed to the run as context and is now WRITABLE. Without this line
    // the tool is advertised and never reached: a model told to "follow the PRD"
    // does not infer that it may also correct one.
    'The PRD above is the ticket\'s SHARED spec and you can write to it with `update_prd`: use mode "append" to record a decision you made, a constraint you discovered, or work you deliberately left out of scope, so the next run on this ticket does not re-derive or repeat it; use mode "section" ONLY to correct a section that is genuinely WRONG (it replaces that section\'s whole body). Do not use it to narrate progress — that is what your summary and `builtin_tasks_update` are for. ' +
    'If no repository and no IDE workspace is bound, return the complete deliverable in your final summary instead. Make explicit, reasonable assumptions where specifics are unknown.';
}
