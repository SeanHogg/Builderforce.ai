/**
 * executionEvidence — the vocabulary that turns a run's EXISTING tool-audit trail into
 * ledger evidence (AE-20), plus the one writer the approval gate was missing (AE-19).
 *
 * WHY A REGISTRY AND NOT NEW WRITERS. Every run already records its execution events in
 * `tool_audit_events`, keyed by `execution_id`, through the single tool-audit writer
 * (`insertToolAudit`, via `recordCloudToolEvent`): the dispatcher writes `runtime.dispatch`,
 * CI ingestion writes `build.result`, the finish gates write `finish.blocked`, the PR
 * adopter writes `pr_ready_for_review` and finalize writes `pr_opened` / `pr_skipped` /
 * `run.deliverable_evidence`. The ticket ledger simply never read them. So this module
 * classifies those tool names by stage, and the ledger widens its EXISTING run-scoped
 * read (one `execution_id IN (…)` query per ticket) to include them. Adding a stage's
 * event is one row here, never a branch in the reader.
 *
 * Independent review is ALSO evidenced by `ticket_role_signoffs`, which the ledger already
 * reads as `signoff_recorded`; the run-scoped review row here is the PR hand-off.
 */
import type { Db } from '../../infrastructure/database/connection';
import { recordCloudToolEvent } from '../runtime/cloudToolEvents';

/** The lifecycle stage an execution event evidences. */
export type ExecutionEvidenceStage = 'dispatch' | 'checks' | 'review' | 'delivery';

/** `tool_audit_events.tool_name` → stage, for every run-scoped evidence row. Data, not branches. */
export const EXECUTION_EVIDENCE_STAGE_BY_TOOL: Readonly<Record<string, ExecutionEvidenceStage>> = {
  'runtime.dispatch': 'dispatch',
  'build.result': 'checks',
  security_scan: 'checks',
  'finish.blocked': 'checks',
  pr_ready_for_review: 'review',
  'ci.draft_pr': 'delivery',
  pr_opened: 'delivery',
  pr_opened_spanning: 'delivery',
  pr_mergeability: 'delivery',
  pr_skipped: 'delivery',
  'run.deliverable_evidence': 'delivery',
};

/** The tool names the ledger's run-scoped read includes for evidence. */
export const EXECUTION_EVIDENCE_TOOLS: readonly string[] = Object.keys(EXECUTION_EVIDENCE_STAGE_BY_TOOL);

/** The stage a tool-audit row evidences, or null when it is not execution evidence. PURE. */
export function executionEvidenceStage(toolName: string): ExecutionEvidenceStage | null {
  return Object.prototype.hasOwnProperty.call(EXECUTION_EVIDENCE_STAGE_BY_TOOL, toolName)
    ? EXECUTION_EVIDENCE_STAGE_BY_TOOL[toolName]!
    : null;
}

/**
 * A human decided a run's approval gate. Keyed `task:<id>` beside
 * `auto_run_awaiting_approval`, so the ledger's existing decision read shows the hold
 * AND its release (who decided, under which role, which run it started).
 */
export const AUTO_RUN_APPROVAL_DECIDED_TOOL = 'auto_run_approval_decided';

export interface ApprovalDecisionEvidence {
  tenantId: number;
  taskId: number;
  approvalId: string;
  status: 'approved' | 'rejected';
  /** The AUTHENTICATED decider (session user id) — never a body field. */
  reviewedBy: string;
  /** The decider's session role at decision time. */
  reviewerRole: string;
  /** The run the approval resumed, when it started one. */
  startedExecutionId: number | null;
  startRefusal: string | null;
}

/** Record a gate decision on the ticket's ledger. Best-effort like every tool-audit write. */
export async function recordApprovalDecisionEvidence(db: Db, e: ApprovalDecisionEvidence): Promise<void> {
  const outcome = e.startedExecutionId != null
    ? `resumed as run #${e.startedExecutionId}`
    : `run not started${e.startRefusal ? `: ${e.startRefusal}` : ''}`;
  await recordCloudToolEvent(db, {
    tenantId: e.tenantId,
    cloudAgentRef: `user:${e.reviewedBy}`,
    executionId: e.startedExecutionId,
    sessionKey: `task:${e.taskId}`,
    toolName: AUTO_RUN_APPROVAL_DECIDED_TOOL,
    category: 'planning',
    detail: {
      taskId: e.taskId, approvalId: e.approvalId, status: e.status,
      reviewedBy: e.reviewedBy, reviewerRole: e.reviewerRole,
      startedExecutionId: e.startedExecutionId,
    },
    result: `Approval ${e.approvalId} ${e.status} by ${e.reviewerRole} ${e.reviewedBy}; ${outcome}.`,
    resultCap: 300,
  });
}
