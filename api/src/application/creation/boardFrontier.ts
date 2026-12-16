/**
 * THE BOARD FRONTIER on the server — the arc stage a board is at, kept on its `preview` (jsonb) as
 * `preview.frontier`, for a device that does not hold the board (the library's Making / Live).
 *
 * The stage has ONE computation, the client's `boardFrontier(nodes)`: its readiness rule reads app,
 * deployment and metric objects the server does not model. It is written by any device that holds
 * the board, through ONE door — `PUT /api/creation-sessions/:id/frontier`
 * (`creationSessionFrontierRoutes.ts`, {@link writeBoardFrontier}) — and nothing else: it rides no
 * board header, no sync journal, no revision. Last writer wins; display-only.
 *
 * The server never derives it, and never drops it: every writer that rebuilds the preview from the
 * board's objects keeps the frontier the ROW holds at write time, in SQL ({@link previewKeepingFrontier}),
 * so a graph write racing a frontier write can never write back a frontier it read earlier.
 */

import { and, eq, ne, sql, type SQL } from 'drizzle-orm';
import type { ArcStage } from '@builderforce/workload';
import type { Db } from '../../infrastructure/database/connection';
import { creationSessions } from '../../infrastructure/database/schema';

/** `{"frontier": <the jsonb's frontier>}`, or `{}` when it has none: the one piece every preview write carries over. */
const frontierPartOf = (preview: SQL): SQL =>
  sql`COALESCE(jsonb_strip_nulls(jsonb_build_object('frontier', (${preview})->'frontier')), '{}'::jsonb)`;

/** `preview` as a jsonb fragment that keeps `source`'s frontier. */
function previewWithFrontierOf(preview: object, source: SQL): SQL {
  return sql`(${JSON.stringify(preview)}::jsonb || ${frontierPartOf(source)})`;
}

/**
 * THE preview write of a board's own row (an UPDATE of `creation_sessions`): the rebuilt preview,
 * plus the frontier the row holds AT WRITE TIME — one statement, so a concurrent frontier write is
 * never lost to a value read before it.
 */
export function previewKeepingFrontier(preview: object): SQL {
  return previewWithFrontierOf(preview, sql`${creationSessions.preview}`);
}

/** The board a new board is a copy of (a duplicate, a branch), with its tenant: the copy is read only inside it. */
export interface BoardCopySource { id: string; tenantId: number }

/**
 * The preview of a NEW board copied from `source` (a duplicate, a branch): its own preview, plus the
 * source row's frontier — the copy holds the same objects, so it is at the same stage. The source is
 * read inside its own tenant only (defence in depth: the caller has already checked access to it).
 */
export function previewCopyingFrontier(preview: object, source: BoardCopySource): SQL {
  return previewWithFrontierOf(preview, sql`(SELECT source.preview FROM creation_sessions AS source WHERE source.id = ${source.id} AND source.tenant_id = ${source.tenantId})`);
}

/** A new board's preview: the source's frontier carried over when it is a copy, else the plain preview. */
export function newBoardPreview(preview: object, copiedFrom: BoardCopySource | undefined): object | SQL {
  return copiedFrom ? previewCopyingFrontier(preview, copiedFrom) : preview;
}

/**
 * THE frontier write: set `preview.frontier` in place, atomically, and nothing else — no revision,
 * no version, no change or sync record (display-only: it is no edit of the board's content). A
 * deleted board is not written. Resolves whether a row was written.
 */
export async function writeBoardFrontier(db: Db, board: { id: string; tenantId: number }, frontier: ArcStage): Promise<boolean> {
  const written = await db.update(creationSessions)
    .set({ preview: sql`jsonb_set(COALESCE(${creationSessions.preview}, '{}'::jsonb), '{frontier}', to_jsonb(${frontier}::text))` })
    .where(and(eq(creationSessions.id, board.id), eq(creationSessions.tenantId, board.tenantId), ne(creationSessions.status, 'deleted')))
    .returning({ id: creationSessions.id });
  return written.length > 0;
}
