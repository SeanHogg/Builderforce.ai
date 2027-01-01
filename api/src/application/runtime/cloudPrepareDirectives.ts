/**
 * cloudPrepareDirectives — the prompt TEXT of the run-context blocks only the cloud executor
 * knows (the review / incident / remediation / follow-up directives, the bound-repository block,
 * the prior-passes block and the platform-tools note). Split out of `cloudPrepare.ts` so that
 * file orchestrates the prep (reads, telemetry, the assembler call) and this one owns the words.
 * Pure: strings in, strings out.
 */
import type { parseFollowUp, parseRemediation } from './cloudDispatch';
import type { loadWorkspaceContext } from './cloudAgent/prd';

type Remediation = NonNullable<ReturnType<typeof parseRemediation>>;
type FollowUp = NonNullable<ReturnType<typeof parseFollowUp>>;
type Workspace = Awaited<ReturnType<typeof loadWorkspaceContext>>;

/** The validator acceptance-review directive (the run reviews, it does not implement). */
export function reviewDirectiveBody(): string {
  return `## Acceptance review (do NOT edit code)\n\nThis is a VALIDATOR REVIEW of already-Done work — verify the ticket was genuinely completed against its PRD/requirements and the repository. Read the branch/PR and the relevant code with search_code / read_file, judge whether the deliverable is complete and correct, then call the \`builtin_reviews_record\` tool with your verdict ('complete' or 'gaps'), a short assessment, and any concrete gaps (each becomes a GAP ticket).\n\n**Anchor every gap you can to the code.** When a gap is about a specific line you read, pass \`path\` (repo-relative, exactly as it appears in the change) and \`line\` on that gap — it is then posted as an inline comment on the pull request, on that line, where a human reviewer will actually see it. Only anchor to files this change actually touched. Leave \`path\`/\`line\` unset for gaps about work that is MISSING (no tests, an unimplemented requirement) — those have nowhere to point and go in the review summary, which is equally visible. Do NOT invent a location to satisfy the field.\n\nDo NOT write_file / delete_file or change the ticket's status — you are reviewing, not implementing.`;
}

/** The Incident Manager's triage directive for an open incident. */
export function incidentDirectiveBody(incidentRunId: string | null | undefined): string {
  return `## Incident triage (do NOT edit code)\n\nYou are the INCIDENT MANAGER working an OPEN incident${incidentRunId ? ` (incident \`${incidentRunId}\`)` : ''} — help-desk triage and response, NOT a code change. Steps:\n1. Read the incident with \`builtin_incidents_get\`; read the source ticket in the task description.\n2. **Search the knowledge base FIRST** with \`builtin_docs_search\` for prior similar incidents, RCAs, or known-errors — if this has happened before, reuse the documented workaround/resolution instead of starting from scratch.\n3. Work out WHICH SYSTEM the issue pertains to and record it with \`builtin_incidents_classify\`.\n4. Set an accurate severity with \`builtin_incidents_update\` (sev1 = full outage / broad impact … sev4 = minor).\n5. Page whoever is on call with \`builtin_oncall_page\` (check \`builtin_oncall_list\` first). Escalation to later tiers happens automatically on a timer until someone acknowledges.\n6. Post what you find and do to the war-room feed with \`builtin_incidents_add_note\`.\n7. When the incident is resolved, set its status to resolved with \`builtin_incidents_update\`, then **publish a post-mortem** with \`builtin_incidents_postmortem\` (root cause, contributing factors, resolution, what went well/wrong, and concrete action items) — it becomes a searchable Knowledge RCA, files the action items as remediation tasks, and teaches the workforce not to repeat the cause.\nDo NOT write_file / delete_file — you are triaging, not implementing.`;
}

/** The auto-fix directive carrying the failing build's error. */
export function remediationDirectiveBody(remediation: Remediation): string {
  return `## Build failure to fix (attempt ${remediation.attempt}/${remediation.maxAttempts})\n\n${
    remediation.phase === 'pre_merge'
      ? 'The CI build on this task’s pull-request branch FAILED — it must be green before the PR can merge. Fix the cause below — do not re-do unrelated work.'
      : 'A previous change for this task was merged but the build then FAILED. Fix the cause below — do not re-do unrelated work.'
  }\n\n${remediation.buildError}${remediation.runUrl ? `\n\nCI run: ${remediation.runUrl}` : ''}`;
}

