/**
 * The board's history snapshot, written ONCE per board after a batch of per-edit writes.
 *
 * `boardEditWriter` moves the board one revision per edit and deliberately writes no
 * snapshot (it holds the whole graph). This writes it from the committed rows: the
 * graph at the board's CURRENT revision, plus the card face (`preview`) the board list
 * renders. The snapshot is `ON CONFLICT DO NOTHING`, so a second writer, a retry or a
 * replay of the same revision is a no-op, like the whole-graph route's.
 *
 * It runs after the push chunk's transaction has committed (the importers register it
 * with `afterCommit`), on the request's own connection, so it only ever sees a graph
 * that is true. `boardSnapshotScheduler` collapses the many edits of one chunk into one
 * snapshot per board.
 */

import { and, asc, desc, eq } from 'drizzle-orm';
import type { StoredSessionMarks } from '@builderforce/creation-canvas-contract';
import type { Db } from '../../infrastructure/database/connection';
import {
  creationSessionConnections,
  creationSessionObjects,
  creationSessionSnapshots,
  creationSessions,
} from '../../infrastructure/database/schema';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { buildPreview, type GraphConnectionInput, type GraphObjectInput } from './creationGraphWriter';
import { previewKeepingFrontier } from './boardFrontier';

/**
 * The board's objects as the snapshot BEFORE the newest one held them — what a post-commit effect compares the chunk's
 * result against ("did this chunk change an object's schedule?"). The newest snapshot is the one this chunk just wrote
 * (or already existed, on a replay), so the second-newest is the chunk's "before"; none when the board has one snapshot.
 */
export async function previousBoardObjects(db: Db, sessionId: string): Promise<Array<{ id: string; content: unknown }>> {
  const rows = await db
    .select({ graph: creationSessionSnapshots.graph })
    .from(creationSessionSnapshots)
    .where(eq(creationSessionSnapshots.sessionId, sessionId))
    .orderBy(desc(creationSessionSnapshots.revision))
    .limit(2);
  const objects = (rows[1]?.graph as { objects?: unknown } | undefined)?.objects;
  return Array.isArray(objects) ? objects.filter((entry): entry is { id: string; content: unknown } => !!entry && typeof (entry as { id?: unknown }).id === 'string') : [];
}

/** What stands on a board was written: `before` is the preview that was stored, `now` what the new one tells. It must not throw. */
export type MarksWritten = (tenantId: number, before: unknown, now: StoredSessionMarks) => Promise<void>;

/** Writes the snapshot and answers the board's objects it was built from (so a post-commit effect can read them without a second query). */
export async function writeBoardSnapshot(db: Db, tenantId: number, sessionId: string, marksWritten?: MarksWritten): Promise<GraphObjectInput[]> {
  const [session] = await db
    .select({ revision: creationSessions.canvasRevision, viewport: creationSessions.viewport, preview: creationSessions.preview })
    .from(creationSessions)
    .where(and(eq(creationSessions.id, sessionId), eq(creationSessions.tenantId, tenantId)))
    .limit(1);
  if (!session) return [];
  const [objectRows, connectionRows] = await Promise.all([
    db.select().from(creationSessionObjects).where(eq(creationSessionObjects.sessionId, sessionId))
      .orderBy(asc(creationSessionObjects.createdAt), asc(creationSessionObjects.id)),
    db.select().from(creationSessionConnections).where(eq(creationSessionConnections.sessionId, sessionId)),
  ]);
  const objects: GraphObjectInput[] = objectRows.map((row) => ({
    id: row.id,
    kind: row.kind,
    resourceType: row.resourceType,
    resourceId: row.resourceId,
    resourceRevision: row.resourceRevision,
    canvasData: row.canvasData,
    content: row.content,
  }));
  const connections: GraphConnectionInput[] = connectionRows.map((row) => ({
    id: row.id,
    sourceObjectId: row.sourceObjectId,
    targetObjectId: row.targetObjectId,
    kind: row.kind,
    label: row.label,
    metadata: row.metadata,
  }));
  await db.insert(creationSessionSnapshots).values({
    sessionId,
    revision: Number(session.revision),
    graph: { objects, connections },
    viewport: session.viewport,
    createdBy: null,
  }).onConflictDoNothing();
  const preview = buildPreview(objects);
  // Only while the board is still at the revision that was read: whoever moved it since tells of the newer board.
  const [stored] = await db.update(creationSessions)
    .set({ preview: previewKeepingFrontier(preview) })
    .where(and(eq(creationSessions.id, sessionId), eq(creationSessions.tenantId, tenantId), eq(creationSessions.canvasRevision, Number(session.revision))))
    .returning({ id: creationSessions.id });
  if (stored) await marksWritten?.(tenantId, session.preview, preview);
  return objects;
}

