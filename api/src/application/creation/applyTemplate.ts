/**
 * A template put onto a board that has objects already: its own objects are added beside them, moved clear of the board's corner, and
 * nothing the board had is touched. It is committed as every board write is (`commitBoardGraph`), so a schedule that comes with a
 * template is armed, or waits for its owner's approval, by the same rule as one somebody saves.
 */
import { eq } from 'drizzle-orm';
import { formatResourceRef } from '@builderforce/creation-canvas-contract';
import type { Db } from '../../infrastructure/database/connection';
import { creationSessionConnections, creationSessionObjects, type creationSessions } from '../../infrastructure/database/schema';
import type { Env } from '../../env';
import { commitBoardGraph } from '../canvas/commitBoardGraph';
import type { GraphConnectionInput, GraphObjectInput } from './creationGraphWriter';
import { validateResourceAccess } from './resourceAccess';

interface BoardTemplate { id: string; objects: GraphObjectInput[]; connections: GraphConnectionInput[] }

export type TemplateApplied =
  | { kind: 'applied'; revision: number; objectIds: string[] }
  /** A resource of the template stands on the board already. */
  | { kind: 'duplicate' }
  /** The person may not use a resource of the template or of the board. */
  | { kind: 'denied'; why: string };

const refOf = ({ resourceType, resourceId }: GraphObjectInput): string | null => formatResourceRef(resourceType, resourceId);

/** The template's graph with ids of its own, `by` px from where it was made. */
function movedCopy({ objects, connections }: BoardTemplate, by: number): { objects: GraphObjectInput[]; connections: GraphConnectionInput[] } {
  const ids = new Map(objects.map(({ id }) => [id, crypto.randomUUID()]));
  return {
    objects: objects.map((object) => {
      const at = (typeof object.canvasData === 'object' && object.canvasData !== null ? object.canvasData : {}) as Record<string, unknown>;
      return { ...object, id: ids.get(object.id)!, canvasData: { ...at, x: Number(at.x ?? 0) + by, y: Number(at.y ?? 0) + by } };
    }),
    connections: connections.map((edge) => ({
      ...edge, id: crypto.randomUUID(), sourceObjectId: ids.get(edge.sourceObjectId)!, targetObjectId: ids.get(edge.targetObjectId)!,
    })),
  };
}

export async function applyTemplate(db: Db, env: Env, { session, userId, template }: {
  session: typeof creationSessions.$inferSelect; userId: string; template: BoardTemplate;
}): Promise<TemplateApplied> {
  const [objectRows, connectionRows] = await Promise.all([
    db.select().from(creationSessionObjects).where(eq(creationSessionObjects.sessionId, session.id)),
    db.select().from(creationSessionConnections).where(eq(creationSessionConnections.sessionId, session.id)),
  ]);
  const stored: GraphObjectInput[] = objectRows.map(({ id, kind, resourceType, resourceId, resourceRevision, canvasData, content }) => (
    { id, kind, resourceType, resourceId, resourceRevision, canvasData, content }));
  const edges: GraphConnectionInput[] = connectionRows.map(({ id, sourceObjectId, targetObjectId, kind, label, metadata }) => (
    { id, sourceObjectId, targetObjectId, kind, label, metadata }));
  const standing = new Set(stored.map(refOf));
  if (template.objects.some((object) => { const ref = refOf(object); return ref !== null && standing.has(ref); })) return { kind: 'duplicate' };

  const added = movedCopy(template, 80 + stored.length * 12);
  const objects = [...stored, ...added.objects];
  const why = await validateResourceAccess(db, objects, session.tenantId, session.segmentId, userId);
  if (why) return { kind: 'denied', why };
  const revision = session.canvasRevision + 1;
  await commitBoardGraph(db, env, {
    sessionId: session.id, tenantId: session.tenantId,
    objects, connections: [...edges, ...added.connections], added,
    revision,
    actorType: 'user', actorRef: userId, authorUserId: userId,
    eventType: 'template.applied', eventPayload: { templateId: template.id, objectCount: added.objects.length },
    idempotencyKey: null,
    viewport: session.viewport,
    snapshotOnConflictDoNothing: false,
  }, { before: stored.map(({ id, content }) => ({ id, content })), previewBefore: session });
  return { kind: 'applied', revision, objectIds: added.objects.map(({ id }) => id) };
}
