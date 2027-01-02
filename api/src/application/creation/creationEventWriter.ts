/**
 * THE `creation_session_events` insert: one row builder, one guarded appender.
 *
 * The event row used to be written inline in nine places: the two planners in
 * `creationGraphWriter` and seven callers that built their own `db.insert(creationSessionEvents)`
 * (three in `creationSessionRoutes`, two in `prospectActions`, one in `sellMotionService`, one in
 * `ltiLaunchBridge`). Each spelled the same columns, and none of the seven could be reached by
 * the storage cap, so an append-only history table grew past a plan's allowance through them.
 *
 * {@link creationEventStatement} is the UNEXECUTED insert, for a caller that batches it with the
 * rest of its write (the planners, `merge`, `templates/apply`, the LTI launch).
 * {@link appendCreationEvent} is the standalone append: it runs the tenant storage cap first and
 * answers 402 at the cap, unless the caller names a {@link StorageExemption}. A delete's
 * bookkeeping event passes `cleanup`, so a capped workspace can still delete.
 *
 * `creationGraphWriter` re-exports both, so "the writer" stays the one import for event writes.
 */
import { getTableColumns, sql } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { creationSessionEvents } from '../../infrastructure/database/schema';
import { assertTenantStorageAvailable, type StorageGuardOptions } from '../storage/tenantStorageCap';

/** What a revision's event records. */
export interface CreationEventInput {
  sessionId: string;
  revision: number;
  actorType: string;
  actorRef: string | null;
  eventType: string;
  /** The object the event is ABOUT, when it is about one. */
  objectId?: string | null;
  payload: unknown;
  /** Serialises a retry onto the same revision (`uq_creation_events_idempotency`). */
  idempotencyKey?: string | null;
}

/** The (unexecuted) event insert: the one place its columns are spelled. */
export function creationEventStatement(db: Db, event: CreationEventInput) {
  return db.insert(creationSessionEvents).values({
    sessionId: event.sessionId,
    revision: event.revision,
    actorType: event.actorType,
    actorRef: event.actorRef,
    eventType: event.eventType,
    ...(event.objectId ? { objectId: event.objectId } : {}),
    payload: event.payload,
    ...(event.idempotencyKey !== undefined ? { idempotencyKey: event.idempotencyKey } : {}),
  });
}

/**
 * The columns of an event as members read it. `restore` in a payload is what taking the change back needs (`sessionWork.ts`), agents'
 * settings included: the server's own, and no part of the board's history. It can be as large as the board, so the database leaves it out.
 */
export function shownEventColumns() {
  const { payload, ...others } = getTableColumns(creationSessionEvents);
  const shown = sql<unknown>`CASE WHEN jsonb_typeof(${payload}) = 'object' THEN ${payload} - 'restore'::text ELSE ${payload} END`;
  return { ...others, payload: shown.mapWith(payload).as('payload') };
}

/** Append one event, after the storage cap. `guard.exempt` names a system or cleanup write. */
export async function appendCreationEvent(
  db: Db,
  tenantId: number,
  event: CreationEventInput,
  guard?: StorageGuardOptions,
): Promise<void> {
  await assertTenantStorageAvailable(db, tenantId, guard);
  await creationEventStatement(db, event);
}
