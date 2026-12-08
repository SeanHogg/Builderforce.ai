/**
 * cloudFinalizePullRequest — the pull-request half of landing a finished cloud run: open (or adopt)
 * the run's PR, record it, stamp its mergeability, run its security step and note the merge grant
 * target; and open the PRs a multi-repo ticket owes in its OTHER repos. The run never merges
 * (PRD 48 §4.3). Split out of `cloudFinalize.ts`.
 */
import { integrationCredentialSecret } from '../integrations/integrationCredentialSecret';
import { reportCaughtError, reportedFallback } from '../observability/caughtErrorReporter';
import { eq } from 'drizzle-orm';
import { type TicketRepoContext } from '../repos/commitFileAsPendingChange';
import { recordTaskPullRequest } from '../repos/recordTaskPullRequest';
import { openTaskRepoSetPullRequests } from '../repos/openTaskPullRequest';
import { recordCloudToolEvent } from './cloudToolEvents';
import { openOrAdoptRunPr } from './openOrAdoptRunPr';
import { getPullRequestDetail } from '../repos/getPullRequestDetail';
import { mergeabilityRecord, stampExecutionPrMergeability } from './prMergeability';
import { providerAuthFromText, PROVIDER_REAUTH_PROMPT } from './providerAuthFailure';
import { runPullRequestText } from './runPullRequestText';
import type { Env } from '../../env';
import { recordTypedExecutionClaim } from '../provenance/finishClaimService';
import { type Db } from '../../infrastructure/database/connection';
import { tasks } from '../../infrastructure/database/schema';
import { gateRunPullRequest } from './cloudFinalizeSecurity';
import { findOpenPullRequestByTask } from '../repos/recordPullRequestRow';
import type { summarizeDeliverablePaths } from '../delivery/deliverableEvidence';

/** GAP-D4: the typed pr_skipped reason for a run with no bound repository. */
const PR_SKIPPED_NO_REPOSITORY = 'no_repository';

/** What opening the run's PR left behind — the facts the rest of finalize reads. */
export interface RunPullRequestOutcome {
  prOpened: boolean;
  mergeNote: string;
  /** When files were produced but no PR ends up open, WHY — so the summary / timeline explains it. */
  noPrReason: string;
  credentialRefused: boolean;
  /** A person's merge grant on this run (PRD 48 §4.6): the PR it would bind. */
  grantTarget: { prRowId: string; headSha: string | null } | null;
  /** The PR this finalize opened, so the rollback snapshot records exactly what a revert would close. */
  openedPrNumber: number | null;
  openedPrUrl: string | null;
  openedPrRowId: string | null;
}

