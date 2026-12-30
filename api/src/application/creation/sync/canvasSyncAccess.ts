/**
 * "May THIS caller write THIS board" for a sync event — the board-role gate, applied.
 *
 * Authorization is the canvas context's own (`sessionAccess.ts` / `sessionRoles.ts`): a
 * board's members are kernel memberships, a write reads the grant FRESH
 * (`grantReadFor`), and a viewer or commenter cannot write. This module only adds what a
 * sync event needs on top: telling "the board has not landed yet" (a hold — the client
 * lists the board's create in `dependsOn`, but a raced child must not be lost) from "the
 * board is not yours" (a refusal), without leaking which boards exist in other tenants.
 *
 * The lookup runs on the push's own transaction handle, so a board an earlier event of the
 * same chunk created (not committed yet) is visible to the events that follow it.
 */

import { and, eq } from 'drizzle-orm';
import type { Db, Tx } from '../../../infrastructure/database/connection';
import { creationSessions } from '../../../infrastructure/database/schema';
import type { BoundedImportOutcome, SyncImportContext } from '../../sync/syncPorts';
import { pending, rejected } from '../../sync/importers/importOutcomes';
import { SESSION_ROLE_RANK, grantReadFor, resolveSessionAccess, type SessionAccess, type SessionRole } from '../sessionAccess';

export type BoardForSync =
  | { kind: 'ok'; access: SessionAccess }
  | { kind: 'outcome'; outcome: BoundedImportOutcome };

export interface BoardRequirement {
  /** The lowest board role the event needs. */
  minimum: SessionRole;
  /** A delete may name a board that is already deleted (the outcome it asked for holds). */
  allowDeleted?: boolean;
}

/** Whether a board role is at least `minimum`. A stored role the gate does not know reaches nothing. */
export function roleReaches(role: string, minimum: SessionRole): boolean {
  return SESSION_ROLE_RANK[role as SessionRole] >= SESSION_ROLE_RANK[minimum];
}

/** Where a record the server already holds is, against where the event says it is. */
export interface RecordPlace {
  /** The board the server holds the record on; null when it cannot be told. */
  boardId: string | null;
  /** The board the event's payload names, when it names one. */
  named: string | null;
  /** The lowest board role the change needs; an editor unless said otherwise. */
  minimum?: SessionRole;
}

/**
 * May this caller change a record the server already holds? The event's board must match the record's.
 * A deleted board is resolved too; what that means is the caller's to decide.
 */
export async function resolveRecordBoard(tx: Tx, ctx: Pick<SyncImportContext, 'auth'>, place: RecordPlace): Promise<BoardForSync> {
  const { boardId, named, minimum = 'editor' } = place;
  if (!boardId || (named !== null && named !== boardId)) {
    return { kind: 'outcome', outcome: rejected('canvas_board_forbidden') };
  }
  return resolveBoardForSync(tx, ctx, boardId, { minimum, allowDeleted: true });
}

export async function resolveBoardForSync(
  tx: Tx,
  ctx: Pick<SyncImportContext, 'auth'>,
  boardId: string,
  requirement: BoardRequirement,
): Promise<BoardForSync> {
  const db = tx as unknown as Db;
  const { tenantId, userId } = ctx.auth;
  // No `env`: a write never reads a cached grant, and a cache bump is not this push's to make.
  const access = await resolveSessionAccess(db, boardId, tenantId, userId, undefined, { ...grantReadFor(requirement.minimum), lockBoard: true });
  if (!access) {
    // Nothing the caller may see. A board that is not in THEIR tenant at all (not created yet,
    // or somebody else's) answers the same hold, so an id cannot be probed across tenants.
    const [row] = await db
      .select({ id: creationSessions.id })
      .from(creationSessions)
      .where(and(eq(creationSessions.id, boardId), eq(creationSessions.tenantId, tenantId)))
      .limit(1);
    return { kind: 'outcome', outcome: row ? rejected('canvas_board_forbidden') : pending('canvas_board_pending') };
  }
  if (!roleReaches(access.role, requirement.minimum)) {
    return { kind: 'outcome', outcome: rejected('canvas_board_forbidden') };
  }
  if (access.session.status === 'deleted' && !requirement.allowDeleted) {
    return { kind: 'outcome', outcome: rejected('canvas_board_deleted') };
  }
  return { kind: 'ok', access };
}
