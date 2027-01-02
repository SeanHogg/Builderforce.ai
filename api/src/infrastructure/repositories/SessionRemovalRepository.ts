/**
 * What is in a creation session, its soft deletion and its return, and the archive. The rules are `application/creation/sessionWork.ts`'s. A deleted
 * session keeps all its rows; its agents do not stay assigned, so the event of the deletion holds them for its return.
 */
import { isPlacedArea, readSessionArea, type SessionArea } from '@builderforce/creation-canvas-contract';
import { and, asc, count, desc, eq, sql } from 'drizzle-orm';
import type { AgentAssignment } from '../../application/agent/AgentAssignmentService';
import { creationEventStatement } from '../../application/creation/creationEventWriter';
import { restrictedResourceContent, unreadableObjects } from '../../application/creation/resourceAccess';
import { SESSION_ROLE_RANK, isSessionRole } from '../../application/creation/sessionRoles';
import { sessionStamp, type ArchiveResult, type RemovalResult, type SessionRemovalStore } from '../../application/creation/sessionWorkPorts';
import { inTransaction, type Db, type Tx } from '../database/connection';
import {
  agentAssignments, creationSessionConnections, creationSessionEvents, creationSessionObjects, creationSessionTimeline, creationSessions,
} from '../database/schema';
import { scopedToTenant } from '../database/tenantScope';
import { placesFor } from './openGroundSql';
import { agentRunning, lockGround } from './sessionGroundSql';
import { asPerson, membersOf, type SessionMember } from './sessionPeopleSql';
import { agentRowIn, agentRowsOf, asDb, hasAgentRunning, openSession, workedSession, type SessionRow } from './sessionWorkSql';

const DELETED = 'session.deleted';

/** `archivedAt`: when it went to the archive, which the link of a merged session goes by (`mergedSession.ts`). Absent in a deletion from before it was kept. */
interface DeletionRecord { status: string; archivedAt?: number | null; agents: AgentAssignment[] }

/** Where a session that comes back stands. Its ground was free for others while it was away. Ask with the session locked. */
async function placeOnReturn(tx: Tx, session: SessionRow): Promise<SessionArea | null> {
  const stood = readSessionArea(session.worldArea);
  if (isPlacedArea(stood)) await lockGround(tx, session);
  const [place = null] = await placesFor(tx, session, [stood], [session.id]);
  return place;
}

