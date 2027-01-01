/**
 * The pending canvas-edit approvals of ONE session. `approvals` has no session column and its metadata is text, so the query
 * narrows by action and status and the parsed request decides: a row whose metadata merely contains the id is not this
 * session's.
 */
import { desc, eq, like } from 'drizzle-orm';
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
