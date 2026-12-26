/**
 * Ticket-branch file commits for the cloud agent tool loop.
 *
 * The cloud (Worker) execution path has no local git, so when its agent loop
 * calls `write_file`, the file is committed to the ticket's branch via the
 * provider REST API — the same mechanism that lands an agent-authored `PRD.md`
 * ([commitPrdAsPendingChange](./commitPrdToRepo.ts)). This module factors out the
 * shared per-run resolution (repo + decrypted credential + branch/base) so the
 * loop resolves it ONCE and reuses it for every file the agent writes, instead of
 * re-decrypting the token per tool call.
 */
import { eq, isNull, or } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { tasks } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { resolveDefaultRepoForTask, type TicketRepoRow } from './resolveDefaultRepo';
import { resolveRepoCredential, isResolveError } from './resolveRepoCredential';
import { githubRequest, repoPath } from './githubClient';
import { resolveRepoRefSha, commitFileToRepo, deleteFileFromRepo, type CommitFileResult, type DeleteFileResult } from './commitFileToRepo';

/**
 * The DEFAULT ticket branch a run's changes land on when the task has not already
 * pinned an explicit branch. The PRD, every agent-written file, and the finalize PR
 * all reference THIS one branch, so a task's PRD + code live on one branch and in
 * one PR (not a separate `-prd` branch/PR). One source of truth so the PRD-commit
 * path and the file-commit path never diverge.
 *
 * NOTE: this is only the *fallback*. The authoritative per-task branch is
 * {@link tasks.gitBranch} once a run (cloud OR on-prem custom-branch via
 * {@link openTaskPullRequest}) has committed — {@link resolveTicketRepoContext}
 * prefers it so the diff read-back, the cloud commit path, and finalize all
 * converge on the same ref instead of this hardcoded default.
 */
export function ticketBranchName(taskId: number): string {
  return `builderforce/task-${taskId}`;
}

/** How many suffixed names to try before refusing a collision (GAP-W10). */
export const TICKET_BRANCH_SUFFIX_LIMIT = 20;

/**
 * Pick a ticket branch that is not already taken.
 *
 * A human (or another tool) may have created `builderforce/task-<id>`. Reusing
 * that name would commit onto their branch. The canonical name is used when it
 * is free; otherwise `builderforce/task-<id>-2`, `-3`, … A pinned `tasks.gitBranch`
 * is never renamed here — pass only the unpinned default through this function.
 *
 * Throws a clear error when every suffix is taken. Never silently reuses a
 * branch that `taken` reports as existing.
 */
export function ticketBranchNameAvoiding(taskId: number, taken: ReadonlySet<string>): string {
  const base = ticketBranchName(taskId);
  if (!taken.has(base)) return base;
  for (let n = 2; n <= TICKET_BRANCH_SUFFIX_LIMIT; n++) {
    const candidate = `${base}-${n}`;
    if (!taken.has(candidate)) return candidate;
  }
  throw new Error(
    `ticket branch '${base}' already exists and suffixes 2–${TICKET_BRANCH_SUFFIX_LIMIT} are taken; refusing to commit onto an existing branch`,
  );
}

/** Everything needed to commit files to a ticket's branch, resolved once per run. */
export interface TicketRepoContext {
  provider: string;
  host: string | null;
  owner: string;
  repo: string;
  token: string;
  /** Branch the agent's changes land on. */
  branch: string;
  /** Base branch the ticket branch forks from. */
  base: string;
  /** project_repositories.id — carried so the run can record a pull_requests row. */
  repoId: string;
  /** Repo's segment (nullable) for tenant/segment scoping of recorded rows. */
  segmentId: string | null;
  /** Repo's project — the pull_requests row's projectId. */
  projectId: number;
  /** An explicit branch or one already allocated by Builderforce. */
  branchPinned?: boolean;
}

export type ResolveTicketRepoResult =
  | { ok: true; ctx: TicketRepoContext }
  | { ok: false; reason: string };

/**
 * Resolve the ticket's repo + credential + branch once for a run. Returns a
 * typed error (never throws) so the loop can tell the model "no repo bound" and
 * fall back to returning the deliverable inline.
 */
