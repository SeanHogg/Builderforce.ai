/**
 * Two creation sessions merged into one, and taken apart again, each in one transaction. What is added is worked out by
 * `application/creation/sessionMergePlan.ts`; the rules are `sessionWork.ts`'s.
 *
 * The second session keeps its rows and goes to the archive; the first gets copies. The `session.merged` event names every row the
 * merge added, so taking it back removes those and nothing else.
 */
import { readSessionArea, type SessionRefusal } from '@builderforce/creation-canvas-contract';
import { and, asc, desc, eq, inArray, like, sql } from 'drizzle-orm';
import { copyableLinkFilter } from '../../application/canvas/convertSessionToApp';
import { creationEventStatement } from '../../application/creation/creationEventWriter';
import {
  MAX_CREATION_CONNECTIONS, MAX_CREATION_OBJECTS, connectionInsertRow, objectInsertRow, unpinRemovedObjectComments, validCreationGraph,
} from '../../application/creation/creationGraphWriter';
import { mergedMessagesOf } from '../../application/creation/mergedMessageId';
import { accessWithout, planAgentMerge, planGraphMerge, withNewIds, type BoardGraph, type IdMap } from '../../application/creation/sessionMergePlan';
import { sessionStamp, type Asker, type MergeCommand, type MergeResult, type NotDone, type SessionMergeStore, type UnmergeResult } from '../../application/creation/sessionWorkPorts';
import { inTransaction, type Db, type Tx } from '../database/connection';
import {
  agentAssignments, creationSessionConnections, creationSessionEvents, creationSessionObjects, creationSessionProjectLinks,
  creationSessionTimeline, creationSessions,
} from '../database/schema';
import { scopedToTenant } from '../database/tenantScope';
import { placesFor, refusedGround } from './openGroundSql';
import { lockGround, standsInTheWay } from './sessionGroundSql';
import { agentRowIn, agentRowsOf, asDb, hasAgentRunning, openSession, workedSession, type SessionRow } from './sessionWorkSql';

const MERGED = 'session.merged';
/** Rows of one insert: under the number of values a statement may carry. */
const CHUNK = 500;

/** What the event of a merge holds for taking it back. */
interface MergeRecord {
  mergeId: string;
  sourceSessionId: string;
  before: { title: string; worldArea: unknown };
  after: { title: string };
  objectIds: string[];
  connectionIds: string[];
  agentIds: string[];
  projectIds: number[];
}

const refused = (refusal: SessionRefusal, sessionId?: string): NotDone => ({ kind: 'refused', refusal, ...(sessionId && { sessionId }) });
const ofSession = (session: SessionRow) => scopedToTenant(creationSessions, session.tenantId, eq(creationSessions.id, session.id));

async function inChunks<T>(rows: readonly T[], write: (chunk: T[]) => PromiseLike<unknown>): Promise<void> {
  for (let from = 0; from < rows.length; from += CHUNK) await write(rows.slice(from, from + CHUNK));
}

/** Both sessions, locked in one order so that two merges the other way round wait instead of stopping each other. Null: not both are the person's to edit. */
async function openBoth(tx: Tx, asker: Asker, targetId: string, sourceId: string): Promise<{ target: SessionRow; source: SessionRow } | null> {
  const opened = new Map<string, SessionRow>();
  for (const id of [targetId, sourceId].sort()) {
    const session = await openSession(tx, asker, id, 'editor');
    if (!session) return null;
    opened.set(id, session);
  }
  const target = opened.get(targetId), source = opened.get(sourceId);
  return target && source && target.tenantId === source.tenantId && target.segmentId === source.segmentId ? { target, source } : null;
}

async function boardOf(tx: Tx, sessionId: string): Promise<BoardGraph> {
  const objects = await tx.select().from(creationSessionObjects).where(eq(creationSessionObjects.sessionId, sessionId)).orderBy(asc(creationSessionObjects.createdAt), asc(creationSessionObjects.id));
  const connections = await tx.select().from(creationSessionConnections).where(eq(creationSessionConnections.sessionId, sessionId));
  return { objects, connections };
}

/** Both conversations as one, in the order things were said. Readers page a transcript by row id, so it is the ids that are put in order. */
async function joinConversations(tx: Tx, target: SessionRow, source: SessionRow, mergeId: string, ids: IdMap): Promise<void> {
  const said = await tx.select().from(creationSessionTimeline).where(eq(creationSessionTimeline.sessionId, source.id)).orderBy(asc(creationSessionTimeline.id));
  if (said.length === 0) return;
  const copies = said.map(({ messageRole, body, metadata, createdBy, createdAt }, at) => ({
    sessionId: target.id, clientMessageId: `${mergedMessagesOf(mergeId)}${at}`, messageRole, body, metadata: withNewIds(metadata, ids) ?? {}, createdBy, createdAt,
  }));
  await inChunks(copies, (chunk) => tx.insert(creationSessionTimeline).values(chunk));
  await tx.execute(sql`
    UPDATE ${creationSessionTimeline} SET id = ordered.new_id
    FROM (
      SELECT said.id, nextval(pg_get_serial_sequence('creation_session_timeline', 'id')) AS new_id
      FROM (SELECT id FROM creation_session_timeline WHERE session_id = ${target.id} ORDER BY created_at, id) said
    ) ordered
    WHERE creation_session_timeline.id = ordered.id`);
}