export function createSessionRemovalStore(db: Db): SessionRemovalStore {
  return {
    async contents({ id, ...reader }, now) {
      const { tenantId } = reader;
      const counted = async (table: typeof creationSessionTimeline | typeof creationSessionConnections) => (await db.select({ rows: count() }).from(table).where(eq(table.sessionId, id)))[0]?.rows ?? 0;
      const [[session], objects, messages, links, agents, members] = await Promise.all([
        db.select({ title: creationSessions.title, canvasRevision: creationSessions.canvasRevision, updatedAt: creationSessions.updatedAt, running: agentRunning(now) })
          .from(creationSessions).where(scopedToTenant(creationSessions, tenantId, eq(creationSessions.id, id))).limit(1),
        // A board is capped (`MAX_CREATION_OBJECTS`), so this is all of them.
        db.select({
          id: creationSessionObjects.id, kind: creationSessionObjects.kind, title: sql<string | null>`left(${creationSessionObjects.content} ->> 'title', 160)`,
          resourceType: creationSessionObjects.resourceType, resourceId: creationSessionObjects.resourceId,
        }).from(creationSessionObjects).where(eq(creationSessionObjects.sessionId, id)).orderBy(asc(creationSessionObjects.createdAt), asc(creationSessionObjects.id)),
        counted(creationSessionTimeline),
        counted(creationSessionConnections),
        db.select({ ref: agentAssignments.agentRef, name: agentAssignments.name }).from(agentAssignments)
          .where(scopedToTenant(agentAssignments, tenantId, eq(agentAssignments.scope, 'canvas'), eq(agentAssignments.scopeId, id))).orderBy(asc(agentAssignments.createdAt)),
        membersOf(db, tenantId, [id]),
      ]);
      if (!session) return null;
      const unreadable = await unreadableObjects(db, objects, reader);
      return {
        id, title: session.title, stamp: sessionStamp(session), running: session.running,
        objects: objects.map((object) => ({
          id: object.id, kind: object.kind, title: unreadable.has(object.id) ? restrictedResourceContent(object.kind).title : object.title ?? '',
        })),
        messages, links, agents,
        people: (members.get(id) ?? []).map(asPerson),
      };
    },

    async peopleOf(tenantId, sessionIds, editor) {
      const mayEdit = ({ id, role }: SessionMember) => id === editor && isSessionRole(role) && SESSION_ROLE_RANK[role] >= SESSION_ROLE_RANK.editor;
      return new Map([...await membersOf(db, tenantId, sessionIds)].filter(([, members]) => members.some(mayEdit)).map(([id, members]) => [id, members.map(asPerson)]));
    },

    setArchived: (asker, sessionId, archived, now) => inTransaction<ArchiveResult>(db, async (tx) => {
      const session = await openSession(tx, asker, sessionId, 'editor');
      if (!session || session.status === 'deleted') return { kind: 'missing' };
      const worked = workedSession(session, session.title, session.canvasRevision);
      if ((session.status === 'archived') === archived) return { kind: 'already', session: worked };
      const change = archived ? { status: 'archived', archivedAt: now } : { status: 'active', archivedAt: null, worldArea: await placeOnReturn(tx, session) };
      await tx.update(creationSessions)
        .set({ ...change, updatedAt: now, lastActivityAt: now, updatedBy: asker.userId })
        .where(scopedToTenant(creationSessions, session.tenantId, eq(creationSessions.id, sessionId)));
      return { kind: archived ? 'archived' : 'unarchived', session: worked };
    }),

    remove: (asker, sessionId, now) => inTransaction<RemovalResult>(db, async (tx) => {
      const session = await openSession(tx, asker, sessionId, 'owner');
      if (!session || session.status === 'deleted') return { kind: 'missing' };
      if (await hasAgentRunning(tx, session, now)) return { kind: 'refused', refusal: 'session_running', sessionId };
      const restore: DeletionRecord = { status: session.status, archivedAt: session.archivedAt?.getTime() ?? null, agents: await agentRowsOf(tx, session) };
      const revision = session.canvasRevision + 1;
      await tx.update(creationSessions)
        .set({ status: 'deleted', archivedAt: now, updatedAt: now, lastActivityAt: now, updatedBy: asker.userId, canvasRevision: revision })
        .where(scopedToTenant(creationSessions, session.tenantId, eq(creationSessions.id, sessionId)));
      await creationEventStatement(asDb(tx), {
        sessionId, revision, actorType: 'user', actorRef: asker.userId, eventType: DELETED, payload: { retention: true, restore },
      });
      return { kind: 'deleted', session: workedSession(session, session.title, revision), worldArea: null };
    }),

    restore: (asker, sessionId, now, quotaOf) => inTransaction<RemovalResult>(db, async (tx) => {
      const session = await openSession(tx, asker, sessionId, 'owner');
      if (!session || session.status !== 'deleted') return { kind: 'missing' };
      const quota = await quotaOf?.(asDb(tx), session.tenantId);
      if (quota && !quota.allowed) return { kind: 'quota', quota };
      const [event] = await tx.select({ payload: creationSessionEvents.payload }).from(creationSessionEvents)
        .where(and(eq(creationSessionEvents.sessionId, sessionId), eq(creationSessionEvents.eventType, DELETED)))
        .orderBy(desc(creationSessionEvents.revision)).limit(1);
      const before = (event?.payload as { restore?: DeletionRecord } | undefined)?.restore;
      const status = before?.status === 'archived' ? 'archived' : 'active';
      const archivedAt = before?.archivedAt ? new Date(before.archivedAt) : session.archivedAt;
      if (before && before.agents.length > 0) {
        await tx.insert(agentAssignments).values(before.agents.map((agent) => agentRowIn(session, agent, agent.session?.access ?? null, now))).onConflictDoNothing();
      }
      const worldArea = await placeOnReturn(tx, session);
      const revision = session.canvasRevision + 1;
      await tx.update(creationSessions)
        .set({ status, worldArea, archivedAt: status === 'archived' ? archivedAt : null, updatedAt: now, lastActivityAt: now, updatedBy: asker.userId, canvasRevision: revision })
        .where(scopedToTenant(creationSessions, session.tenantId, eq(creationSessions.id, sessionId)));
      await creationEventStatement(asDb(tx), {
        sessionId, revision, actorType: 'user', actorRef: asker.userId, eventType: 'session.restored', payload: { agents: before?.agents.length ?? 0 },
      });
      return { kind: 'restored', session: workedSession(session, session.title, revision), worldArea };
    }),
  };
}
