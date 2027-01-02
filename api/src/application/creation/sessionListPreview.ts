/**
 * A session's stored preview as an answer sends it: one preview is stored for everybody, and a viewer receives only what they may read.
 * It is judged by what it says itself, so it does not matter whether the board has changed since it was stored. What stands on its
 * ground (`marks`) is the World's list to tell (`worldSessions.ts`).
 */
import { inArray } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { creationSessionObjects } from '../../infrastructure/database/schema';
import { closedResources, type IsClosed, type ResourceReader, type ResourceRef } from './resourceAccess';

/** `matchingObjectId`: the object a search found it by. */
type SessionRow = { id: string; preview: unknown; matchingObjectId?: string | null };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** What a stored preview tells of its first objects: also the refs to ask about before it is sent. */
export const previewObjects = (preview: unknown): ResourceRef[] =>
  (isRecord(preview) && Array.isArray(preview.objects) ? preview.objects.filter((object): object is ResourceRef => isRecord(object)) : []);

/** The preview without the objects that are `closed` to its viewer. */
export function readablePreview(preview: unknown, closed: IsClosed): unknown {
  if (!isRecord(preview)) return preview;
  const { marks: _marks, markRefs: _markRefs, ...listed } = preview;
  const objects = previewObjects(preview);
  return objects.some(closed) ? { ...listed, objects: objects.filter((object) => !closed(object)) } : listed;
}

/** The sessions of a list or a search as their viewer may see them, by one question for all of them. */
export async function listedSessions<Row extends SessionRow>(db: Db, rows: readonly Row[], reader: ResourceReader): Promise<Row[]> {
  const matching = rows.flatMap(({ matchingObjectId }) => (matchingObjectId ? [matchingObjectId] : []));
  const found = matching.length === 0 ? [] : await db.select({
    id: creationSessionObjects.id, resourceType: creationSessionObjects.resourceType, resourceId: creationSessionObjects.resourceId,
  }).from(creationSessionObjects).where(inArray(creationSessionObjects.id, matching));
  const closed = await closedResources(db, [...rows.flatMap(({ preview }) => previewObjects(preview)), ...found], reader);
  const hidden = new Set(found.filter(closed).map(({ id }) => id));
  return rows.map((row) => ({
    ...row, preview: readablePreview(row.preview, closed),
    ...(row.matchingObjectId && hidden.has(row.matchingObjectId) ? { matchingObjectId: null } : {}),
  }));
}
