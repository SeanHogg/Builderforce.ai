/**
 * "May this caller place THESE resources on a board?" — THE resource-reference gate.
 *
 * A session permission never grants access to the resources placed inside it. Every
 * authoritative reference (`resourceType` + `resourceId`) on a graph object is validated
 * against the active tenant and segment before the object is written. Canvas-native
 * drafts have no resource ref and pass. What each type of resource is checked by is
 * `resourceAvailability.ts`.
 *
 * It moved here from a closure inside `creationSessionRoutes` when the sync importer for
 * a canvas object (`creation/sync/importSyncedCanvasObject.ts`) became the second caller:
 * a second copy of an authorization check is the copy that keeps granting access after
 * the original learns to refuse. The route keeps a one-line wrapper over its own `db`.
 */

import { inArray } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { creationSessions } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import type { ChatReader } from '../brain/chatAccess';
import type { GraphObjectInput } from './creationGraphWriter';
import { RESOURCE_CHECKS } from './resourceAvailability';
import { isUuid } from '../../domain/shared/uuid';

export const restrictedResourceContent = (kind: string) => ({
  kind, title: 'Access required', status: 'Permission missing', redacted: true, canRequestAccess: true,
});

/** Who reads a board, and in which workspace and segment it is. Several who read the same thing receive what `EVERY_TEAMMATE` may. */
export interface ResourceReader { tenantId: number; segmentId: string | null; userId: ChatReader }

/** What an object says it stands for. */
export type ResourceRef = { resourceType?: string | null; resourceId?: string | null };

/** Each resource once, by its type. */
function idsByType(refs: readonly ResourceRef[]): Map<string, Set<string>> {
  const ids = new Map<string, Set<string>>();
  for (const { resourceType, resourceId } of refs) {
    if (resourceType && resourceId) ids.set(resourceType, (ids.get(resourceType) ?? new Set()).add(resourceId));
  }
  return ids;
}

/** Whether something that stands for this resource is closed to the reader it was asked for. What stands for none is open. */
export type IsClosed = (ref: ResourceRef) => boolean;

/**
 * Which of the resources behind `refs` this reader may not open: THE rule of what a viewer receives of a board, its preview and its
 * marks. Every resource is asked about once, in a question for each type, however many boards the refs come from.
 */
export async function closedResources(db: Db, refs: readonly ResourceRef[], { tenantId, segmentId, userId }: ResourceReader): Promise<IsClosed> {
  if (!segmentId) return ({ resourceType, resourceId }) => Boolean(resourceType && resourceId);
  const ids = idsByType(refs);
  const refused = new Map(await Promise.all(Object.entries(RESOURCE_CHECKS).map(async ([type, check]) => {
    const asked = ids.get(type);
    return [type, asked ? await check({ db, tenantId, segmentId, userId }, [...asked]) : null] as const;
  })));
  return ({ resourceType, resourceId }) => Boolean(resourceType && resourceId && refused.get(resourceType)?.has(resourceId));
}

/** The ids of those objects that stand for something this reader may not open. To them such an object reads as `restrictedResourceContent`. */
export async function unreadableObjects(db: Db, objects: readonly (ResourceRef & { id: string })[], reader: ResourceReader): Promise<Set<string>> {
  const closed = await closedResources(db, objects, reader);
  return new Set(objects.filter(closed).map(({ id }) => id));
}

/** Pull records are stored once for all readers. Apply the current reader's resource gate at delivery. */
export async function redactCanvasPullResources<R extends { entityType: string; payload: unknown }>(
  db: Db,
  tenantId: number,
  userId: string | undefined,
  rows: R[],
): Promise<R[]> {
  if (!userId) return rows;
  const referenced = new Map<number, GraphObjectInput & { boardId: string }>();
  for (const [index, row] of rows.entries()) {
    if (row.entityType !== 'canvas-object' || !row.payload || typeof row.payload !== 'object') continue;
    const payload = row.payload as Record<string, unknown>;
    if (typeof payload.kind !== 'string' || typeof payload.resourceType !== 'string' || typeof payload.resourceId !== 'string') continue;
    referenced.set(index, {
      id: String(index), kind: payload.kind, resourceType: payload.resourceType, resourceId: payload.resourceId,
      boardId: typeof payload.boardId === 'string' ? payload.boardId : '',
    });
  }
  if (!referenced.size) return rows;
  const boardIds = [...new Set([...referenced.values()].map(({ boardId }) => boardId).filter((id) => isUuid(id)))];
  const boards = boardIds.length ? await db.select({ id: creationSessions.id, segmentId: creationSessions.segmentId })
    .from(creationSessions).where(scopedToTenant(creationSessions, tenantId, inArray(creationSessions.id, boardIds))) : [];
  const segments = new Map(boards.map(({ id, segmentId }) => [id, segmentId]));
  const decisions = new Map<string, Promise<string | null>>();
  return Promise.all(rows.map(async (row, index) => {
    const ref = referenced.get(index);
    if (!ref) return row;
    const segment = segments.get(ref.boardId);
    const key = JSON.stringify([segment, ref.resourceType, ref.resourceId]);
    let decision = decisions.get(key);
    if (!decision) {
      decision = validateResourceAccess(db, [ref], tenantId, segment ?? null, userId);
      decisions.set(key, decision);
    }
    if (!(await decision)) return row;
    return { ...row, payload: {
      ...(row.payload as Record<string, unknown>), resourceId: null, resourceRevision: null,
      content: restrictedResourceContent(ref.kind),
    } };
  }));
}

/** The reason the references are refused, or null when every one is the caller's to use. */
export async function validateResourceAccess(
  db: Db,
  objects: GraphObjectInput[],
  tenantId: number,
  segmentId: string | null,
  userId: string,
): Promise<string | null> {
  if (!segmentId) return 'This session is missing its workspace segment';
  const ids = idsByType(objects);
  for (const [type, check] of Object.entries(RESOURCE_CHECKS)) {
    const asked = ids.get(type);
    const [why] = asked ? (await check({ db, tenantId, segmentId, userId }, [...asked])).values() : [];
    if (why) return why;
  }
  return null;
}