export async function openRunPullRequest(
  env: Env,
  db: Db,
  a: {
    tenantId: number;
    cloudAgentRef: string | undefined;
    executionId: number;
    taskRow: { id: number; title: string };
    agentLabel: string;
    repoCtx: TicketRepoContext | null;
    writtenPaths: Set<string>;
    cancelled: boolean;
    ciVerified: boolean;
    /** Whether the ticket's evidence allows a PR at all. */
    prExpected: boolean;
    evidenceKind: ReturnType<typeof summarizeDeliverablePaths>['kind'];
  },
): Promise<RunPullRequestOutcome> {
  const { tenantId, cloudAgentRef, executionId, taskRow, agentLabel, repoCtx, writtenPaths, cancelled, ciVerified, prExpected } = a;
  let prOpened = false;
  let mergeNote = '';
  let noPrReason = '';
  let credentialRefused = false;
  let grantTarget: { prRowId: string; headSha: string | null } | null = null;
  let openedPrNumber: number | null = null;
  let openedPrUrl: string | null = null;
  let openedPrRowId: string | null = null;
  // Atomic single-PR claim (0140), via the ONE task PR-open step the Done-drag path
  // also uses (`openClaimedPullRequest`): claim BEFORE the external create so this
  // inline run-end finalize can't open a duplicate PR alongside a concurrent human
  // Done-drag. Lost claim => another path is opening the PR; skip everything below
  // and treat it as "PR exists". A failed create has already released the claim.
  const prText = runPullRequestText({ taskId: taskRow.id, taskTitle: taskRow.title, agentLabel, writtenPaths, ciVerified });
  // The run's own early draft is adopted here too (a lost claim, or a dead claim's unrecorded draft).
  const { opened, ownDraft } = await openOrAdoptRunPr(db, {
    tenantId, cloudAgentRef, executionId, taskId: taskRow.id, repoCtx, open: prExpected, text: prText,
  });
  if (repoCtx && opened && !('claimLost' in opened)) {
    const pr = opened;
    prOpened = pr.ok;
    if (!pr.ok) {
      credentialRefused = providerAuthFromText(pr.reason) !== null;
      noPrReason = credentialRefused ? PROVIDER_REAUTH_PROMPT : pr.reason;
    }

    // Record the PR row so the in-product Pull Request tab / approval flow can act on it. It is
    // ALWAYS recorded 'open': 'merged' is stamped only once a merge has actually happened. Keep the
    // row id so the security step can link its scans to it and the immediate-merge branch can stamp
    // its merge SHA (which correlates the post-merge build back to this task).
    let prRowId: string | null = null;
    if (pr.ok) {
      openedPrNumber = pr.number;
      openedPrUrl = pr.url;
      // Always recorded 'open': a PR is 'merged' only once a merge has actually happened
      // (`markPullRequestMergedById` below), and the security gate may still hold it open.
      // The early draft's row + stamp were written when it opened; otherwise the row AND the task's PR stamp are one write.
      const prRow = ownDraft ? { id: ownDraft.rowId } : await recordTaskPullRequest(db, {
        tenantId, segmentId: repoCtx.segmentId, projectId: repoCtx.projectId, repoId: repoCtx.repoId,
        taskId: taskRow.id, provider: repoCtx.provider, number: pr.number, url: pr.url,
        branchName: repoCtx.branch, baseBranch: repoCtx.base, status: 'open',
      }).catch(() => null);
      prRowId = prRow?.id ?? null;
      openedPrRowId = prRowId;
      // MK-09-W6: record whether this PR merges cleanly against its base. Unknown
      // (provider still computing) is recorded as not clean, never omitted.
      if (prRowId) {
        const detail = await getPullRequestDetail(env, prRowId, new Date().toISOString(), {
          provider: repoCtx.provider, host: repoCtx.host, owner: repoCtx.owner, repo: repoCtx.repo,
          token: repoCtx.token, number: pr.number,
        }).catch(reportedFallback(null, { source: 'application/runtime/cloudFinalizePullRequest.ts', operation: 'finalizeCloudRun.pullRequestDetail', context: { tenantId, executionId } }));
        if (detail) {
          const record = mergeabilityRecord(detail);
          // The stamp is advisory: a failed read or write is reported and finalize carries on to the security step.
          try {
            await stampExecutionPrMergeability(db, tenantId, executionId, record);
          } catch (error) {
            reportCaughtError(error, { source: 'application/runtime/cloudFinalizePullRequest.ts', operation: 'finalizeCloudRun.mergeability', context: { tenantId, executionId } });
          }
          await recordCloudToolEvent(db, {
            tenantId, cloudAgentRef, executionId,
            toolName: 'pr_mergeability', category: 'tool',
            detail: { ...record, number: pr.number },
            result: record.mergesCleanly
              ? `PR #${pr.number} merges cleanly against its base`
              : `PR #${pr.number} mergeability: ${record.mergeableState ?? 'unknown'}`,
          });
        }
      }
    }

    if (!pr.ok || !prRowId) await db.update(tasks) // no PR / no row for it: the branch (and any PR that did open) is still stamped
      .set({ gitBranch: repoCtx.branch, ...(pr.ok ? { githubPrUrl: pr.url, githubPrNumber: pr.number } : {}), updatedAt: new Date() })
      .where(eq(tasks.id, taskRow.id))
      .catch((error) => reportCaughtError(error, { source: "application/runtime/cloudFinalizePullRequest.ts", operation: "finalizeCloudRun", context: { logMessage: '[cloud-finalize] task PR metadata update failed', details: { tenantId, executionId, taskId: taskRow.id, error } } }));

    // SECURITY STEP (PRD 08 §10): scan + review the PR now, so the verdict the merge sweep reads is
    // already recorded for this head (see cloudFinalizeSecurity: fails closed on a PR that is not recorded).
    const verdict = await gateRunPullRequest(env, db, { tenantId, cloudAgentRef, executionId, agentLabel, repoCtx, pr, prRowId });

    // PRD 48 §4.6 — a person's merge grant on THIS run binds to the PR this run opened. Bound after
    // the branch listing, which is what proves the head is the run's own last commit.
    if (prOpened && prRowId) grantTarget = { prRowId, headSha: verdict.headSha };

    // THE RUN NEVER MERGES (PRD 48 §4.3). It opens its PR and ends; the PR merge sweep
    // (`repos/prMergeSweep.ts`) is the single merge writer and merges by the PROJECT's settings
    // (`allowAutoMerge`, `prMergePolicy`, `requireSignoffToComplete`, the security verdict).
    mergeNote = prOpened ? ` — opened a PR into \`${repoCtx.base}\` (the project's merge settings decide whether and when it merges)` : '';
    await recordCloudToolEvent(db, {
      tenantId, cloudAgentRef, executionId,
      toolName: 'pr_opened', category: 'tool',
      detail: { base: repoCtx.base, head: repoCtx.branch },
      result: prOpened ? `opened PR #${pr.ok ? pr.number : ''} — merge follows the project's settings` : `pr failed: ${noPrReason}`.slice(0, 300),
    });
    if (prOpened) await recordTypedExecutionClaim(db, { tenantId, executionId, kind: 'delivery', statement: `Opened pull request #${pr.ok ? pr.number : ''}; the project's merge settings decide the merge.` });
  } else if (repoCtx && opened && 'claimLost' in opened && prExpected) {
    // A RE-RUN on a ticket whose PR is already open: the claim is lost because the PR exists, and
    // this run pushed onto its branch. A grant on this run binds THAT PR (PRD 48 §4.6), pinned
    // to the commit this run pushed — never voided as "no pull request".
    const existing = await findOpenPullRequestByTask(db, tenantId, taskRow.id, repoCtx.branch)
      .catch((error) => {
        reportCaughtError(error, { source: 'application/runtime/cloudFinalizePullRequest.ts', operation: 'finalizeCloudRun.existingPr', context: { tenantId, executionId } });
        return null;
      });
    if (existing && existing.status !== 'closed') grantTarget = { prRowId: existing.id, headSha: null };
  } else if (!repoCtx && !cancelled) {
    // GAP-D4: every no-repo run ends pr_skipped: no_repository — including a run
    // that wrote nothing. Never a failure and never needs_host. The event reason
    // is the typed token; repoMiss stays operator detail, not the reason.
    noPrReason = PR_SKIPPED_NO_REPOSITORY;
  } else if (!cancelled && a.evidenceKind === 'docs_only' && !prExpected) {
    noPrReason = 'documentation_only';
  }
  return { prOpened, mergeNote, noPrReason, credentialRefused, grantTarget, openedPrNumber, openedPrUrl, openedPrRowId };
}