const projectsOf = async (tx: Tx, sessionId: string): Promise<number[]> =>
  (await tx.select({ projectId: creationSessionProjectLinks.projectId }).from(creationSessionProjectLinks)
    .where(and(eq(creationSessionProjectLinks.sessionId, sessionId), copyableLinkFilter))).map(({ projectId }) => projectId);

/** The agents of both, one row per agent. Answers the rows it added. */
async function joinAgents(
  tx: Tx, target: SessionRow, source: SessionRow, { refs, now }: MergeCommand, objects: { ids: IdMap; addedIds: string[]; targetIds: string[] },
): Promise<string[]> {
  const plan = planAgentMerge(await agentRowsOf(tx, target), await agentRowsOf(tx, source), refs, objects);
  await Promise.all(plan.changed.map(({ id, access }) => tx.update(agentAssignments).set({ access, updatedAt: now })
    .where(scopedToTenant(agentAssignments, target.tenantId, eq(agentAssignments.id, id)))));
  if (plan.added.length === 0) return [];
  const added = await tx.insert(agentAssignments).values(plan.added.map(({ from, access }) => agentRowIn(target, from, access, now))).returning({ id: agentAssignments.id });
  return added.map(({ id }) => id);
}

export function createSessionMergeStore(db: Db): SessionMergeStore {
  return {
    merge: (asker, command) => inTransaction<MergeResult>(db, async (tx) => {
      const { targetSessionId, sourceSessionId, keepNameOf, area, shift, stamps, mergeId, now } = command;
      const both = await openBoth(tx, asker, targetSessionId, sourceSessionId);
      if (!both) return { kind: 'missing' };
      const { target, source } = both;
      for (const session of [target, source]) {
        if (session.status !== 'active') return refused('session_not_active', session.id);
        if (await hasAgentRunning(tx, session, now)) return refused('session_running', session.id);
      }
      if (stamps && stamps.target !== sessionStamp(target)) return refused('session_changed', target.id);
      if (stamps && stamps.source !== sessionStamp(source)) return refused('session_changed', source.id);

      if (area) {
        await lockGround(tx, target);
        if (await refusedGround(tx, target, area)) return { kind: 'refused', refusal: 'session_area_overlap', blocking: null };
        const inTheWay = await standsInTheWay(tx, target, area, [target.id, source.id], asker.userId);
        if (inTheWay) return { kind: 'refused', refusal: 'session_area_overlap', ...inTheWay };
      }

      const board = await boardOf(tx, target.id);
      const plan = planGraphMerge(board, await boardOf(tx, source.id), shift, () => crypto.randomUUID());
      const merged = { objects: [...board.objects, ...plan.objects], connections: [...board.connections, ...plan.connections] };
      if (merged.objects.length > MAX_CREATION_OBJECTS || merged.connections.length > MAX_CREATION_CONNECTIONS) return refused('session_too_large');
      const invalid = validCreationGraph(merged.objects, merged.connections);
      if (invalid) return { kind: 'invalid', message: invalid };

      await inChunks(plan.objects, (chunk) => tx.insert(creationSessionObjects).values(chunk.map((object) => objectInsertRow(target.id, object, asker.userId))));
      await inChunks(plan.connections, (chunk) => tx.insert(creationSessionConnections).values(chunk.map((edge) => connectionInsertRow(target.id, edge, asker.userId))));
      await joinConversations(tx, target, source, mergeId, plan.ids);
      const objectIds = plan.objects.map(({ id }) => id);
      const agentIds = await joinAgents(tx, target, source, command, { ids: plan.ids, addedIds: objectIds, targetIds: board.objects.map(({ id }) => id) });
      const here = new Set(await projectsOf(tx, target.id));
      const projectIds = (await projectsOf(tx, source.id)).filter((projectId) => !here.has(projectId));
      if (projectIds.length > 0) await tx.insert(creationSessionProjectLinks).values(projectIds.map((projectId) => ({ sessionId: target.id, projectId, addedBy: asker.userId })));

      const title = keepNameOf === source.id ? source.title : target.title;
      const revision = target.canvasRevision + 1;
      const touched = { updatedBy: asker.userId, updatedAt: now, lastActivityAt: now };
      await tx.update(creationSessions).set({ ...touched, title, canvasRevision: revision, ...(area && { worldArea: area }) }).where(ofSession(target));
      await tx.update(creationSessions).set({ ...touched, status: 'archived', archivedAt: now }).where(ofSession(source));
      const restore: MergeRecord = {
        mergeId, sourceSessionId: source.id, before: { title: target.title, worldArea: target.worldArea ?? null }, after: { title },
        objectIds, connectionIds: plan.connections.map(({ id }) => id), agentIds, projectIds,
      };
      await creationEventStatement(asDb(tx), {
        sessionId: target.id, revision, actorType: 'user', actorRef: asker.userId, eventType: MERGED,
        payload: { sourceSessionId: source.id, importedObjects: objectIds.length, restore },
      });
      return { kind: 'merged', session: workedSession(target, title, revision) };
    }),

    unmerge: (asker, { targetSessionId, mergeId, now }) => inTransaction<UnmergeResult>(db, async (tx) => {
      const [event] = await tx.select({ revision: creationSessionEvents.revision, payload: creationSessionEvents.payload }).from(creationSessionEvents)
        .where(and(eq(creationSessionEvents.sessionId, targetSessionId), eq(creationSessionEvents.eventType, MERGED), sql`${creationSessionEvents.payload} #>> '{restore,mergeId}' = ${mergeId}`))
        .orderBy(desc(creationSessionEvents.revision)).limit(1);
      const record = (event?.payload as { restore?: MergeRecord } | undefined)?.restore;
      if (!event || !record) return { kind: 'missing' };
      const both = await openBoth(tx, asker, targetSessionId, record.sourceSessionId);
      if (!both) return { kind: 'missing' };
      const { target, source } = both;
      if (target.status !== 'active') return refused('session_not_active', target.id);
      if (source.status !== 'archived') return refused('session_changed', source.id);
      if (target.canvasRevision !== event.revision) return refused('session_changed', target.id);
      if (await hasAgentRunning(tx, target, now)) return refused('session_running', target.id);

      const gone = new Set(record.objectIds);
      await inChunks(record.connectionIds, (ids) => tx.delete(creationSessionConnections).where(and(eq(creationSessionConnections.sessionId, target.id), inArray(creationSessionConnections.id, ids))));
      await inChunks(record.objectIds, (ids) => tx.delete(creationSessionObjects).where(and(eq(creationSessionObjects.sessionId, target.id), inArray(creationSessionObjects.id, ids))));
      await unpinRemovedObjectComments(asDb(tx), target.tenantId, target.id, now);
      await tx.delete(creationSessionTimeline).where(and(eq(creationSessionTimeline.sessionId, target.id), like(creationSessionTimeline.clientMessageId, `${mergedMessagesOf(mergeId)}%`)));
      if (record.projectIds.length > 0) {
        await tx.delete(creationSessionProjectLinks).where(and(eq(creationSessionProjectLinks.sessionId, target.id), inArray(creationSessionProjectLinks.projectId, record.projectIds), copyableLinkFilter));
      }
      const added = new Set(record.agentIds);
      if (added.size > 0) {
        await tx.delete(agentAssignments).where(scopedToTenant(agentAssignments, target.tenantId, eq(agentAssignments.scope, 'canvas'), eq(agentAssignments.scopeId, target.id), inArray(agentAssignments.id, record.agentIds)));
      }
      await Promise.all((await agentRowsOf(tx, target)).flatMap((row) => {
        const access = accessWithout(row.session?.access, gone);
        return access ? [tx.update(agentAssignments).set({ access, updatedAt: now }).where(scopedToTenant(agentAssignments, target.tenantId, eq(agentAssignments.id, row.id)))] : [];
      }));

      // Something else may stand by now where one of them stood.
      await lockGround(tx, target);
      const [worldArea = null, sourceArea = null] = await placesFor(
        tx, target, [readSessionArea(record.before.worldArea), readSessionArea(source.worldArea)], [target.id, source.id],
      );
      const title = target.title === record.after.title ? record.before.title : target.title;
      const revision = target.canvasRevision + 1;
      const touched = { updatedBy: asker.userId, updatedAt: now, lastActivityAt: now };
      await tx.update(creationSessions).set({ ...touched, title, canvasRevision: revision, worldArea }).where(ofSession(target));
      await tx.update(creationSessions).set({ ...touched, status: 'active', archivedAt: null, worldArea: sourceArea }).where(ofSession(source));
      await creationEventStatement(asDb(tx), {
        sessionId: target.id, revision, actorType: 'user', actorRef: asker.userId, eventType: 'session.unmerged',
        payload: { sourceSessionId: source.id, removedObjects: gone.size },
      });
      return { kind: 'unmerged', session: workedSession(target, title, revision), sourceSessionId: source.id, worldArea, sourceArea };
    }),
  };
}
