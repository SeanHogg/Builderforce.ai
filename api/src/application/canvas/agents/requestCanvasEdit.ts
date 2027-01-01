/**
 * ASK A PERSON FIRST — an assigned agent's change that its access sends to a person, raised as an approval.
 *
 * It goes through the one approval record (`requestApproval`): the call is stored whole on the request and applied by the
 * approval's own handler (`applyApprovedCanvasEdit`). The same call asked again while its request waits answers that request
 * instead of raising another, so an agent that retries does not fill the queue.
 */
import { policyGateCallKey } from '@builderforce/agent-tools';
import type { CanvasAgentToolKey } from '@builderforce/creation-canvas-contract';
import type { Db } from '../../../infrastructure/database/connection';
import type { Env } from '../../../env';
import { CANVAS_EDIT_ACTION, type CanvasEditRequest } from '../../../domain/approval/canvasEditApproval';
import { stableStringify } from '../../../domain/shared/stableStringify';
import { DAY_MS } from '../../../domain/shared/time';
import { pendingCanvasEdits } from '../../approval/canvasEditRequests';
import { requestApproval } from '../../approval/requestApproval';
import type { CanvasTouch } from './applyAsAssignedAgent';

/** A request nobody answers stops waiting after this: the board has moved on. */
const CANVAS_EDIT_EXPIRES_AFTER_MS = 7 * DAY_MS;

export interface CanvasEditAsk {
  tenantId: number;
  sessionId: string;
  /** The person the agent works under; named as the requester. */
  personId: string;
  agentRef: string;
  agentName: string;
  tool: CanvasAgentToolKey;
  args: unknown;
  needs: CanvasTouch;
  runId: number | null;
}

/** What the approver reads. It names no board content: this text also goes to the team's notification channels. */
function describe(ask: CanvasEditAsk): string {
  const { objectIds, creates } = ask.needs;
  const on = [
    ...(objectIds.length > 0 ? [`${objectIds.length} ${objectIds.length === 1 ? 'object' : 'objects'}`] : []),
    ...(creates ? ['a new object'] : []),
  ].join(' and ');
  return `${ask.agentName} asks to use ${ask.tool}${on ? ` on ${on}` : ''} in a canvas session.`;
}

export async function requestCanvasEdit(db: Db, env: Env, ask: CanvasEditAsk): Promise<{ approvalId: string } | { error: string }> {
  const args = ask.args !== null && typeof ask.args === 'object' && !Array.isArray(ask.args) ? ask.args as Record<string, unknown> : {};
  const request: CanvasEditRequest = {
    sessionId: ask.sessionId.toLowerCase(),
    agentRef: ask.agentRef,
    agentName: ask.agentName,
    tool: ask.tool,
    args,
    objectIds: ask.needs.objectIds,
    creates: ask.needs.creates,
    callKey: policyGateCallKey(ask.agentRef, ask.tool, args),
    runId: ask.runId,
  };
  const waiting = (await pendingCanvasEdits(db, ask.tenantId, request.sessionId))
    // The key is a short hash, so the arguments are compared too: a person's answer is never spent on another call.
    .find((pending) => pending.request.callKey === request.callKey && stableStringify(pending.request.args) === stableStringify(args));
  if (waiting) return { approvalId: waiting.row.id };

  const raised = await requestApproval(db, env, {
    tenantId: ask.tenantId,
    agentHostId: null,
    callerUserId: ask.personId,
    requestedBy: ask.personId,
    kind: 'approval',
    actionType: CANVAS_EDIT_ACTION,
    description: describe(ask),
    metadata: request,
    expiresAt: Date.now() + CANVAS_EDIT_EXPIRES_AFTER_MS,
    raisedByServer: true,
  });
  return raised.ok ? { approvalId: raised.approvalId } : { error: raised.error };
}
