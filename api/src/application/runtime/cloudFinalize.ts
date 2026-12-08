/**
 * cloudFinalize — landing a finished cloud run: the pull request, the run summary and
 * the ticket stamps. The run never merges (PRD 48 §4.3): the PR merge sweep does. Moved verbatim out of
 * `cloudAgentEngine.ts` (PRD 35 WS3): this is HOST work above the one agent (the board
 * and governance layer, §6.9), not run policy. Shared by the cloud adapter and the
 * Container executor's `container-op` endpoint.
 *
 * The phases live beside it: `cloudFinalizePullRequest` (open the PR[s]), `cloudFinalizeBranch`
 * (snapshot / teardown the branch, bind the merge grant) and `cloudFinalizePublish` (what the run
 * says outward). This module sequences them and stamps the run's own facts.
 */
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { eq } from 'drizzle-orm';
import { recordRunReflection } from '../skills/skillReflection';
import { type TicketRepoContext } from '../repos/commitFileAsPendingChange';
import { RUN_CANCELLED_NOTICE } from '@builderforce/agent-run';
import { emptyDiffTerminalStatus } from './emptyDiffFinalize';
import { runProducedOutput } from './outcomeScore';
import { recordCloudToolEvent } from './cloudToolEvents';
import { PROVIDER_AUTH_FAILED } from './providerAuthFailure';
import type { Env } from '../../env';
import { revokeRunPrincipal } from '../agentIdentity/agentRunIdentity';
import { type Db } from '../../infrastructure/database/connection';
import { executions } from '../../infrastructure/database/schema';
import { voidMergeGrant } from './mergeGrants';
import { summarizeDeliverablePaths } from '../delivery/deliverableEvidence';
import { ticketEvidenceAllowsPullRequest } from '../delivery/ticketPullRequestEvidence';
import { openRunPullRequest, openSpanningPullRequests } from './cloudFinalizePullRequest';
import { settleRunBranch } from './cloudFinalizeBranch';
import { publishFinalizedRun } from './cloudFinalizePublish';

/**
 * Land a finished cloud run: open a PR (recording it for the in-product approval
 * flow and the merge sweep), run its security step, and emit the `pr_opened` timeline
 * event. The single finalize implementation, called from the cloud run tail
 * (`cloudRunTail.ts`) when `openRun` → `runAgent` returns a terminal outcome on a CloudRunnerDO tick.
 * An eligible run can leave its PR open. The project's settings govern merge,
 * through `repos/prMergeSweep.ts` (PRD 48 §4.3).
 * Never throws.
 */
