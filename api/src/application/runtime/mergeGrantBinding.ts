/**
 * mergeGrantBinding — finalize's half of a merge grant (PRD 48 §4.6): pin the grant to the PR a
 * run opened, proven by the SHAs the platform recorded for the run's own writes.
 */
import { and, eq, isNotNull } from 'drizzle-orm';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { mergeGrantPullRequests, taskFileChanges } from '../../infrastructure/database/schema';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { resolvePullRequestHead } from '../security/prSecurityGate';
import type { BranchCommit } from '../repos/branchLifecycle';
import { loadMergeGrant, voidMergeGrant, type MergeGrantVoidCode } from './mergeGrantStore';

/**
 * The commits the PLATFORM wrote on a ticket's branch, by SHA → the execution that wrote each:
 * the SHAs its providers returned for the runs' own writes (`task_file_changes.commit_sha`).
 * This — never a commit message — is the proof a commit is a run's: a subject marker is a public
 * string anyone with push access can type.
 */
export async function recordedRunCommits(db: Db, tenantId: number, taskId: number): Promise<Map<string, number>> {
  const rows = await db
    .select({ sha: taskFileChanges.commitSha, executionId: taskFileChanges.executionId })
    .from(taskFileChanges)
    .where(and(eq(taskFileChanges.tenantId, tenantId), eq(taskFileChanges.taskId, taskId), isNotNull(taskFileChanges.commitSha)))
    .limit(5000);
  const out = new Map<string, number>();
  for (const r of rows) if (r.sha) out.set(r.sha.toLowerCase(), r.executionId);
  return out;
}

/**
 * Finalize's half of the binding: bind this run's grant to the PR it opened (or the ticket's open
 * PR a re-run pushed onto), pinned to the LAST COMMIT THIS RUN PUSHED.
 *
 * Proof by SHA, never by text: the PR's head must be a commit whose SHA the provider returned for
 * one of THIS execution's own writes ({@link recordedRunCommits}), else the grant voids
 * `head_moved`. And EVERY commit ahead of base (finalize's complete branch listing) must be one the
 * platform recorded for a run of this ticket, else it voids `foreign_commits` — a squash merge
 * would carry a person's or an unrecorded commit into main under this grant. No listing or no
 * readable head voids it `no_head`. Returns true when the grant was settled here — bound or
 * voided — so finalize does not void it again as "no pull request".
 */
export async function bindGrantToThisRunsPr(
  env: Env, db: Db,
  a: { tenantId: number; executionId: number; taskId: number; prRowId: string; headSha: string | null; runCommits: readonly BranchCommit[] | null },
): Promise<boolean> {
  try {
    const grant = await loadMergeGrant(db, a.tenantId, a.executionId);
    if (!grant || grant.consumedAt || grant.voidedAt) return false;
    const voidWith = async (reason: MergeGrantVoidCode) => {
      await voidMergeGrant(db, { tenantId: a.tenantId, executionId: a.executionId, reason });
      return true;
    };
    if (!a.runCommits) return voidWith('no_head');
    const head = (a.headSha ?? await resolvePullRequestHead(db, env, a.tenantId, a.prRowId).then((h) => (h.ok ? h.sha : null)))?.toLowerCase() ?? null;
    if (!head) return voidWith('no_head');
    const recorded = await recordedRunCommits(db, a.tenantId, a.taskId);
    const listed = a.runCommits.map((c) => c.sha?.toLowerCase() ?? '');
    if (!listed.includes(head) || recorded.get(head) !== a.executionId) return voidWith('head_moved');
    if (listed.some((sha) => !sha || !recorded.has(sha))) return voidWith('foreign_commits');
    await db.insert(mergeGrantPullRequests)
      .values({ tenantId: a.tenantId, grantId: grant.id, pullRequestId: a.prRowId, headSha: head })
      .onConflictDoUpdate({
        target: [mergeGrantPullRequests.grantId, mergeGrantPullRequests.pullRequestId],
        set: { headSha: head, holdCode: null },
      });
    return true;
  } catch (error) {
    reportCaughtError(error, { source: 'application/runtime/mergeGrantBinding.ts', operation: 'bindGrantToThisRunsPr', context: { tenantId: a.tenantId, executionId: a.executionId } });
    return false;
  }
}
