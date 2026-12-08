/**
 * cloudFinalizeBranch — what finalize does with the run's repository artifacts: SNAPSHOT a finished
 * run's work so it can be reverted (and pin a person's merge grant to the run's last commit), or
 * tear down a CANCELLED run's half-written branch. Split out of `cloudFinalize.ts`.
 */
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { type TicketRepoContext } from '../repos/commitFileAsPendingChange';
import { recordRunRollbackSnapshot } from './runRollback';
import { teardownRunBranch } from './runBranchTeardown';
import { recordCloudRunAttributions } from '../runOutcomes/cloudAttribution';
import type { BranchCommit } from '../repos/branchLifecycle';
import type { Env } from '../../env';
import { type Db } from '../../infrastructure/database/connection';
import { bindGrantToThisRunsPr } from './mergeGrants';
import type { RunPullRequestOutcome } from './cloudFinalizePullRequest';

// ── rollback bookkeeping ────────────────────────────────────────────────────
// Two mutually exclusive outcomes for the run's repository artifacts:
//
//  (a) The run finished and left work behind → SNAPSHOT it, so a human can
//      revert this run later. This includes a run that produced files but whose
//      PR create FAILED: the commits are still real work on a real branch, and
//      the honest response is to make them revertable, NOT to delete them.
//  (b) The run was CANCELLED → its half-written branch is residue → hand it to
//      the shared teardown decision, which deletes it only when its rules allow. Rule 7
//      (authorship) is per RUN (`runCommitMarker(taskId, executionId)`): a branch that also
//      carries an earlier run's or a live parent's commits reads as foreign and is kept.
//
// A run that lands FAILED does not reach (b) (a failed one that wrote files is snapshotted under
// (a)): its branch residue is NOT swept automatically (ROADMAP Consolidated Gap Register).
// Under (a) the snapshot's branch listing is also the run's per-run commit attribution (PRD 41
// §D1, `runOutcomes/cloudAttribution`) — one provider listing serves both.
// The paths above are best-effort and must never change the run's own outcome.
//
// Returns whether the run's merge grant was settled here (bound, or voided by the binding).
export async function settleRunBranch(
  env: Env,
  db: Db,
  a: {
    tenantId: number;
    cloudAgentRef: string | undefined;
    executionId: number;
    taskRow: { id: number };
    agentLabel: string;
    repoCtx: TicketRepoContext | null;
    writtenPaths: Set<string>;
    cancelled: boolean;
    pr: Pick<RunPullRequestOutcome, 'openedPrNumber' | 'openedPrUrl' | 'openedPrRowId' | 'grantTarget'>;
  },
): Promise<boolean> {
  const { tenantId, cloudAgentRef, executionId, taskRow, agentLabel, repoCtx, writtenPaths, cancelled, pr } = a;
  let grantBound = false;
  if (repoCtx && writtenPaths.size > 0) {
    if (cancelled) {
      await teardownRunBranch(env, db, {
        tenantId, executionId, taskId: taskRow.id, repoCtx,
        writtenPaths: [...writtenPaths], cloudAgentRef, agentLabel,
      }).catch((error) => reportCaughtError(error, { source: "application/runtime/cloudFinalizeBranch.ts", operation: "finalizeCloudRun", context: { logMessage: '[cloud-finalize] run branch teardown failed', details: { tenantId, executionId, taskId: taskRow.id, error } } }));
    } else {
      const listing: { commits: BranchCommit[] | null } = { commits: null };
      await recordRunRollbackSnapshot(db, {
        tenantId, executionId, taskId: taskRow.id, repoCtx,
        writtenPaths: [...writtenPaths],
        prNumber: pr.openedPrNumber, prUrl: pr.openedPrUrl, prRowId: pr.openedPrRowId,
        agentLabel,
        onListed: (commits) => { listing.commits = commits; },
      }).catch(() => null);
      if (listing.commits) {
        await recordCloudRunAttributions(db, { tenantId, executionId, taskId: taskRow.id, repoCtx, commits: listing.commits })
          .catch((error) => reportCaughtError(error, { source: 'application/runtime/cloudFinalizeBranch.ts', operation: 'finalizeCloudRun', context: { logMessage: '[cloud-finalize] run commit attribution failed', details: { tenantId, executionId, taskId: taskRow.id, error } } }));
      }
      // PRD 48 §4.6 — pin a person's merge grant to the LAST COMMIT THIS RUN PUSHED, proven from the
      // same listing: the PR's head must be one of this run's own commits, or the grant is voided.
      if (pr.grantTarget) {
        grantBound = await bindGrantToThisRunsPr(env, db, {
          tenantId, executionId, taskId: taskRow.id, prRowId: pr.grantTarget.prRowId,
          headSha: pr.grantTarget.headSha, runCommits: listing.commits,
        });
      }
    }
  }
  return grantBound;
}
