/**
 * Two creation sessions merged into one, and taken apart again, each in one transaction. What is added is worked out by
 * `application/creation/sessionMergePlan.ts`; the rules are `sessionWork.ts`'s.
 *
 * The second session keeps its rows and goes to the archive; the first gets copies, and the comments on its objects themselves. The
 * `session.merged` event names every row the merge added, so taking it back removes those and nothing else. An event on the second
 * says where it went (`mergedSession.ts`).
 */
import { readSessionArea, type SessionRefusal } from '@builderforce/creation-canvas-contract';
import { and, asc, desc, eq, gt, inArray, like, sql } from 'drizzle-orm';
import { copyableLinkFilter } from '../../application/canvas/convertSessionToApp';
import { creationEventStatement } from '../../application/creation/creationEventWriter';
import {
  MAX_CREATION_CONNECTIONS, MAX_CREATION_OBJECTS, connectionInsertRow, objectInsertRow, unpinRemovedObjectComments, validCreationGraph,
} from '../../application/creation/creationGraphWriter';
import { mergedMessagesOf } from '../../application/creation/mergedMessageId';
import { MERGED_INTO, type MergedInto } from '../../application/creation/mergedSession';
import { objectsHeldByOthers } from '../../application/creation/objectLocks';
import {
  accessWithout, planAgentMerge, planCommentMerge, planCommentReturn, planGraphMerge, withNewIds, type BoardGraph, type IdMap, type MovedComment,
} from '../../application/creation/sessionMergePlan';
import { sessionStamp, type Asker, type MergeCommand, type MergeResult, type NotDone, type SessionMergeStore, type UnmergeResult } from '../../application/creation/sessionWorkPorts';
import { inTransaction, type Db, type Tx } from '../database/connection';
import {
  agentAssignments, creationSessionConnections, creationSessionEvents, creationSessionObjects, creationSessionProjectLinks,
  creationSessionTimeline, creationSessions,
} from '../database/schema';
import { scopedToTenant } from '../database/tenantScope';
import { groundInTheWay, placesFor } from './openGroundSql';
import { commentsOn, moveComments } from './sessionCommentSql';
import { lockGround } from './sessionGroundSql';
import { agentRowIn, agentRowsOf, asDb, hasAgentRunning, inChunks, openSession, workedSession, type SessionRow } from './sessionWorkSql';

const MERGED = 'session.merged';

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
  /** The comments that came along, as they were. Absent, like `ids`, in a merge from before they did. */
  comments?: MovedComment[];
  /** Each object of the second session, old id to new. */
  ids?: Record<string, string>;
}

const refused = (refusal: SessionRefusal, sessionId?: string): NotDone => ({ kind: 'refused', refusal, ...(sessionId && { sessionId }) });
const ofSession = (session: SessionRow) => scopedToTenant(creationSessions, session.tenantId, eq(creationSessions.id, session.id));