/** The headline instruction of a run started by a "Send" on a terminal run. */
export function followUpDirectiveBody(followUp: FollowUp): string {
  return `## Follow-up directive (act on this first)\n\nThe user reviewed the previous run${followUp.priorExecutionId != null ? ` (execution #${followUp.priorExecutionId})` : ''} and sent this new direction. Treat it as the primary goal for THIS run, building on the work already committed to the task's branch (see the prior-files list below) rather than starting over:\n\n${followUp.directive}`;
}

/** "label (N files)" for the bound repository, shared by the workspace block and the timeline event. */
export function fileCountLabel(workspace: Workspace): string {
  return workspace.listingUnavailable ? 'unknown' : `${workspace.fileCount}${workspace.truncated ? '+' : ''}`;
}

/** Where the bound files come from: the trust notice's and the block's label. */
export function workspaceSourceRef(workspace: Workspace): string {
  if (workspace.repo) return `${workspace.repo.owner}/${workspace.repo.repo}`;
  return workspace.ide ? `workspace:${workspace.ide.projectName}` : 'unbound workspace';
}

/** THE delivery-surface test: the run writes an IDE workspace directly, with no git repository behind it. */
export function deliversToIdeWorkspace(workspace: Workspace): workspace is Workspace & { ide: NonNullable<Workspace['ide']> } {
  return !workspace.repo && workspace.ide != null;
}

/** How an IDE-workspace run's changes reach the user; the workspace block and the tooling prompt both state it. */
export const IDE_DELIVERY_NOTICE = 'appear in the Designer immediately — there is no branch and no pull request';

/** Said in place of a listing that could not be READ, so a failed read never passes for an empty project. */
const LISTING_UNAVAILABLE = '⚠ The file listing was unavailable: reading it failed, which does NOT mean there are no files. Call list_files before assuming anything about what exists.';

/**
 * The bound repository, shown BEFORE the first LLM call so a wrong/empty binding is caught up-front
 * instead of after a conceptual non-answer (the exec #54 failure: only `agent-runtime` was bound).
 * An IDE workspace is a real working tree: a run with one is never told there are no files to edit.
 */
export function workspaceBlockBody(workspace: Workspace, repoLabel: string | null): string {
  const unavailable = workspace.listingUnavailable;
  const contents = unavailable ? '' : `, which currently contains ${fileCountLabel(workspace)} file(s)`;
  const listing = (empty: string) => unavailable ? LISTING_UNAVAILABLE : workspace.topLevel.map((p) => `- \`${p}\``).join('\n') || empty;
  if (deliversToIdeWorkspace(workspace)) {
    return `## Repository / workspace\n\n`
      + `No git repository is bound. Your working tree is the **IDE workspace** for **${workspace.ide.projectName}**${contents}. `
      + `write_file / edit_file / delete_file land here and ${IDE_DELIVERY_NOTICE}. Do NOT dump file contents in your final summary.\n\n`
      + listing('_(empty)_');
  }
  if (!workspace.repo) {
    if (unavailable) return `## Repository / workspace\n\n${LISTING_UNAVAILABLE}`;
    return `## Repository / workspace\n\n`
      + `⚠ No repository is bound to this task${workspace.reason ? ` (${workspace.reason})` : ''}, so there are no files to edit. Return the complete deliverable in your final summary and state that a repository must be bound before code can ship.`;
  }
  return `## Repository / workspace\n\n`
    + `Your changes run against **${repoLabel}** (base \`${workspace.repo.base}\`)${contents}.${unavailable ? '' : ' Top-level entries:'}\n\n`
    + listing('_(empty repository)_')
    + `\n\nIf these files are clearly UNRELATED to what the task asks for (e.g. the task is about a website but this repo holds none of its code), do NOT invent a conceptual answer or edit unrelated files — say so plainly in your summary, name the bound repository (${repoLabel}), and state that the correct repo must be bound. Explore with list_files / search_code before concluding.`;
}

/** What an earlier pass already committed to this task's branch (null when it is a clean branch). */
export function priorChangesBlockBody(priorChanges: Workspace['priorChanges']): string | null {
  if (priorChanges.length === 0) return null;
  return `## Files already on this branch from prior passes\n\n`
    + `A previous run already committed these files to this task's branch. They are part of the OPEN pull request. `
    + `Reconcile against this list: update what's still needed, and **delete any that are dead code** — stubs, placeholders, unreferenced files, or anything that should not ship in this PR — with the delete_file tool. Do not leave orphaned files just because a prior pass created them.\n\n`
    + priorChanges.map((c) => `- \`${c.path}\` (${c.status})`).join('\n');
}

/**
 * Platform (project-management) tools — advertised alongside the repo tools on every cloud surface
 * (durable + container). This is what lets a run manage the project as it works instead of silently
 * dropping out-of-scope findings.
 */
export const PLATFORM_TOOLS_DIRECTIVE = 'You ALSO have PLATFORM tools (prefixed `builtin_`) to manage the project as you work — they act on the SAME project boards the humans use, not the repo. '
  + 'Use `builtin_tasks_list` / `builtin_tasks_get` to see what is already tracked; '
  + '`builtin_tasks_create` to file a NEW task for any gap, bug, or follow-up work you find that is OUT OF SCOPE for THIS task — do NOT silently drop it, capture it as a task so it is not lost; '
  + '`builtin_tasks_update` to reflect progress; and `builtin_objectives_update` / `builtin_key_results_update` to update the OKR/objective progress your work advances. '
  + "They default to THIS run's project; pass an explicit projectId only to target another. "
  + 'When you finish, base any "what remains" statement on real state — the tasks you actually created plus `builtin_tasks_list` — never a guess.';
