/**
 * The cloud run's FINISH GATES — a COMPOSITION, with no policy of its own (PRD 35 WS3).
 *
 * What a `finish` must clear (live children, the reviewer verdict, the completeness self-review,
 * the changed-file source policy, branch CI, honesty, anti-stub, the structural completion claim)
 * is the one agent's (`@builderforce/agent-run` `policy/finish`), and so are the counters a durable
 * run carries between ticks. This module is what the CLOUD brings to it: the couplings the gates
 * need, built from the cloud's own dependencies (the repo, the CI poll, the placeholder scan, the
 * claim ledger, the child runs, the timeline) — {@link cloudFinishPorts} — and the same-signature
 * entry the cloud's call sites and tests have always used, which runs the agent's gates through them.
 */
import {
  finishGateSnapshot, initialFinishGateState, isInconclusiveFinishBlock,
  matchesRequiredReviewSignoff, missingReviewVerdictMessage,
  type FinishBlockReason, type FinishGatePorts, type FinishGateSnapshot, type RequiredReviewSignoff,
} from '@builderforce/agent-run';
import type { FinishGateState } from '@builderforce/agent-run';
import type { Db } from '../../../infrastructure/database/connection';
import type { TicketRepoContext } from '../../repos/commitFileAsPendingChange';
import { verifyWrittenFiles } from '../../repos/verifyWrittenFiles';
import { createRepoReadMemo, type RepoFileReader } from '../../repos/repoReadMemo';
import type { WrittenFileHashes } from './writtenFileHashes';
import { pollBranchCi, ciFinishDecision } from '../../ci/pollCommitCiStatus';
import { ciVerdictWithDraftPr, type DraftPrPorts } from '../../ci/draftPrForCi';
import { classifyDeliverablePaths } from '../../delivery/deliverableEvidence';
import { ticketEvidenceAllowsPullRequest } from '../../delivery/ticketPullRequestEvidence';
import { scanWrittenForPlaceholders } from '../../repos/scanForPlaceholders';
import { recordCodeCompletionClaim } from '../../provenance/finishClaimService';
import { absorbChildWrites, liveChildrenFinishBlock } from '../cloudChildRuns';
import { recordCloudToolEvent } from '../cloudToolEvents';

/** Whose run the gates' timeline rows belong to. */
interface CloudRunEvt { tenantId: number; cloudAgentRef?: string; executionId: number; taskId?: number }

export {
  finishGateSnapshot, initialFinishGateState, isInconclusiveFinishBlock, matchesRequiredReviewSignoff, missingReviewVerdictMessage,
};
export type { FinishBlockReason, FinishGateSnapshot, FinishGateState, RequiredReviewSignoff };

/** The couplings the agent's finish gates need, from the cloud's dependencies. */
export function cloudFinishPorts(a: {
  db: Db; evt: CloudRunEvt; repoCtx: TicketRepoContext | null; delegated: boolean;
  /** The run's per-file content hashes; a path a child rewrote is re-hashed from the branch. */
  writtenHashes?: WrittenFileHashes;
  /** The run's LIVE written set (shared with the provider and the containment footprint): paths a child committed join it as soon as they are absorbed. */
  writtenPaths?: Set<string>;
  /** Set for a run WITHOUT a sandbox: its branch CI is its only build, so a repo that builds only for a pull request gets the run's PR opened early as a draft (`draftPrForCi`). */
  noSandboxPr?: { ports: DraftPrPorts };
}): FinishGatePorts & { delegated: boolean } {
  const { db, evt, repoCtx } = a;
  const branch = repoCtx ? { ...repoCtx, ref: repoCtx.branch } : null;
  // One read per path for THIS attempt, shared by the child-write re-hash and the static validation (a later
  // attempt builds its own: the model edits between attempts).
  let branchRead: RepoFileReader | undefined;
  return {
    delegated: a.delegated,
    bound: repoCtx !== null,
    beginAttempt: () => { branchRead = branch ? createRepoReadMemo(branch) : undefined; },
    ...(branch && repoCtx ? {
      verify: (paths: readonly string[]) => verifyWrittenFiles(branch, new Set(paths), branchRead),
      pollBranchCi: async (counters: { pendingBlocks: number; failureBlocks: number }) => {
        const verdict = await pollBranchCi(repoCtx);
        const pr = a.noSandboxPr && (!a.writtenPaths || await ticketEvidenceAllowsPullRequest(
          db, evt.tenantId, evt.taskId, classifyDeliverablePaths(a.writtenPaths),
        )) ? a.noSandboxPr : undefined;
        return ciFinishDecision(pr ? await ciVerdictWithDraftPr(verdict, {
          ports: pr.ports,
        }) : verdict, counters);
      },
      scanPlaceholders: (paths: readonly string[]) => scanWrittenForPlaceholders(branch, new Set(paths)),
    } : {}),
    liveChildren: () => liveChildrenFinishBlock(db, evt.tenantId, evt.executionId),
    absorbChildWrites: async (paths: Set<string>) => {
      await absorbChildWrites(db, evt.tenantId, evt.executionId, repoCtx, paths, a.writtenHashes, branchRead);
      // The run's live written set learns what its children committed AT ONCE, so the footprint the containment limits
      // (`maxFiles`) measure is not short of it until the run ends.
      if (a.writtenPaths) for (const path of paths) a.writtenPaths.add(path);
    },
    recordClaim: (statement: string) => recordCodeCompletionClaim(db, { tenantId: evt.tenantId, executionId: evt.executionId, statement }),
    onBlocked: async (reason, _block, detail, result) => {
      await recordCloudToolEvent(db, { ...evt, toolName: 'finish.blocked', category: 'tool', detail: { reason, ...detail }, result });
    },
  };
}
