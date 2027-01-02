/**
 * What is in a creation session, its soft deletion and its return. The rules are `application/creation/sessionWork.ts`'s. A deleted
 * session keeps all its rows; its agents do not stay assigned, so the event of the deletion holds them for its return.
 */
import { isPlacedArea, readSessionArea } from '@builderforce/creation-canvas-contract';
import { and, asc, count, desc, eq, sql } from 'drizzle-orm';
import type { AgentAssignment } from '../../application/agent/AgentAssignmentService';
import { creationEventStatement } from '../../application/creation/creationEventWriter';
import { sessionStamp, type RemovalResult, type SessionRemovalStore } from '../../application/creation/sessionWork';
import { inTransaction, type Db } from '../database/connection';
import {
  agentAssignments, creationSessionConnections, creationSessionEvents, creationSessionObjects, creationSessionTimeline, creationSessions,
} from '../database/schema';
import { scopedToTenant } from '../database/tenantScope';
import { agentRunning, lockGround, standsInTheWay } from './sessionGroundSql';
import { agentRowIn, agentRowsOf, asDb, hasAgentRunning, openSession, workedSession } from './sessionWorkSql';

const DELETED = 'session.deleted';

interface DeletionRecord { status: string; agents: AgentAssignment[] }

export function createSessionRemovalStore(db: Db): SessionRemovalStore {
  return {
    async contents({ tenantId, id }, now) {
      const counted = async (table: typeof creationSessionTimeline | typeof creationSessionConnections) => (await db.select({ rows: count() }).from(table).where(eq(table.sessionId, id)))[0]?.rows ?? 0;
      const [[session], objects, messages, links, agents] = await Promise.all([
        db.select({ title: creationSessions.title, canvasRevision: creationSessions.canvasRevision, updatedAt: creationSessions.updatedAt, running: agentRunning(now) })
          .from(creationSessions).where(scopedToTenant(creationSessions, tenantId, eq(creationSessions.id, id))).limit(1),
        // A board is capped (`MAX_CREATION_OBJECTS`), so this is all of them.
        db.select({ id: creationSessionObjects.id, kind: creationSessionObjects.kind, title: sql<string | null>`left(${creationSessionObjects.content} ->> 'title', 160)` })
          .from(creationSessionObjects).where(eq(creationSessionObjects.sessionId, id)).orderBy(asc(creationSessionObjects.createdAt), asc(creationSessionObjects.id)),
        counted(creationSessionTimeline),
        counted(creationSessionConnections),
        db.select({ ref: agentAssignments.agentRef, name: agentAssignments.name }).from(agentAssignments)
          .where(scopedToTenant(agentAssignments, tenantId, eq(agentAssignments.scope, 'canvas'), eq(agentAssignments.scopeId, id))).orderBy(asc(agentAssignments.createdAt)),
      ]);
      if (!session) return null;
      return {
        id, title: session.title, stamp: sessionStamp(session), running: session.running,
        objects: objects.map((object) => ({ ...object, title: object.title ?? '' })), messages, links, agents,
      };
    },

    remove: (asker, sessionId, now) => inTransaction<RemovalResult>(db, async (tx) => {
      const session = await openSession(tx, asker, sessionId, 'owner');
      if (!session || session.status === 'deleted') return { kind: 'missing' };
      if (await hasAgentRunning(tx, session, now)) return { kind: 'refused', refusal: 'session_running', sessionId };
      const restore: DeletionRecord = { status: session.status, agents: await agentRowsOf(tx, session) };
      const revision = session.canvasRevision + 1;
      await tx.update(creationSessions)
        .set({ status: 'deleted', archivedAt: now, updatedAt: now, lastActivityAt: now, updatedBy: asker.userId, canvasRevision: revision })
        .where(scopedToTenant(creationSessions, session.tenantId, eq(creationSessions.id, sessionId)));
      await creationEventStatement(asDb(tx), {
        sessionId, revision, actorType: 'user', actorRef: asker.userId, eventType: DELETED, payload: { retention: true, restore },
      });
      return { kind: 'deleted', session: workedSession(session, session.title, revision), worldArea: null };
    }),

    restore: (asker, sessionId, now) => inTransaction<RemovalResult>(db, async (tx) => {
      const session = await openSession(tx, asker, sessionId, 'owner');
      if (!session || session.status !== 'deleted') return { kind: 'missing' };
      const [event] = await tx.select({ payload: creationSessionEvents.payload }).from(creationSessionEvents)
        .where(and(eq(creationSessionEvents.sessionId, sessionId), eq(creationSessionEvents.eventType, DELETED)))
        .orderBy(desc(creationSessionEvents.revision)).limit(1);
      const before = (event?.payload as { restore?: DeletionRecord } | undefined)?.restore;
      const status = before?.status === 'archived' ? 'archived' : 'active';
      if (before && before.agents.length > 0) {
        await tx.insert(agentAssignments).values(before.agents.map((agent) => agentRowIn(session, agent, agent.session?.access ?? null, now))).onConflictDoNothing();
      }
      let worldArea = readSessionArea(session.worldArea);
      if (isPlacedArea(worldArea)) {
        await lockGround(tx, session);
        // Its ground was free for others while it was away.
        if (await standsInTheWay(tx, session, worldArea, [sessionId], asker.userId)) worldArea = null;
      }
      const revision = session.canvasRevision + 1;
      await tx.update(creationSessions)
        .set({ status, worldArea, archivedAt: status === 'archived' ? session.archivedAt : null, updatedAt: now, lastActivityAt: now, updatedBy: asker.userId, canvasRevision: revision })
        .where(scopedToTenant(creationSessions, session.tenantId, eq(creationSessions.id, sessionId)));
      await creationEventStatement(asDb(tx), {
        sessionId, revision, actorType: 'user', actorRef: asker.userId, eventType: 'session.restored', payload: { agents: before?.agents.length ?? 0 },
      });
      return { kind: 'restored', session: workedSession(session, session.title, revision), worldArea };
    }),
  };
}