// ── MULTI-REPO SPANNING (0956) ─────────────────────────────────────────────
// The primary repo's PR (above) is unchanged. A task bound to a repo SET may
// also have committed to OTHER repos; each of those has its own branch and earns
// its own PR — but only if it actually received writes. `openTaskRepoSetPullRequests`
// reads the per-binding write counter, so a bound repo the agent never touched
// opens nothing. Returns '' for every single-repo task (the overwhelming case).
export async function openSpanningPullRequests(
  env: Env,
  db: Db,
  a: {
    tenantId: number;
    cloudAgentRef: string | undefined;
    executionId: number;
    taskRow: { id: number; title: string };
    agentLabel: string;
    repoCtx: TicketRepoContext | null;
    ciVerified: boolean;
  },
): Promise<string> {
  const { tenantId, cloudAgentRef, executionId, taskRow, agentLabel, repoCtx, ciVerified } = a;
  const spanning = await openTaskRepoSetPullRequests(
    db, integrationCredentialSecret(env), tenantId, taskRow.id, repoCtx?.repoId ?? null,
    {
      title: `Task #${taskRow.id}: ${taskRow.title}`,
      body: `Changes for task #${taskRow.id}, by ${agentLabel} (this ticket spans multiple repositories).

${ciVerified
          ? '> ✅ **CI was green in-run** on the ticket-branch HEAD. Re-check CI on this PR before merge.'
          : '> ⚠ **Not verified in-agent.** CI on this PR is the source of truth.'}`,
    },
  ).catch((error) => {
    reportCaughtError(error, { source: 'application/runtime/cloudFinalizePullRequest.ts', operation: 'finalizeCloudRun', context: { logMessage: '[cloud-finalize] spanning PR open failed', details: { tenantId, executionId, taskId: taskRow.id, error } } });
    return [];
  });
  if (spanning.length === 0) return '';
  await recordCloudToolEvent(db, {
    tenantId, cloudAgentRef, executionId,
    toolName: 'pr_opened_spanning', category: 'tool',
    detail: { repos: spanning.map((p) => p.slug) },
    result: spanning.map((p) => (p.url ? `${p.slug} #${p.number}` : `${p.slug}: ${p.error}`)).join('; ').slice(0, 300),
  });
  return ` Also opened ${spanning.filter((p) => p.url).length} PR(s) in ${spanning.map((p) => p.slug).join(', ')}.`;
}
