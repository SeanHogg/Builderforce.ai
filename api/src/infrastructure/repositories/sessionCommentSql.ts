/** The comments of a session's board as rows, for a merge that moves them with their objects. What moves is `sessionMergePlan.ts`'s to say. */
import { asc, sql } from 'drizzle-orm';
import { onSession } from '../../application/canvas/canvasComments';
import { sessionObjectIdSql, type SessionKey } from '../../application/creation/sessionMemberSql';
import type { MovedComment, PlacedComment } from '../../application/creation/sessionMergePlan';
import type { Tx } from '../database/connection';
import { annotations } from '../database/schema';
import { scopedToTenant } from '../database/tenantScope';
import { inChunks } from './sessionWorkSql';

export async function commentsOn(tx: Tx, session: SessionKey): Promise<PlacedComment[]> {
  return tx.select({ id: annotations.id, parentId: annotations.parentId, anchor: annotations.anchor }).from(annotations)
    .where(scopedToTenant(annotations, session.tenantId, ...onSession(session))).orderBy(asc(annotations.id));
}

/** Puts these comments on the board of `to`, in the same workspace, each with its new anchor. When they were written does not change. */
export const moveComments = (tx: Tx, to: SessionKey, moved: readonly MovedComment[]): Promise<void> => inChunks(moved, (chunk) => tx.execute(sql`
  UPDATE ${annotations} SET object_id = ${sessionObjectIdSql(to)}, anchor = moved.anchor
  FROM jsonb_to_recordset(${JSON.stringify(chunk)}::text::jsonb) AS moved(id bigint, anchor jsonb)
  WHERE ${annotations.id} = moved.id AND ${scopedToTenant(annotations, to.tenantId)}`));