/** The board is as it was at `revision`. The event of a change that left it as it was before says so, in `asAt`. */
async function isAsAt(tx: Tx, { id, canvasRevision }: SessionRow, revision: number): Promise<boolean> {
  let at = canvasRevision;
  while (at > revision) {
    const [event] = await tx.select({ payload: creationSessionEvents.payload }).from(creationSessionEvents)
      .where(and(eq(creationSessionEvents.sessionId, id), eq(creationSessionEvents.revision, at))).limit(1);
    const before = (event?.payload as { restore?: { asAt?: number } } | undefined)?.restore?.asAt;
    if (typeof before !== 'number' || before >= at) return false;
    at = before;
  }
  return at === revision;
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

/**
 * Both conversations as one, in the order things were said. Readers page a transcript by row id, so it is the ids that are put in order:
 * of the copies, and of the target's messages from the first one on that was said after the earliest copy. Those before it keep theirs.
 */
async function joinConversations(tx: Tx, target: SessionRow, source: SessionRow, mergeId: string, ids: IdMap): Promise<void> {
  const said = await tx.select().from(creationSessionTimeline).where(eq(creationSessionTimeline.sessionId, source.id)).orderBy(asc(creationSessionTimeline.id));
  if (said.length === 0) return;
  const copies = said.map(({ messageRole, body, metadata, createdBy, createdAt }, at) => ({
    sessionId: target.id, clientMessageId: `${mergedMessagesOf(mergeId)}${at}`, messageRole, body, metadata: withNewIds(metadata, ids) ?? {}, createdBy, createdAt,
  }));
  const earliest = copies.reduce((first, { createdAt }) => (createdAt < first ? createdAt : first), copies[0]!.createdAt);
  const [later] = await tx.select({ id: creationSessionTimeline.id }).from(creationSessionTimeline)
    .where(and(eq(creationSessionTimeline.sessionId, target.id), gt(creationSessionTimeline.createdAt, earliest))).orderBy(asc(creationSessionTimeline.id)).limit(1);
  await inChunks(copies, (chunk) => tx.insert(creationSessionTimeline).values(chunk));
  // The copies were written last, so without a later message they are in their place.
  if (!later) return;
  await tx.execute(sql`
    UPDATE ${creationSessionTimeline} SET id = ordered.new_id
    FROM (
      SELECT said.id, nextval(pg_get_serial_sequence('creation_session_timeline', 'id')) AS new_id
      FROM (SELECT id FROM creation_session_timeline WHERE session_id = ${target.id} AND id >= ${later.id} ORDER BY created_at, id) said
    ) ordered
    WHERE creation_session_timeline.id = ordered.id`);
}

/** The projects the source mentions, on the target too. Answers those it added: the target may be linked to one already, in any way. */
async function joinProjects(tx: Tx, target: SessionRow, source: SessionRow, addedBy: string): Promise<number[]> {
  const mentioned = await tx.select({ projectId: creationSessionProjectLinks.projectId }).from(creationSessionProjectLinks)
    .where(and(eq(creationSessionProjectLinks.sessionId, source.id), copyableLinkFilter));
  if (mentioned.length === 0) return [];
  const added = await tx.insert(creationSessionProjectLinks).values(mentioned.map(({ projectId }) => ({ sessionId: target.id, projectId, addedBy })))
    .onConflictDoNothing().returning({ projectId: creationSessionProjectLinks.projectId });
  return added.map(({ projectId }) => projectId);
}

/** Somebody else is editing one of these objects. Their rows stay locked, so nobody begins to before they are gone. */
async function anyHeldByOthers(tx: Tx, sessionId: string, userId: string, now: Date, objectIds: readonly string[]): Promise<boolean> {
  let held = 0;
  await inChunks([...objectIds].sort(), async (ids) => { held += (await objectsHeldByOthers(asDb(tx), sessionId, userId, now, ids)).length; });
  return held > 0;
}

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
        const inTheWay = await groundInTheWay(tx, target, area, [target.id, source.id], asker.userId);
        if (inTheWay?.kind === 'notOpen') return { kind: 'refused', refusal: 'session_area_ground', ground: inTheWay.why };
        if (inTheWay) return { kind: 'refused', refusal: 'session_area_overlap', blocking: inTheWay.blocking };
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
      const said = await commentsOn(tx, source), moved = planCommentMerge(said, plan.ids), came = new Set(moved.map(({ id }) => id));
      await moveComments(tx, target, moved);
      const objectIds = plan.objects.map(({ id }) => id);
      const agentIds = await joinAgents(tx, target, source, command, { ids: plan.ids, addedIds: objectIds, targetIds: board.objects.map(({ id }) => id) });
      const projectIds = await joinProjects(tx, target, source, asker.userId);

      const title = keepNameOf === source.id ? source.title : target.title;
      const revision = target.canvasRevision + 1;
      const touched = { updatedBy: asker.userId, updatedAt: now, lastActivityAt: now };
      await tx.update(creationSessions).set({ ...touched, title, canvasRevision: revision, ...(area && { worldArea: area }) }).where(ofSession(target));
      // Its revision too: whoever has it open reads it again, and is brought to the merged one.
      const sourceRevision = source.canvasRevision + 1;
      await tx.update(creationSessions).set({ ...touched, status: 'archived', archivedAt: now, canvasRevision: sourceRevision }).where(ofSession(source));
      const into: MergedInto = { targetSessionId: target.id, archivedAt: now.getTime(), asAt: source.canvasRevision };
      await creationEventStatement(asDb(tx), {
        sessionId: source.id, revision: sourceRevision, actorType: 'user', actorRef: asker.userId, eventType: MERGED_INTO, payload: { restore: into },
      });
      const restore: MergeRecord = {
        mergeId, sourceSessionId: source.id, before: { title: target.title, worldArea: target.worldArea ?? null }, after: { title },
        objectIds, connectionIds: plan.connections.map(({ id }) => id), agentIds, projectIds,
        comments: said.filter(({ id }) => came.has(id)).map(({ id, anchor }) => ({ id, anchor })), ids: Object.fromEntries(plan.ids),
      };
      await creationEventStatement(asDb(tx), {
        sessionId: target.id, revision, actorType: 'user', actorRef: asker.userId, eventType: MERGED,
        payload: { sourceSessionId: source.id, importedObjects: objectIds.length, restore },
      });
      return { kind: 'merged', session: workedSession(target, title, revision), source: workedSession(source, source.title, sourceRevision) };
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
      if (!await isAsAt(tx, target, event.revision)) return refused('session_changed', target.id);
      if (await hasAgentRunning(tx, target, now)) return refused('session_running', target.id);
      if (await anyHeldByOthers(tx, target.id, asker.userId, now, record.objectIds)) return refused('session_object_held', target.id);

      const gone = new Set(record.objectIds);
      await moveComments(tx, source, planCommentReturn(await commentsOn(tx, target), {
        came: record.comments ?? [], ids: new Map(Object.entries(record.ids ?? {})), addedIds: gone,
      }));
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
      const sourceRevision = source.canvasRevision + 1;
      await tx.update(creationSessions)
        .set({ ...touched, status: 'active', archivedAt: null, worldArea: sourceArea, canvasRevision: sourceRevision }).where(ofSession(source));
      await creationEventStatement(asDb(tx), {
        sessionId: source.id, revision: sourceRevision, actorType: 'user', actorRef: asker.userId, eventType: 'session.restored',
        payload: { restore: { asAt: source.canvasRevision } },
      });
      await creationEventStatement(asDb(tx), {
        sessionId: target.id, revision, actorType: 'user', actorRef: asker.userId, eventType: 'session.unmerged',
        payload: { sourceSessionId: source.id, removedObjects: gone.size, restore: { asAt: event.revision - 1 } },
      });
      return {
        kind: 'unmerged', session: workedSession(target, title, revision), sourceSessionId: source.id,
        source: workedSession(source, source.title, sourceRevision), worldArea, sourceArea,
      };
    }),
  };
}