export async function resolveTicketRepoContext(
  db: Db,
  secret: string,
  tenantId: number,
  taskId: number,
  held?: TicketRepoRow,
): Promise<ResolveTicketRepoResult> {
  const repoRef = await resolveDefaultRepoForTask(db, tenantId, taskId, held);
  if (!repoRef) return { ok: false, reason: 'no repo bound to this task' };

  const resolved = await resolveRepoCredential(db, secret, tenantId, repoRef.repoId);
  if (isResolveError(resolved)) return { ok: false, reason: resolved.error };

  // Prefer the task's already-pinned branch (set by the cloud commit path AND by
  // the on-prem/custom-branch finalize in openTaskPullRequest) over the hardcoded
  // default, so the diff read-back, the commit path, and finalize all reference ONE
  // branch. A fresh run has no gitBranch yet → falls back to the canonical default
  // (which the first commit then writes back, keeping subsequent calls stable).
  const taskRow = held ?? (await db
    .select({ gitBranch: tasks.gitBranch })
    .from(tasks)
    .where(scopedToTenant(tasks, tenantId, eq(tasks.id, taskId)))
    .limit(1))[0];
  const branch = taskRow?.gitBranch?.trim() || ticketBranchName(taskId);

  return {
    ok: true,
    ctx: {
      provider: resolved.repo.provider,
      host: resolved.repo.host,
      owner: resolved.repo.owner,
      repo: resolved.repo.repo,
      token: resolved.token,
      base: (resolved.repo.defaultBranch ?? 'main').trim(),
      branch,
      branchPinned: !!taskRow?.gitBranch?.trim(),
      repoId: resolved.repo.id,
      segmentId: resolved.repo.segmentId,
      projectId: resolved.repo.projectId,
    },
  };
}

/**
 * Claim a GitHub ref by creating it, since a prior existence check alone leaves a
 * window in which another writer can take the name. Only reuse a branch already pinned
 * to this task. Other providers refuse a detected collision.
 */
export async function reserveTicketRepoBranch(
  db: Db,
  tenantId: number,
  taskId: number,
  ctx: TicketRepoContext,
): Promise<ResolveTicketRepoResult> {
  if (ctx.branchPinned) return { ok: true, ctx };
  if (!ctx.provider.startsWith('github')) {
    if (await resolveRepoRefSha(ctx, ctx.branch)) {
      return { ok: false, reason: `Ticket branch '${ctx.branch}' already exists. Pin a branch or rename the existing one before retrying.` };
    }
    return { ok: true, ctx };
  }

  const readPinned = async () => {
    const [task] = await db.select({ branch: tasks.gitBranch }).from(tasks)
      .where(scopedToTenant(tasks, tenantId, eq(tasks.id, taskId))).limit(1);
    return task?.branch?.trim();
  };
  const alreadyPinned = await readPinned();
  if (alreadyPinned) return { ok: true, ctx: { ...ctx, branch: alreadyPinned, branchPinned: true } };
  const baseSha = await resolveRepoRefSha(ctx, ctx.base);
  if (!baseSha) return { ok: false, reason: `Could not resolve base branch '${ctx.base}' to create the ticket branch.` };

  const taken = new Set<string>();
  for (let attempt = 0; attempt < TICKET_BRANCH_SUFFIX_LIMIT; attempt++) {
    const branch = ticketBranchNameAvoiding(taskId, taken);
    const created = await githubRequest({
      coords: ctx, token: ctx.token, path: repoPath(ctx, '/git/refs'),
      method: 'POST', body: { ref: `refs/heads/${branch}`, sha: baseSha },
    });
    if (created.ok) {
      const [pinned] = await db.update(tasks).set({ gitBranch: branch, updatedAt: new Date() })
        .where(scopedToTenant(tasks, tenantId, eq(tasks.id, taskId), or(isNull(tasks.gitBranch), eq(tasks.gitBranch, ''))))
        .returning({ branch: tasks.gitBranch });
      const winner = pinned?.branch ?? await readPinned();
      if (!winner) return { ok: false, reason: `Could not pin ticket branch '${branch}'.` };
      return { ok: true, ctx: { ...ctx, branch: winner, branchPinned: true } };
    }
    if (created.status !== 422 || !(await resolveRepoRefSha(ctx, branch))) {
      return { ok: false, reason: `Could not create ticket branch '${branch}': ${created.reason}` };
    }
    const winner = await readPinned();
    if (winner) return { ok: true, ctx: { ...ctx, branch: winner, branchPinned: true } };
    taken.add(branch);
  }
  return { ok: false, reason: `Ticket branch '${ctx.branch}' and its available suffixes already exist. Pin a branch or rename the existing one before retrying.` };
}

/** Commit one agent-authored file onto the ticket branch (create branch if new). */
export function commitAgentFile(
  ctx: TicketRepoContext,
  path: string,
  content: string,
  message: string,
): Promise<CommitFileResult> {
  return commitFileToRepo({
    provider: ctx.provider,
    host: ctx.host,
    owner: ctx.owner,
    repo: ctx.repo,
    token: ctx.token,
    branch: ctx.branch,
    base: ctx.base,
    path,
    content,
    message,
  });
}

/** Remove one file from the ticket branch (clean up a dead/stub file). */
export function deleteAgentFile(
  ctx: TicketRepoContext,
  path: string,
  message: string,
): Promise<DeleteFileResult> {
  return deleteFileFromRepo({
    provider: ctx.provider,
    host: ctx.host,
    owner: ctx.owner,
    repo: ctx.repo,
    token: ctx.token,
    branch: ctx.branch,
    path,
    message,
  });
}
