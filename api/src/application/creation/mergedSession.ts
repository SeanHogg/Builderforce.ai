/**
 * WHERE A SESSION WENT THAT WAS MERGED INTO ANOTHER — so that an old link to it opens the merged session.
 *
 * A merge writes one event on the session that goes (`SessionMergeRepository.ts`). It holds while that session is in the archive as the
 * merge left it: once it is taken out again, by an undo or by hand, its link opens the session itself. A merged session can be merged
 * again, so the events are followed to the last one. Only who may open THAT one is told of it.
 */
import { and, desc, eq } from 'drizzle-orm';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { creationSessionEvents, creationSessions } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { resolveSessionAccess } from './sessionAccess';
import type { Asker } from './sessionWorkPorts';

/** The event on a session that was merged into another. */
export const MERGED_INTO = 'session.merged_into';
/** What it holds, under `restore`: no reader of the board's history is shown it (`shownEventColumns`). `asAt`: the revision its board still is at. */
export interface MergedInto { targetSessionId: string; archivedAt: number; asAt: number }

async function nextOf(db: Db, tenantId: number, sessionId: string): Promise<string | null> {
  const [row] = await db.select({ archivedAt: creationSessions.archivedAt, payload: creationSessionEvents.payload }).from(creationSessions)
    .innerJoin(creationSessionEvents, and(eq(creationSessionEvents.sessionId, creationSessions.id), eq(creationSessionEvents.eventType, MERGED_INTO)))
    .where(scopedToTenant(creationSessions, tenantId, eq(creationSessions.id, sessionId), eq(creationSessions.status, 'archived')))
    .orderBy(desc(creationSessionEvents.revision)).limit(1);
  const into = (row?.payload as { restore?: MergedInto } | null | undefined)?.restore;
  return into && row?.archivedAt?.getTime() === into.archivedAt ? into.targetSessionId : null;
}

/** Null: it was not merged away. `id` null: it was, into one this person may not open. */
export async function mergedSessionOf(
  db: Db, env: Env, asker: Asker, session: { id: string; tenantId: number },
): Promise<{ id: string | null } | null> {
  const passed = new Set([session.id]);
  let at = session.id;
  for (let next = await nextOf(db, session.tenantId, at); next !== null && !passed.has(next); next = await nextOf(db, session.tenantId, at)) {
    passed.add(next);
    at = next;
  }
  if (at === session.id) return null;
  const access = await resolveSessionAccess(db, at, asker.tenantId, asker.userId, env);
  return { id: access && access.session.status !== 'deleted' ? at : null };
}
