/**
 * WHO MAY DECIDE AN APPROVAL, BY ACTION TYPE — the rule `decideApproval` asks before anything changes.
 *
 * An approval is the workspace's to decide unless its action type has a row here: a manager holding `approval:approve` approves or
 * rejects, a developer answers a question, and a self-owned request is its owner's. A kind whose decision belongs to other people
 * adds a row, not a branch in the decision path.
 */
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { PERMISSIONS } from '../../domain/permissions/permissionRegistry';
import { CANVAS_EDIT_ACTION, readCanvasEditRequest } from '../../domain/approval/canvasEditApproval';
import { isAnswerableKind, normalizeRequestKind } from '../../domain/approval/requestKind';
import { isSelfOwnedApproval } from '../../domain/approval/selfOwned';
import { TenantRole, hasMinRole, type RoleRefusalFields } from '../../domain/shared/types';
import { roleRefusalBody } from '../../domain/shared/roleRefusal';
import { requireSessionRole } from '../creation/sessionAccess';
import { memberHasPermission } from '../rbac/effectivePermissions';
import type { ApprovalDecisionStatus, ApprovalRow } from './approvalDecisionHandlers';

export interface ApprovalDecider {
  userId: string;
  role: string;
  isManager: boolean;
  /** The caller is an agent or a machine acting as itself, not a person. */
  isAgent?: boolean;
}

export interface DecisionRequest {
  tenantId: number;
  approval: Pick<ApprovalRow, 'actionType' | 'metadata'>;
  status: ApprovalDecisionStatus;
  actor: ApprovalDecider;
}

export type DeciderRefusal = { error: string } & Partial<RoleRefusalFields>;

/** Null when `actor` may decide, else why not. */
type DeciderRule = (db: Db, env: Env, request: DecisionRequest) => Promise<DeciderRefusal | null>;

/**
 * The workspace's rule. Approving or rejecting is the governance action (it can start a billable run), so it takes a manager.
 * ANSWERING a question merely steers a run that is already approved, so it stays at the developer tier.
 */
const workspaceRule: DeciderRule = async (db, env, { tenantId, approval, status, actor }) => {
  if (!hasMinRole(actor.role, TenantRole.DEVELOPER)) return roleRefusalBody(TenantRole.DEVELOPER, { caller: actor.role });
  if (status === 'answered' || isSelfOwnedApproval(approval.actionType)) return null;
  if (!actor.isManager) return roleRefusalBody(TenantRole.MANAGER, { action: 'approve or reject a request' });
  const mayApprove = await memberHasPermission(db, tenantId, actor.userId, actor.role, PERMISSIONS.APPROVAL_APPROVE, env);
  return mayApprove ? null : { error: `Requires the '${PERMISSIONS.APPROVAL_APPROVE}' permission` };
};

/**
 * A change an assigned agent asks to make to a board: whoever may make it themselves decides it, which is an editor of that board,
 * read fresh. A manager may still turn one down from the workspace queue. Applying it takes an editor whoever approves
 * (`applyApprovedCanvasEdit`).
 */
const boardEditorRule: DeciderRule = async (db, env, request) => {
  const { tenantId, approval, actor } = request;
  const edit = readCanvasEditRequest(approval);
  if (actor.isAgent || actor.userId === edit?.agentRef) return { error: 'An agent\'s change is decided by a person.' };
  const board = edit && await requireSessionRole(db, edit.sessionId, tenantId, actor.userId, 'editor', env);
  if (board && board.session.tenantId === tenantId) return null;
  return await workspaceRule(db, env, request) ? { error: 'Only an editor of this session or a workspace manager can decide this change.' } : null;
};

const RULES: ReadonlyMap<string, DeciderRule> = new Map([[CANVAS_EDIT_ACTION, boardEditorRule]]);
/** The action types decided request by request. For every other, one request's answer holds for all of its kind and action type. */
export const DECIDED_PER_REQUEST: readonly string[] = [...RULES.keys()];

/** Why `request.actor` may not decide this approval, or null when they may. */
export function decisionRefusal(db: Db, env: Env, request: DecisionRequest): Promise<DeciderRefusal | null> {
  return (RULES.get(request.approval.actionType) ?? workspaceRule)(db, env, request);
}

/**
 * The requests `actor` may decide: answer, when they are questions, else approve. The same rule as {@link decisionRefusal}. The
 * workspace's rule reads only the action type and the status, so it is asked once for all rows that share them, not once a row.
 */
export async function decidableBy<T extends Pick<ApprovalRow, 'id' | 'kind' | 'actionType' | 'metadata'>>(
  db: Db, env: Env, tenantId: number, actor: ApprovalDecider, rows: readonly T[],
): Promise<T[]> {
  const asked = new Map<string, Promise<DeciderRefusal | null>>();
  const refusals = rows.map((approval) => {
    const status = isAnswerableKind(normalizeRequestKind(approval.kind)) ? 'answered' as const : 'approved' as const;
    const key = RULES.has(approval.actionType) ? approval.id : `${status}:${approval.actionType}`;
    const answer = asked.get(key) ?? decisionRefusal(db, env, { tenantId, approval, status, actor });
    asked.set(key, answer);
    return answer;
  });
  const refused = await Promise.all(refusals);
  return rows.filter((_, index) => refused[index] === null);
}
