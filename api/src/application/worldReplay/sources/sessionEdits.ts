/**
 * World replay — what was done on the boards the viewer is a member of: the kind of each edit and the card it was made on,
 * never what it changed (an event's `payload` is not read).
 *
 * Access: board membership, resolved per board by the gate itself (`replayAccess.ts`). The events table names no workspace,
 * so this reads by those session ids and nothing else.
 */
import { and, asc, inArray } from 'drizzle-orm';
import { worldObjectPlace, worldSessionPlace } from '@builderforce/agent-world/replay-page';
import { creationSessionEvents } from '../../../infrastructure/database/schema';
import { memberActor } from '../replayActors';
import { inWindow, instantSql } from '../replayKeyset';
import type { ReplayLane } from '../replayModel';
import { withActor } from './withActor';

export const sessionEdits: ReplayLane = {
  source: 'sessions', idType: 'uuid',
  open: (access) => access.sessionIds.length > 0,
  async read({ db, access }, window) {
    const events = creationSessionEvents;
    const rows = await db
      .select({
        id: events.id, at: instantSql(events.createdAt), sessionId: events.sessionId, objectId: events.objectId,
        eventType: events.eventType, actorType: events.actorType, actorRef: events.actorRef,
      })
      .from(events)
      .where(and(inArray(events.sessionId, [...access.sessionIds]), withActor(events.actorType, events.actorRef), inWindow(events.createdAt, events.id, 'uuid', window)))
      .orderBy(asc(events.createdAt), asc(events.id))
      .limit(window.limit);
    return {
      partial: access.sessionsPartial,
      records: rows.flatMap((row) => {
        const actor = memberActor(row.actorType, row.actorRef);
        return actor ? [{
          at: row.at, id: row.id, actor,
          bodies: (agentId: string) => [{
            type: 'agent.tool' as const, agentId, tool: row.eventType, phase: 'end' as const,
            place: row.objectId ? worldObjectPlace(row.objectId) : worldSessionPlace(row.sessionId),
          }],
        }] : [];
      }),
    };
  },
};
