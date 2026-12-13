/**
 * Append a batch of messages to a board's timeline and announce it to the board's live room — the one use case behind
 * `POST /api/creation-sessions/:id/timeline/batch`. The route reads and validates; this appends (idempotent on each
 * `clientMessageId`, see `appendTimelineBatch`) and fans ONE `timeline.changed` frame out for the whole batch, so a
 * presentation module needs no reach into the relay.
 *
 * The broadcast is best-effort and handed to `afterResponse` (the request's `waitUntil`), never awaited: a relay miss
 * does not fail an append that already landed.
 */
import type { Db } from '../../infrastructure/database/connection';
import { broadcastRoom, creationSessionRoomName } from '../../infrastructure/relay/broadcastRoom';
import { appendTimelineBatch } from './timelineWriter';

type TimelineRows = Parameters<typeof appendTimelineBatch>[1];

export interface TimelineBatchTarget {
  tenantId: number;
  sessionId: string;
  /** The live-room namespace (`env.SESSION_ROOM`); absent when the binding is not configured. */
  room: DurableObjectNamespace | undefined;
}

export async function appendTimelineBatchAndAnnounce(
  db: Db,
  target: TimelineBatchTarget,
  rows: TimelineRows,
  afterResponse: (work: Promise<unknown>) => void,
): Promise<Awaited<ReturnType<typeof appendTimelineBatch>>> {
  const result = await appendTimelineBatch(db, rows);
  afterResponse(broadcastRoom(
    target.room,
    creationSessionRoomName(target.tenantId, target.sessionId),
    JSON.stringify({ type: 'timeline.changed', lastId: result.lastId }),
  ));
  return result;
}
