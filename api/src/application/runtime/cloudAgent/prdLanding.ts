/**
 * prdLanding — how a PRD body change becomes a real, reviewable repo change: the file-change
 * record and the single commit / record / notify path. Split out of `prd.ts`.
 */
import { integrationCredentialSecret } from '../../integrations/integrationCredentialSecret';
import { eq } from 'drizzle-orm';
import { SYSTEM_ACTOR, recordActivity } from '../../activity/activityLog';
import { reportCaughtError } from '../../observability/caughtErrorReporter';
import { commitPrdAsPendingChange, taskPrdRepoPath, type CommitPrdResult } from '../../repos/commitPrdToRepo';
import { notifyExecutionSubscribers } from '../executionEvents';
import { taskFileChanges, tasks } from '../../../infrastructure/database/schema';
import type { Env } from '../../../env';
import type { Db } from '../../../infrastructure/database/connection';

export async function recordTaskFileChange(
  db: Db,
  tenantId: number,
  taskId: number,
  executionId: number,
  path: string,
  change: 'created' | 'modified' | 'deleted',
  agent: string,
  /** The commit the provider says this write created — the platform's record of its own commits. */
  commitSha: string | null = null,
): Promise<void> {
  try {
    await db.insert(taskFileChanges).values({ tenantId, taskId, executionId, path, change, agent, commitSha: commitSha?.toLowerCase() ?? null });
  } catch (error) {
    reportCaughtError(error, { source: "application/runtime/cloudAgent/prdLanding.ts", operation: "recordTaskFileChange", context: { logMessage: '[cloud-run] task file-change persistence failed', details: { tenantId, taskId, executionId, path, change, error } } });
  }
}

/**
 * Land a PRD body change as a pending change on the ticket branch: record the
 * attributed task-scoped PRD file change, commit it to the SAME branch the agent's code
 * commits to (single run PR covers it), surface the branch on the ticket, and
 * notify the execution stream. The single PRD-commit path — shared by the
 * first-draft (`ensureTaskPrd`) and per-run directive (`recordPrdDirective`)
 * write-backs so commit/record/notify is never duplicated. Best-effort throughout.
 *
 * Returns the ticket branch the PRD landed on, or null when the repo commit did not
 * happen (no repo bound, or a failed commit that was recorded as a divergence) — the
 * agent-facing `update_prd` tool reports it so the model knows whether its change is on
 * the branch or only in the PRD tab.
 */
export async function landPrdChange(
  env: Env,
  db: Db,
  args: {
    executionId: number;
    tenantId: number;
    taskId: number;
    taskTitle: string;
    prd: string;
    agentLabel: string;
    isUpdate: boolean;
    message: (branch: string | null) => string;
  },
): Promise<string | null> {
  const fileChange = args.isUpdate ? 'modified' : 'created';
  const prdPath = taskPrdRepoPath(args.taskId);
  // The change is recorded whether or not the commit lands (as before), and carries the SHA the
  // provider returned when it did — the platform's proof that commit is this run's (PRD 48 §4.6).
  let committedSha: string | null = null;
  let committed: CommitPrdResult;
  try {
    committed = await commitPrdAsPendingChange(db, integrationCredentialSecret(env), args.tenantId, args.taskId, args.taskTitle, args.prd, args.agentLabel);
    if (committed.ok) committedSha = committed.commitSha;
  } finally {
    await recordTaskFileChange(db, args.tenantId, args.taskId, args.executionId, prdPath, fileChange, args.agentLabel, committedSha);
  }
  if (committed.ok) {
    await db.update(tasks)
      .set({ gitBranch: committed.branch, updatedAt: new Date() })
      .where(eq(tasks.id, args.taskId))
      .catch((error) => reportCaughtError(error, { source: "application/runtime/cloudAgent/prdLanding.ts", operation: "landPrdChange", context: { logMessage: '[cloud-prd] task branch update failed', details: { tenantId: args.tenantId, taskId: args.taskId, executionId: args.executionId, error } } }));
  } else {
    // The DB PRD copy (specs.prd) stands but the repo task brief commit failed — the copies
    // have DIVERGED. Surface it on the audit trail (a reconcile signal) instead of silently
    // dropping it (PRD §5.7), so an operator/agent can re-land the repo copy.
    await recordActivity(env, db, {
      tenantId: args.tenantId, projectId: null, actor: SYSTEM_ACTOR,
      verb: 'ticket.prd.reconcile_needed',
      targetType: 'task', targetId: String(args.taskId), targetLabel: `#${args.taskId}`,
      summary: `PRD repo commit failed (${committed.reason ?? 'unknown'}) — the DB PRD and repo ${prdPath} have diverged; re-land needed`.slice(0, 300),
      metadata: { reason: committed.reason ?? null, executionId: args.executionId, path: prdPath },
    }).catch((error) => reportCaughtError(error, { source: "application/runtime/cloudAgent/prdLanding.ts", operation: "landPrdChange", context: { logMessage: '[cloud-prd] divergence activity append failed', details: { tenantId: args.tenantId, taskId: args.taskId, executionId: args.executionId, error } } }));
  }

  notifyExecutionSubscribers(args.executionId, {
    type: 'file_change', executionId: args.executionId, path: prdPath, change: fileChange, ts: new Date().toISOString(),
  });
  notifyExecutionSubscribers(args.executionId, {
    type: 'message', executionId: args.executionId, role: 'assistant',
    text: args.message(committed.ok ? committed.branch : null),
    ts: new Date().toISOString(),
  });
  return committed.ok ? committed.branch : null;
}
