/**
 * commitPrdAsPendingChange â€” land an agent-authored PRD as a real pending change
 * on the TASK'S TICKET BRANCH (the same `builderforce/task-<id>` branch the agent's
 * code files commit to), so the PRD and the code it produces share ONE branch and
 * ONE pull request. It deliberately does NOT open its own PR â€” the single PR is
 * opened once at run finalize, covering the task-scoped PRD + every file. Runs via the provider
 * REST API so it works from the cloud (Worker) path with no local git. GitHub-only;
 * degrades gracefully.
 */
import type { Db } from '../../infrastructure/database/connection';
import { commitAgentFile, reserveTicketRepoBranch, resolveTicketRepoContext } from './commitFileAsPendingChange';

export type CommitPrdResult =
  | { ok: true; branch: string; path: string; commitSha: string | null }
  | { ok: false; reason: string };

/** Keep concurrent ticket briefs independent instead of making every agent rewrite
 * the repository-wide PRD.md (the source of hundreds of artificial conflicts). */
export function taskPrdRepoPath(taskId: number): string {
  return `docs/specs/tasks/task-${taskId}.md`;
}

export async function commitPrdAsPendingChange(
  db: Db,
  secret: string,
  tenantId: number,
  taskId: number,
  taskTitle: string,
  prd: string,
  agentLabel: string,
): Promise<CommitPrdResult> {
  const resolved = await resolveTicketRepoContext(db, secret, tenantId, taskId);
  if (!resolved.ok) return resolved;
  const reserved = await reserveTicketRepoBranch(db, tenantId, taskId, resolved.ctx);
  if (!reserved.ok) return reserved;

  const { branch } = reserved.ctx;
  const path = taskPrdRepoPath(taskId);
  const commit = await commitAgentFile(reserved.ctx, path, prd, `PRD for task #${taskId}: ${taskTitle} (drafted by ${agentLabel})`);
  if (!commit.ok) return { ok: false, reason: commit.reason };

  // No PR is opened here: the single run-level PR (opened at finalize) covers
  // The task brief + every file the agent writes on this same branch.
  return { ok: true, branch, path, commitSha: commit.commitSha };
}
