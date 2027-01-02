/**
 * A BOARD AS ITS VIEWER MAY SEE IT: open, as one of its stored revisions, and as the copy they take of it. In each, an object that
 * stands for something the viewer may not open keeps its kind and its place and says only that access is required.
 */
import { eq } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { creationSessionConnections, creationSessionObjects } from '../../infrastructure/database/schema';
import type { GraphConnectionInput, GraphObjectInput } from './creationGraphWriter';
import { closedResources, restrictedResourceContent, type IsClosed, type ResourceReader, type ResourceRef } from './resourceAccess';
import { previewObjects, readablePreview } from './sessionListPreview';

/** The objects with a placeholder for each that is `closed`. */
function withPlaceholders<Item extends ResourceRef & { kind: string }>(objects: readonly Item[], closed: IsClosed): Item[] {
  return objects.map((object) => (closed(object) ? {
    ...object, resourceId: null, resourceRevision: null, ...('searchText' in object && { searchText: '' }), content: restrictedResourceContent(object.kind),
  } : object));
}

type Board = { id: string; preview: unknown };

/** What is on the board now, and its stored preview. */
export async function visibleBoard(db: Db, { id, preview }: Board, reader: ResourceReader) {
  const [objects, connections] = await Promise.all([
    db.select().from(creationSessionObjects).where(eq(creationSessionObjects.sessionId, id)),
    db.select().from(creationSessionConnections).where(eq(creationSessionConnections.sessionId, id)),
  ]);
  const closed = await closedResources(db, [...objects, ...previewObjects(preview)], reader);
  return { objects: withPlaceholders(objects, closed), connections, preview: readablePreview(preview, closed) };
}

/** The objects of a board as the reader may see them, each with a placeholder where it is closed to them. */
export async function visibleObjects<Item extends ResourceRef & { kind: string }>(db: Db, objects: readonly Item[], reader: ResourceReader): Promise<Item[]> {
  return withPlaceholders(objects, await closedResources(db, objects, reader));
}

/** The graph a revision of the board was stored with (`creation_session_snapshots.graph`). */
export async function visibleSnapshotGraph(db: Db, graph: unknown, reader: ResourceReader): Promise<unknown> {
  const { objects } = (typeof graph === 'object' && graph !== null ? graph : {}) as { objects?: unknown };
  if (!Array.isArray(objects)) return graph;
  return { ...(graph as object), objects: await visibleObjects(db, objects as GraphObjectInput[], reader) };
}

/** The graph of a new board that is the viewer's copy of this one: every object and connection with an id of its own. */
export async function copiedBoard(db: Db, board: Board, reader: ResourceReader): Promise<{ objects: GraphObjectInput[]; connections: GraphConnectionInput[] }> {
  const { objects, connections } = await visibleBoard(db, board, reader);
  const ids = new Map(objects.map(({ id }) => [id, crypto.randomUUID()]));
  return {
    objects: objects.map(({ id, kind, resourceType, resourceId, resourceRevision, canvasData, content }) => ({
      id: ids.get(id)!, kind, resourceType, resourceId, resourceRevision, canvasData, content,
    })),
    connections: connections.map(({ sourceObjectId, targetObjectId, kind, label, metadata }) => ({
      id: crypto.randomUUID(), sourceObjectId: ids.get(sourceObjectId)!, targetObjectId: ids.get(targetObjectId)!, kind, label, metadata,
    })),
  };
}