export async function finalizeCloudRun(
  env: Env,
  db: Db,
  args: {
    tenantId: number;
    cloudAgentRef: string | undefined;
    executionId: number;
    taskRow: { id: number; title: string };
    agentLabel: string;
    repoCtx: TicketRepoContext | null;
    /** Why repo resolution failed (empty when it succeeded) — surfaced when no PR opens. */
    repoMiss?: string;
    writtenPaths: Set<string>;
    finalOutput: string;
    cancelled: boolean;
    /** True when in-run branch CI reported success before finish (ticket #3092). */
    ciVerified?: boolean;
  },
): Promise<{ ok: boolean; output: string; noChanges: boolean; prOpened: boolean }> {
  const { tenantId, cloudAgentRef, executionId, taskRow, agentLabel, repoCtx, writtenPaths, finalOutput, cancelled } = args;
  const ciVerified = !!args.ciVerified;
  const evidence = summarizeDeliverablePaths(writtenPaths);
  const prExpected = !cancelled && await ticketEvidenceAllowsPullRequest(db, tenantId, taskRow.id, evidence.kind);
  // A steer that arrived after the loop's last step is NOT released here: the row is
  // not terminal yet, and such a steer now starts a follow-up run (lateSteerFollowUp.ts)
  // that must never start beside the run it follows. Each surface settles it right
  // after its terminal transition — CloudRunnerDO.cleanup, and the container / GitHub
  // Actions `finalize` op.
  const pr = await openRunPullRequest(env, db, {
    tenantId, cloudAgentRef, executionId, taskRow, agentLabel, repoCtx, writtenPaths, cancelled, ciVerified,
    prExpected, evidenceKind: evidence.kind,
  });
  const { prOpened, mergeNote, noPrReason, credentialRefused, openedPrNumber } = pr;

  const spanningNote = prExpected
    ? await openSpanningPullRequests(env, db, { tenantId, cloudAgentRef, executionId, taskRow, agentLabel, repoCtx, ciVerified })
    : '';

  // A person's merge grant on this run (PRD 48 §4.6): whether it was bound (or already settled —
  // a void here is final, so the "no PR" void below must not repeat it).
  const grantBound = await settleRunBranch(env, db, {
    tenantId, cloudAgentRef, executionId, taskRow, agentLabel, repoCtx, writtenPaths, cancelled, pr,
  });

  // No PR opened despite changes — make the reason explicit in the timeline so a
  // human knows what to fix (link a repo / fix the credential / inspect the error).
  const noPrNote = noPrReason && !cancelled ? ` — no PR opened: ${noPrReason}` : '';
  if (noPrNote) {
    await recordCloudToolEvent(db, {
      tenantId, cloudAgentRef, executionId,
      toolName: 'pr_skipped', category: 'tool',
      detail: { writtenFiles: writtenPaths.size, reason: credentialRefused ? PROVIDER_AUTH_FAILED : noPrReason },
      result: `No PR opened: ${noPrReason}`.slice(0, 300),
    });
  }

  const output =
    finalOutput ||
    (writtenPaths.size > 0
      ? `Committed ${writtenPaths.size} file(s)${repoCtx?.branch ? ` to \`${repoCtx.branch}\`` : ''}${prOpened ? ', opened a PR' : ''}${mergeNote}${noPrNote}.${spanningNote}`
      : cancelled ? RUN_CANCELLED_NOTICE : '(no output produced)');
  // THE RUN FAILED TO DELIVER: it wrote to a bound repo but its pull request did not open. The PR
  // IS the deliverable (the run never merges), so this is a failed run carrying the reason — not a
  // success with a footnote. A LOST claim records no reason (another path is opening the PR) and
  // is not a failure.
  const prFailed = !!repoCtx && prExpected && !prOpened && noPrReason !== '';
  const prFailedNote = prFailed && finalOutput ? `\n\n⚠ No pull request was opened: ${noPrReason}` : '';
  // A merge grant on a run that ends without its own PR (cancelled, nothing written, the open failed,
  // or another path holds the claim) can never apply: void it, so nothing else rides on it.
  if (!grantBound) {
    await voidMergeGrant(db, { tenantId, executionId, reason: cancelled ? 'cancelled' : 'no_pull_request' })
      .catch((error) => reportCaughtError(error, { source: 'application/runtime/cloudFinalize.ts', operation: 'finalizeCloudRun.voidMergeGrant', context: { tenantId, executionId } }));
  }
  // Mark the result unverified whenever a PR was opened: nothing was built or tested
  // in-agent, so the summary's claims are not authoritative — CI on the PR is.
  const unverifiedNote = prOpened && ciVerified
    ? '\n\n✅ In-run CI on the ticket-branch HEAD was green. Re-check CI on this PR before merge.'
    : prOpened
    ? '\n\n⚠ Not verified in-agent — this serverless executor ran no local build/type-check/tests. CI on the PR is the source of truth.'
    : '';

  await publishFinalizedRun(env, db, {
    tenantId, cloudAgentRef, executionId, taskRow, agentLabel, repoCtx, writtenPaths, cancelled, evidence,
    output, prOpened, prFailed, openedPrNumber, unverifiedNote, prFailedNote,
  });

  // STAMP WHAT THIS RUN LEFT BEHIND (0385) — the last thing finalize does, from the
  // SAME facts the learn weight above is graded on, so the two can never disagree.
  //
  // This is the signal the autonomy breaker was missing. It counted `failed` runs only,
  // so a run that COMPLETED and shipped nothing reset the streak and was re-dispatched
  // on the next five-minute tick, forever: 5,931 completed runs against 10 failures and
  // 3 finished tickets in one day on project 11, one agent at 5,796 runs / 0 finished,
  // while 371 tickets on the same board had never run at all because the tenant's
  // dispatch ceiling was spent on the re-runs.
  //
  // A CANCELLED run is deliberately left UNJUDGED (null): a person stopped it, which
  // says nothing about whether the ticket can succeed — the same reading the breaker
  // already takes of a cancellation, and of a platform eviction.
  // MK-09-W5: nothing written and not cancelled is `no_changes`, not `completed`.
  // The PR was already skipped (`open` requires writtenPaths.size > 0). The status is NOT
  // written here: the surface that settles the row lands it through ExecutionRepository
  // (the one status writer) from the `noChanges` this returns (`landedRunStatus`).
  const noChanges = emptyDiffTerminalStatus({ writtenCount: writtenPaths.size, cancelled }) != null;
  if (!cancelled) {
    await db.update(executions)
      .set({ produced: runProducedOutput({ prOpened, producedChanges: writtenPaths.size > 0 }) })
      .where(eq(executions.id, executionId))
      .catch((error) => reportCaughtError(error, { source: 'application/runtime/cloudFinalize.ts', operation: 'finalizeCloudRun', context: { logMessage: '[cloud-finalize] produced-stamp failed — this run will not count toward the autonomy breaker', details: { tenantId, executionId, taskId: taskRow.id, error } } }));
  }

  // Did this run clear the reflection bar? Recorded either way, because "a run that
  // produced verified work proposed no skill" is a fact a reviewer should be able to
  // see — and (E1) a verified run whose model proposed nothing gets a DRAFT written for
  // it from its own trace. Never throws.
  await recordRunReflection(env, db, {
    tenantId, ...(cloudAgentRef ? { cloudAgentRef } : {}), executionId, taskRow, agentLabel,
    projectId: repoCtx?.projectId ?? null, prOpened, ciVerified, writtenPaths: [...writtenPaths],
  });

  // The run is terminal: its callback principal stops authenticating NOW, not at its
  // 24h expiry. Best-effort — the DB-state check on every callback already refuses a
  // terminal run; this is what makes the revocation visible in the principal row.
  await revokeRunPrincipal(db, tenantId, executionId)
    .catch((error) => reportCaughtError(error, { source: 'application/runtime/cloudFinalize.ts', operation: 'finalizeCloudRun', context: { logMessage: '[cloud-finalize] run principal revocation failed', details: { tenantId, executionId, error } } }));

  // The run opens its PR and ends: an unmerged PR is the designed outcome, never a failure — but
  // a PR that did not open after the run wrote code is (`prFailed`, reason in the output).
  return { ok: !prFailed, noChanges, prOpened, output: output + unverifiedNote + prFailedNote };
}