/**
 * The people whose synced edits produced a snapshot — the identities object-schedule arming is judged against. `userId` is the
 * first edit's author; `alsoUserIds` are the authors of the edits coalesced into the same snapshot.
 */
export interface BoardSaver { tenantId: number; userId: string; alsoUserIds?: readonly string[] }

/** The deferred snapshot write an importer hands to `ctx.afterCommit`. */
export type BoardSnapshotEffect = () => Promise<void>;

/**
 * `schedule(tenantId, sessionId)` returns the effect to register after an edit. Every edit
 * of a chunk registers one; the effects of one chunk start in the same tick, so the first
 * claims the board and the rest see it in flight and do nothing — one snapshot per board
 * per chunk, written from the chunk's final state. The claim is released when the write
 * ends, so the next chunk's edits snapshot again. A failed write is reported, never thrown:
 * the edits are committed, and the snapshot is rebuilt by the next edit's effect.
 */
export function boardSnapshotScheduler(
  db: Db,
  /**
   * Runs once per snapshot with the committed board's objects — the ONE post-commit point every synced canvas write
   * (`importSyncedCanvasObject` and the other importers) passes through. The sync stores use it to arm the session
   * alarm when an object carries its own schedule (WC-G023). It must not throw.
   */
  afterWrite?: (sessionId: string, objects: GraphObjectInput[], saver?: BoardSaver) => Promise<void>,
  /** Applies the plan's history cap to the board, once per snapshot (`pruneBoardHistory`). It must not throw. */
  trimHistory?: (board: { tenantId: number; sessionId: string }) => Promise<void>,
  marksWritten?: MarksWritten,
): (tenantId: number, sessionId: string, saverUserId?: string) => BoardSnapshotEffect {
  // Board → every person whose edit joined the snapshot in flight: a coalesced edit is not lost, so its author counts too.
  const inFlight = new Map<string, Set<string>>();
  // Board → savers that joined after the in-flight write took its snapshot of them; the next write arms them.
  // Carried savers live only for this request's scheduler, so a failed last write in a push is re-armed by the next edit.
  const carried = new Map<string, Set<string>>();
  return (tenantId, sessionId, saverUserId) => async () => {
    const key = `${tenantId}:${sessionId}`;
    const joined = inFlight.get(key);
    if (joined) {
      if (saverUserId) joined.add(saverUserId);
      return;
    }
    // Savers that joined while the previous write's `afterWrite` ran were never arming candidates: they seed this write.
    const savers = new Set<string>([...(carried.get(key) ?? []), ...(saverUserId ? [saverUserId] : [])]);
    carried.delete(key);
    inFlight.set(key, savers);
    let handed = new Set<string>();
    try {
      const objects = await writeBoardSnapshot(db, tenantId, sessionId, marksWritten);
      handed = new Set(savers);
      const [first, ...rest] = [...handed];
      await afterWrite?.(sessionId, objects, first ? { tenantId, userId: first, alsoUserIds: rest } : undefined);
      await trimHistory?.({ tenantId, sessionId });
    } catch (error) {
      reportCaughtError(error, {
        source: 'application/creation/boardSnapshotWriter.ts',
        operation: 'writeBoardSnapshot',
        context: { tenantId, sessionId },
      });
    } finally {
      inFlight.delete(key);
      const late = [...savers].filter((id) => !handed.has(id));
      if (late.length > 0) carried.set(key, new Set(late));
    }
  };
}
