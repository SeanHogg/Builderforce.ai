/**
 * APPLY AN APPROVED CANVAS EDIT — what approving an assigned agent's request does.
 *
 * It runs the stored call through the same use case the agent's own calls use, so nothing is skipped: the approver must be an
 * editor of that board (a workspace manager who is not on it cannot approve a change they cannot see), the agent must still be
 * assigned, and its access is decided again on the board as it is now. Only the objects the request listed count as approved.
 */
import type { Db } from '../../../infrastructure/database/connection';
import type { Env } from '../../../env';
import type { CanvasEditRequest } from '../../../domain/approval/canvasEditApproval';
import { refusedRoomsIn } from '../../creation/storedRoomGuard';
import { runAgentCanvasTool, type RunAgentCanvasToolInput } from '../runAgentCanvasTool';
import { findSessionAgents } from './sessionAgentAssignments';
import { recordCanvasStep } from './runs/canvasToolInRun';

export interface ApprovedCanvasEdit {
  tenantId: number;
  approverId: string;
  request: CanvasEditRequest;
}

const NO_LONGER_ASSIGNED = 'The agent is no longer assigned to this session, so its change was not applied. Reject the request.';

export async function applyApprovedCanvasEdit(db: Db, env: Env, { tenantId, approverId, request }: ApprovedCanvasEdit): Promise<{ ok: true } | { ok: false; error: string }> {
  const assigned = await findSessionAgents(db, env, { tenantId, sessionId: request.sessionId }, [request.agentRef]);
  if (assigned.length !== 1) return { ok: false, error: NO_LONGER_ASSIGNED };

  const input: RunAgentCanvasToolInput = {
    tenantId,
    sessionId: request.sessionId,
    userId: approverId,
    tool: request.tool,
    args: request.args,
    agent: { id: request.agentRef, ...(request.agentName ? { name: request.agentName } : {}), ...(request.runId !== null ? { runId: request.runId } : {}) },
    approved: { objectIds: request.objectIds, creates: request.creates },
  };
  const outcome = await runAgentCanvasTool(db, env, input);
  if (request.runId !== null) await recordCanvasStep(db, tenantId, request.runId, input, outcome);

  if (outcome.status === 'refused') {
    return {
      ok: false,
      error: outcome.code === 'not_found'
        ? 'You need to be an editor of this session to approve a change in it.'
        : outcome.code === 'awaiting_approval'
          ? 'The board changed since this was asked, and the change now reaches objects you were not shown. A new request was raised; reject this one.'
          : outcome.reason,
    };
  }
  // The tool itself can turn the call down (the object is gone, a required field is missing): that is not an applied change.
  if (outcome.result.ok === false) return { ok: false, error: String(outcome.result.error ?? 'The change could not be applied to the board as it is now.') };
  // A room kept its stored design: what was approved is not what the board now holds.
  const [kept] = refusedRoomsIn(outcome.result);
  if (kept) return { ok: false, error: `${kept.error} The rest of the change was saved. Reject the request.` };
  return { ok: true };
}
