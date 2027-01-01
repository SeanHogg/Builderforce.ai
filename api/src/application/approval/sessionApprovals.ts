/**
 * WHAT IS WAITING FOR A PERSON IN ONE SESSION — the World's inbox.
 *
 * Two kinds of request belong to a session, and the workspace queue can name neither's session:
 *   canvas     an assigned agent's change to this board that asks first (`requestCanvasEdit`)
 *   cloud_run  a question or a gated call of a cloud run, on a ticket of a project this session is linked to
 *
 * Unlike the workspace queue, this read carries the change itself (`canvasEdit.args`): it is board content, and the caller has
 * just been checked against the board. Both are decided through `PATCH /api/approvals/:id`, and a cloud run's request is listed only
 * for somebody that route accepts the decision from (`decidableBy`): a board role says nothing about it. Not cached: it is an inbox,
 * and a decided request must be gone on the next read.
 */
import { and, desc, eq, gt, inArray, isNull, notInArray, or } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import type { Env } from '../../env';
import { approvals, creationSessionProjectLinks, executions, tasks } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { effectiveApprovalStatus } from '../../domain/approval/approvalExpiry';
import type { CanvasEditRequest } from '../../domain/approval/canvasEditApproval';
import { SELF_OWNED_ACTION_TYPES, isApprovalVisibleTo } from '../../domain/approval/selfOwned';
import { LIST_ROW_CAP } from '../../domain/shared/boundedInt';
import { isUuid } from '../../domain/shared/uuid';
import { requireSessionRole } from '../creation/sessionAccess';
import { resolveAgentIdentities } from '../brain/agentDisplayNames';
import { DECIDED_PER_REQUEST, decidableBy, type ApprovalDecider } from './approvalDeciders';
import { pendingCanvasEdits } from './canvasEditRequests';

export interface SessionApproval {
  id: string;
  source: 'canvas' | 'cloud_run';
  kind: string;
  actionType: string;
  description: string;
  status: 'pending';
  agentRef: string | null;
  agentName: string | null;
  createdAt: string;
  expiresAt: string | null;
  /** The ticket and project of a cloud run's request. */
  executionId: number | null;
  taskId: number | null;
  projectId: number | null;
  /** The change a `canvas` request would make. */
  canvasEdit: Pick<CanvasEditRequest, 'tool' | 'args' | 'objectIds' | 'creates' | 'runId'> | null;
}

type ApprovalRow = typeof approvals.$inferSelect;

const common = (row: ApprovalRow) => ({
  id: row.id, kind: row.kind, actionType: row.actionType, description: row.description, status: 'pending' as const,
  createdAt: row.createdAt.toISOString(), expiresAt: row.expiresAt?.toISOString() ?? null,
});

/** Pending requests of cloud runs on tickets in the session's linked projects that `viewer` may decide. */
async function cloudRunApprovals(db: Db, env: Env, tenantId: number, sessionId: string, viewer: ApprovalDecider): Promise<SessionApproval[]> {
  const linked = db.select({ projectId: creationSessionProjectLinks.projectId }).from(creationSessionProjectLinks)
    .where(eq(creationSessionProjectLinks.sessionId, sessionId));
  // Everything that keeps a request from the viewer is in the query, so the cap never hides one that is theirs behind ones that are not.
  const inScope = scopedToTenant(approvals, tenantId, eq(approvals.status, 'pending'), inArray(tasks.projectId, linked),
    notInArray(approvals.actionType, [...DECIDED_PER_REQUEST]),
    or(notInArray(approvals.actionType, [...SELF_OWNED_ACTION_TYPES]), eq(approvals.requestedBy, viewer.userId)),
    or(isNull(approvals.expiresAt), gt(approvals.expiresAt, new Date())));
  const types = await db.selectDistinct({ kind: approvals.kind, actionType: approvals.actionType }).from(approvals)
    .innerJoin(executions, eq(approvals.executionId, executions.id))
    .innerJoin(tasks, eq(executions.taskId, tasks.id))
    .where(inScope).limit(LIST_ROW_CAP);
  const decidable = await decidableBy(db, env, tenantId, viewer, types.map((type) => ({ ...type, id: '', metadata: null })));
  if (decidable.length === 0) return [];
  const rows = await db
    .select({ approval: approvals, taskId: tasks.id, projectId: tasks.projectId })
    .from(approvals)
    .innerJoin(executions, eq(approvals.executionId, executions.id))
    .innerJoin(tasks, eq(executions.taskId, tasks.id))
    .where(and(inScope, or(...decidable.map(({ kind, actionType }) => and(eq(approvals.kind, kind), eq(approvals.actionType, actionType))))))
    .orderBy(desc(approvals.createdAt))
    .limit(LIST_ROW_CAP);
  const waiting = rows.filter(({ approval }) => isApprovalVisibleTo(approval, viewer.userId) && effectiveApprovalStatus(approval) === 'pending');
  const names = await resolveAgentIdentities(db, tenantId, waiting.flatMap(({ approval }) => approval.cloudAgentRef ?? []));
  return waiting.map(({ approval, taskId, projectId }) => ({
    ...common(approval), source: 'cloud_run', agentRef: approval.cloudAgentRef,
    agentName: approval.cloudAgentRef ? names.get(approval.cloudAgentRef)?.name ?? null : null,
    executionId: approval.executionId, taskId, projectId, canvasEdit: null,
  }));
}

/** The session's pending requests, newest first; null when the caller cannot open the session. */
export async function listSessionApprovals(db: Db, env: Env, tenantId: number, viewer: ApprovalDecider, sessionId: string): Promise<SessionApproval[] | null> {
  const access = isUuid(sessionId) ? await requireSessionRole(db, sessionId, tenantId, viewer.userId, 'viewer', env) : null;
  if (!access) return null;
  const { id, tenantId: boardTenantId } = access.session;
  const [edits, cloudRuns] = await Promise.all([
    pendingCanvasEdits(db, boardTenantId, id),
    // A decision is looked up in the caller's own workspace, so another workspace's runs are not theirs to decide.
    boardTenantId === tenantId ? cloudRunApprovals(db, env, tenantId, id, viewer) : [],
  ]);
  const canvas = edits.map(({ row, request }): SessionApproval => ({
    ...common(row), source: 'canvas', agentRef: request.agentRef, agentName: request.agentName,
    executionId: null, taskId: null, projectId: null,
    canvasEdit: { tool: request.tool, args: request.args, objectIds: request.objectIds, creates: request.creates, runId: request.runId },
  }));
  return [...canvas, ...cloudRuns].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
