/**
 * The pending canvas-edit approvals of ONE session. `approvals` has no session column and its metadata is text, so the query
 * narrows by action and status and the parsed request decides: a row whose metadata merely contains the id is not this
 * session's.
 */
import { and, count, desc, eq, gt, isNull, like, or, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { approvals } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { effectiveApprovalStatus } from '../../domain/approval/approvalExpiry';
import { CANVAS_EDIT_ACTION, readCanvasEditRequest, type CanvasEditRequest } from '../../domain/approval/canvasEditApproval';
import { LIST_ROW_CAP } from '../../domain/shared/boundedInt';

export interface PendingCanvasEdit {
  row: typeof approvals.$inferSelect;
  request: CanvasEditRequest;
}

/**
 * The session of a canvas-edit approval. `approvals` has no session column and its metadata is text; the request is written by the
 * server with `sessionId` as its first key, so the first match is the session itself and never an id inside the change it carries.
 */
export const canvasEditSessionId = sql<string | null>`substring(${approvals.metadata} from '"sessionId":"([0-9a-f-]{36})"')`;

/** Whether the approval is a canvas change that still waits for a person. An expired one no longer does. */
export const canvasEditWaits = (now: Date): SQL | undefined =>
  and(eq(approvals.actionType, CANVAS_EDIT_ACTION), eq(approvals.status, 'pending'), or(isNull(approvals.expiresAt), gt(approvals.expiresAt, now)));

/**
 * How many changes of each run of ONE session wait for an answer, by run id. A run that is not in the map has none. Only the
 * number: everyone with the board open reads it, and what a change holds is for who may answer it.
 */
export async function canvasEditsWaitingByRun(db: Db, tenantId: number, sessionId: string, now: Date): Promise<ReadonlyMap<number, number>> {
  const runId = sql<string | null>`(${approvals.metadata}::json ->> 'runId')`;
  const rows = await db
    .select({ runId, waiting: count() })
    .from(approvals)
    .where(scopedToTenant(approvals, tenantId, canvasEditWaits(now), eq(canvasEditSessionId, sessionId.toLowerCase())))
    .groupBy(sql`1`);
  return new Map(rows.flatMap((row) => (row.runId === null ? [] : [[Number(row.runId), row.waiting] as const])));
}

export async function pendingCanvasEdits(db: Db, tenantId: number, sessionId: string): Promise<PendingCanvasEdit[]> {
  const id = sessionId.toLowerCase();
  const rows = await db
    .select()
    .from(approvals)
    .where(scopedToTenant(approvals, tenantId,
      eq(approvals.actionType, CANVAS_EDIT_ACTION),
      eq(approvals.status, 'pending'),
      like(approvals.metadata, `%"sessionId":${JSON.stringify(id).replace(/[\\%_]/g, '\\$&')}%`)))
    .orderBy(desc(approvals.createdAt))
    .limit(LIST_ROW_CAP);
  return rows.flatMap((row) => {
    const request = effectiveApprovalStatus(row) === 'pending' ? readCanvasEditRequest(row) : null;
    return request && request.sessionId === id ? [{ row, request }] : [];
  });
}
