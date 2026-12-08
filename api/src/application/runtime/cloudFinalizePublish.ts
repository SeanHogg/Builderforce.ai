/**
 * cloudFinalizePublish — what finalize says OUTWARD about a finished run: the Evermind
 * contribution, the deliverable-evidence timeline event, the PR check run and the PR conversation
 * summary. All best-effort — none may change the run's own outcome. Split out of `cloudFinalize.ts`.
 */
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { type TicketRepoContext } from '../repos/commitFileAsPendingChange';
import { publishAgentRunVerdict } from '../checks/publishTaskVerdict';
import { postRepoPrComment } from '../repos/postPrComment';
import { contributeTextToProjectEverminds } from '../llm/projectEvermind';
import { finalizeLearnWeight } from './outcomeScore';
import { recordCloudToolEvent } from './cloudToolEvents';
import { resolveAppBaseUrl } from '../../env';
import type { Env } from '../../env';
import { recordTypedExecutionClaim } from '../provenance/finishClaimService';
import { inspectOutboundContent } from '../trust/trustService';
import { type Db } from '../../infrastructure/database/connection';
import type { summarizeDeliverablePaths } from '../delivery/deliverableEvidence';

export async function publishFinalizedRun(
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
    evidence: ReturnType<typeof summarizeDeliverablePaths>;
    /** The run's summary (before the caveat notes below). */
    output: string;
    prOpened: boolean;
    prFailed: boolean;
    openedPrNumber: number | null;
    unverifiedNote: string;
    prFailedNote: string;
  },
): Promise<void> {
  const { tenantId, cloudAgentRef, executionId, taskRow, agentLabel, repoCtx, writtenPaths, cancelled, evidence, output, prOpened, prFailed, openedPrNumber, unverifiedNote, prFailedNote } = a;

  // Unified learning: contribute this run's output to the project's Evermind. The
  // coordinator adapts+diffs+merges IN ITS ALARM, so this finalize (a CF Worker/DO
  // with a tight CPU budget) pays NO training cost — it just enqueues the text. The
  // same door IDE + on-prem post to; the coordinator gates seeded/frozen itself.
  // Best-effort, never affects the run outcome. [[evermind-learning-architecture]]
  if (repoCtx?.projectId && !cancelled && output.trim().length >= 20) {
    // Thread the task title as the teacher prompt so a pinned frontier teacher learns
    // (task → ideal answer), not just a refinement of this run's output. Weight the
    // contribution by run QUALITY (opened > wrote-files > no-op) instead of the old
    // text-length proxy. A run never merges (PRD 48): `scoreRunOutcome` grades the merge.
    const learnWeight = finalizeLearnWeight({
      prOpened, producedChanges: writtenPaths.size > 0,
    });
    // Fan out to EVERY live Evermind this project targets (its own head + the IDE builds
    // grouped under it), not just the one projectId — the same resolver the chat learn
    // gate uses, so a cloud run contributes to all the project's Everminds. Best-effort.
    await contributeTextToProjectEverminds(env, db, tenantId, repoCtx.projectId, output, learnWeight, taskRow.title)
      .catch((error) => reportCaughtError(error, { source: "application/runtime/cloudFinalizePublish.ts", operation: "finalizeCloudRun", context: { logMessage: '[cloud-finalize] Evermind contribution failed', details: { tenantId, executionId, projectId: repoCtx.projectId, error } } }));
  }

  // Publish this run's outcome onto the PR itself so a reviewer on github.com
  // sees the verdict where the merge decision is actually made — previously the
  // agent's result existed only in the Builderforce UI. Rides the same terminal
  // chokepoint as everything else here, so BOTH cloud surfaces (durable DO and
  // container) get it from this one call site.
  //
  // Persist the categories with the run's timeline evidence.
  if (evidence.kind !== 'none') {
    await recordCloudToolEvent(db, {
      tenantId, cloudAgentRef, executionId,
      toolName: 'run.deliverable_evidence', category: 'run',
      detail: { kind: evidence.kind, ...evidence.counts },
      result: evidence.kind,
    });
  }
  // Publishes a Check Run when the tenant has the GitHub App installed, and
  // degrades to a commit status on a user token (the Checks API is App-only).
  // Strictly best-effort: annotating a PR must never change the run's outcome.
  if (writtenPaths.size > 0 || prOpened) {
    await publishAgentRunVerdict(env, db, tenantId, taskRow.id, {
      executionId,
      outcome: cancelled ? 'cancelled' : prFailed ? 'failed' : 'completed',
      // Reuse the run summary verbatim, including the unverified caveat — the
      // whole point of the check is that a reviewer sees what the agent claims
      // AND that it was not verified in-agent.
      summary: output + unverifiedNote + prFailedNote,
      filesChanged: [...writtenPaths],
      appBaseUrl: resolveAppBaseUrl(env),
    }).catch((error) => reportCaughtError(error, { source: "application/runtime/cloudFinalizePublish.ts", operation: "finalizeCloudRun", context: { logMessage: '[cloud-finalize] GitHub check publication failed', details: { tenantId, executionId, prNumber: openedPrNumber, error } } }));
  }

  // The check run above answers "green or red" in the merge box; it cannot carry
  // the narrative. Post the run summary onto the PR CONVERSATION too, so a
  // reviewer on github.com reads what the agent did — and the "not verified
  // in-agent" caveat — without leaving the review they're already in.
  //
  // Scoped to this executionId so a second agent pass on the same PR adds a
  // second summary, while a webhook redelivery or a retried finalize of THIS run
  // is deduped by the hidden marker. Strictly best-effort.
  if (prOpened && openedPrNumber != null && repoCtx?.repoId) {
    const files = [...writtenPaths];
    const fileBlock = files.length
      ? `\n\n**Files changed (${files.length})**\n${files.slice(0, 50).map((f) => `- \`${f}\``).join('\n')}${
          files.length > 50 ? `\n- …and ${files.length - 50} more` : ''
        }`
      : '';
    const runUrl = resolveAppBaseUrl(env) ? `\n\n[View the full run](${resolveAppBaseUrl(env)}/executions/${executionId})` : '';
    const comment = `### 🤖 ${agentLabel} — task #${taskRow.id}\n\n${output}${fileBlock}${unverifiedNote}${runUrl}`;
    const inspection = await inspectOutboundContent(db, { tenantId, executionId, seam: 'pull_request_comment', target: `${repoCtx.owner}/${repoCtx.repo}#${openedPrNumber}`, content: comment });
    if (inspection.ok) {
      await recordTypedExecutionClaim(db, { tenantId, executionId, kind: 'human_message', statement: output }).catch(() => ({ ok: false as const, error: 'claim failed' }));
      await postRepoPrComment(
        env, db, tenantId, repoCtx.repoId, openedPrNumber,
        comment,
        { kind: 'agent-run', scope: executionId },
      ).catch((error) => reportCaughtError(error, { source: "application/runtime/cloudFinalizePublish.ts", operation: "finalizeCloudRun", context: { logMessage: '[cloud-finalize] PR summary comment failed', details: { tenantId, executionId, prNumber: openedPrNumber, error } } }));
    }
  }
}
