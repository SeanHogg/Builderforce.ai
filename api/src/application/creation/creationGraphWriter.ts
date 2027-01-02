/**
 * THE canvas graph write — one statement builder, every caller.
 *
 * ── WHY IT WAS EXTRACTED ─────────────────────────────────────────────────────────
 * Saving a board is not one statement, it is seven, and they only mean what they say
 * TOGETHER: clear the edges, clear the objects, re-insert both, bump the revision and
 * the preview, append an event carrying the idempotency key, and write a snapshot at
 * the new revision. Run six of the seven and the board is fine and the history has a
 * hole; run them in the wrong order and a foreign key fails halfway.
 *
 * That sequence was written out twice inside `creationSessionRoutes` — once in
 * `PUT /:id/graph` and once in `POST /:id/commands` — and it is about to be needed a
 * third time by the public `/api/v1` item CRUD, which is exactly the moment a repo
 * decides whether it has a primitive or three copies. A third copy is how the two
 * existing ones came to differ already: the `graph` path writes its snapshot with
 * `onConflictDoNothing` and the `commands` path does not.
 *
 * ── WHY IT BUILDS STATEMENTS INSTEAD OF EXECUTING ────────────────────────────────
 * The atomicity is the caller's, and it has to be: `commands` appends the personal
 * viewport update to the same batch, and `merge`/`branch` fold a graph write into a
 * larger one. A helper that ran its own `db.batch` would force those callers back to
 * two transactions and reintroduce the half-written state the batch exists to prevent.
 * So this returns the statements and the caller decides what they are batched WITH.
 *
 * The ORDER of the returned array is load-bearing and is the reason the array is built
 * here rather than spread by each caller: deletes before inserts (an object row cannot
 * be replaced while an edge points at it), inserts before the revision bump (the event
 * and the snapshot describe a graph that must already exist), and the event last among
 * the bookkeeping because its unique constraints are what serialize two concurrent
 * writers onto the same revision.
 */

import { and, eq, sql } from 'drizzle-orm';
import { boardExtentOf, isCreationConnectionKind, isCreationObjectKind, storedObjectBox, storedSessionMarksOf } from '@builderforce/creation-canvas-contract';
import type { Db } from '../../infrastructure/database/connection';
import {
  annotations,
  creationSessionConnections,
  creationSessionObjects,
  creationSessionSnapshots,
  creationSessions,
} from '../../infrastructure/database/schema';
import { newBoardOwnerStatements } from './sessionMembers';
import { creationEventStatement } from './creationEventWriter';
import { lockedSessionId } from './lockedSessionSql';
import { newBoardPreview, previewKeepingFrontier, type BoardCopySource } from './boardFrontier';
import { errorMessageOf } from '../../domain/shared/errors';
import { isUuid } from '../../domain/shared/uuid';

// ONE event insert for every writer: the planners below build it through `creationEventStatement`, and
// the standalone appenders (cap-guarded) are re-exported so callers import event writes from here.
export { appendCreationEvent, creationEventStatement, shownEventColumns, type CreationEventInput } from './creationEventWriter';
/**
 * Only user-visible labels are searchable. Never serialize arbitrary content.
 *
 * It lives beside the writer because it is a property of the ROW being written —
 * `search_text` is a projection of `content` and the two are only ever correct
 * together. It moved here from `creationSessionRoutes`, which still re-exports
 * it so the marketplace listing writer and the existing tests keep their import.
 */
export function creationObjectSearchText(content: unknown): string {
  if (!content || typeof content !== 'object' || Array.isArray(content)) return '';
  const source = content as Record<string, unknown>;
  return ['title', 'subtitle', 'status', 'label']
    .map((key) => typeof source[key] === 'string' ? source[key] as string : '')
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 2_000);
}

/**
 * Expected loser of a concurrent revision or idempotency-key insert race.
 *
 * It reads THIS module's own unique constraints — `uq_creation_events_revision`
 * and `uq_creation_events_idempotency`, the two indexes the statement order above
 * exists to serialize writers onto, and the snapshot's primary key (session and revision),
 * which `writeBoardSnapshot` may have taken first — which is why it lives beside the writer
 * rather than in the route file that happened to catch it first. Every caller of
 * `creationGraphStatements` has to tell a lost race apart from a real failure,
 * and a second copy of that regex is a caller that starts reporting 500s for a
 * retry it should have translated.
 */
export function isCreationEventWriteConflict(error: unknown): boolean {
  const detail = error && typeof error === 'object'
    ? error as { code?: unknown; constraint?: unknown; message?: unknown }
    : null;
  const text = [detail?.constraint, detail?.message, errorMessageOf(error)]
    .filter((value): value is string => typeof value === 'string')
    .join(' ');
  const isUniqueViolation = detail?.code === '23505' || /duplicate key|unique constraint|23505/i.test(text);
  return isUniqueViolation && /(?:uq_creation_events_(?:revision|idempotency)|creation_session_events_session_id_(?:revision|idempotency_key)_key|creation_session_snapshots_(?:pkey|session_id_revision_pk))/i.test(text);
}

export type GraphObjectInput = {
  id: string;
  kind: string;
  resourceType?: string | null;
  resourceId?: string | null;
  resourceRevision?: string | null;
  canvasData?: unknown;
  content?: unknown;
  /** The newest room schema the WRITER reads in full (`declareRoomSupport`). About the write; never stored. */
  roomSchema?: unknown;
};

export type GraphConnectionInput = {
  id: string;
  sourceObjectId: string;
  targetObjectId: string;
  kind?: string;
  label?: string | null;
  metadata?: unknown;
};

/**
 * The board's card face — what a list, a search result and a tile render without
 * loading the graph. Lives here because it is derived from exactly the objects this
 * module is about to write, and a preview computed from a different array than the
 * one persisted is a tile that shows a board that no longer exists.
 */
export function buildPreview(objects: GraphObjectInput[]) {
  return {
    objectCount: objects.length,
    kinds: [...new Set(objects.map((object) => object.kind))].slice(0, 8),
    /** Round ALL of them, which the few below do not tell: the size of its session's ground in the World. */
    extent: boardExtentOf(objects.map(storedObjectBox)),
    /** What the World draws on that ground while nobody is in the session, and the resources behind it, which say who may see it. */
    ...storedSessionMarksOf(objects),
    objects: objects.slice(0, 12).map((object) => ({
      id: object.id, kind: object.kind,
      x: Number((object.canvasData as { x?: number } | undefined)?.x ?? 0),
      y: Number((object.canvasData as { y?: number } | undefined)?.y ?? 0),
      title: String((object.content as { title?: string } | undefined)?.title ?? object.kind).slice(0, 80),
      status: String((object.content as { status?: string } | undefined)?.status ?? '').slice(0, 48) || undefined,
      resourceType: object.resourceType || undefined,
      resourceId: object.resourceId || undefined,
    })),
  };
}

export interface CreationGraphWrite {
  sessionId: string;
  tenantId: number;
  objects: GraphObjectInput[];
  connections: GraphConnectionInput[];
  /** The write only ADDS these, which are in `objects` and `connections` too: what the board had keeps its rows, with who made and who holds them. */
  added?: { objects: GraphObjectInput[]; connections: GraphConnectionInput[] };
  /** The revision the board will be AT once these statements commit. */
  revision: number;
  /**
   * Who is writing. `actorType` is 'user' for a session member, 'api' for a
   * `tenant_api_keys` caller on `/api/v1`. `authorUserId` is what lands in the rows'
   * `created_by`/`updated_by` columns and is NULL for a key-authenticated caller —
   * a key is not a person, and stamping one with a borrowed user id is how an audit
   * trail starts naming the wrong actor.
   */
  actorType: 'user' | 'agent' | 'api';
  actorRef: string;
  authorUserId: string | null;
  eventType: string;
  eventPayload: unknown;
  idempotencyKey: string | null;
  /** The BOARD viewport to persist. Pass the existing one to leave it unchanged. */
  viewport: unknown;
  /**
   * The viewport the snapshot records, when it differs from the board's.
   *
   * `POST /:id/commands` is the case: a `viewport.set` command moves the CALLER's
   * camera, which belongs on their presence row and must not
   * scroll the board for everyone else — but a snapshot is a reading of what this
   * writer saw, so it records the camera the write happened under. Defaults to
   * `viewport`, so the ordinary caller never thinks about it.
   */
  snapshotViewport?: unknown;
  /**
   * `PUT /:id/graph` writes its snapshot with ON CONFLICT DO NOTHING because a
   * client that retries the same save lands on the same revision and must not fail;
   * `POST /:id/commands` deliberately lets the conflict raise, because there the
   * collision means a concurrent writer took the revision and the caller has to be
   * told (it is translated into a 409). Preserved as a flag rather than unified,
   * because they are two different answers to the same race and both are correct
   * for their caller.
   */
  snapshotOnConflictDoNothing?: boolean;
}

/**
 * The `creation_session_objects` row for one graph object — THE mapping from the wire
 * shape to the row, shared by the whole-graph write, the new-board write and the
 * per-object sync write, so a column added to the row is added once.
 */
export function objectInsertRow(sessionId: string, object: GraphObjectInput, authorUserId: string | null) {
  return {
    id: object.id,
    sessionId,
    kind: object.kind.slice(0, 48),
    resourceType: object.resourceType?.slice(0, 64) || null,
    resourceId: object.resourceId?.slice(0, 128) || null,
    resourceRevision: object.resourceRevision?.slice(0, 128) || null,
    canvasData: object.canvasData ?? {},
    content: object.content ?? null,
    searchText: creationObjectSearchText(object.content),
    createdBy: authorUserId,
    updatedBy: authorUserId,
  };
}

/** The `creation_session_connections` row for one graph connection — the twin of {@link objectInsertRow}. */
export function connectionInsertRow(sessionId: string, edge: GraphConnectionInput, authorUserId: string | null) {
  return {
    id: edge.id,
    sessionId,
    sourceObjectId: edge.sourceObjectId,
    targetObjectId: edge.targetObjectId,
    kind: (edge.kind || 'reference').slice(0, 24),
    label: edge.label?.slice(0, 255) || null,
    metadata: edge.metadata ?? null,
    createdBy: authorUserId,
  };
}

/**
 * PRD 39 §2: a comment's pin lives at anchor.canvasObjectId, which has no FK, so the
 * old table's ON DELETE SET NULL obligation lives here: drop the pin on comments pinned
 * to an object the board no longer carries. `objectId` is the kernel registry id. Run
 * AFTER the object rows it reads have been removed — by a whole-graph replace (every
 * object) and by a single object's delete (that object).
 */
export function unpinRemovedObjectComments(db: Db, tenantId: number, sessionId: string, now: Date) {
  return db.update(annotations)
    .set({ anchor: sql`${annotations.anchor} - 'canvasObjectId'`, updatedAt: now })
    .where(and(
      eq(annotations.tenantId, tenantId),
      sql`${annotations.objectId} = (select id from objects
              where tenant_id = ${tenantId}
                and kind = 'creation_session'
                and ref_id = ${sessionId}
              limit 1)`,
      sql`${annotations.anchor}->>'canvasObjectId' not in (select id::text from creation_session_objects where session_id = ${sessionId})`,
    ));
}

/** What a revision bump records: who, what happened, and the idempotency key that serialises a retry. */
export interface RevisionBookkeeping {
  sessionId: string;
  tenantId: number;
  /** The revision the board will be AT once these statements commit. */
  revision: number;
  actorType: 'user' | 'agent' | 'api';
  actorRef: string;
  authorUserId: string | null;
  eventType: string;
  eventPayload: unknown;
  idempotencyKey: string | null;
  /** The object the event is ABOUT, when it is about one (a per-object write). */
  eventObjectId?: string | null;
  /** Further `creation_sessions` columns this write sets (viewport + preview, title, status ...). */
  sessionSet?: Partial<typeof creationSessions.$inferInsert>;
  now: Date;
}

/**
 * The two statements EVERY board write ends its content with: move the session row to
 * the new revision, then append the event that names it. The event is last because its
 * unique constraints (`uq_creation_events_revision`, `uq_creation_events_idempotency`)
 * are what serialise two writers onto one revision and make a retry a no-op — shared by
 * the whole-graph write and the per-object sync write so neither can skip one.
 */
export function revisionBookkeepingStatements(db: Db, write: RevisionBookkeeping): [unknown, unknown] {
  const { sessionId, tenantId, revision, authorUserId, now } = write;
  return [
    db.update(creationSessions).set({
      canvasRevision: revision,
      updatedBy: authorUserId,
      updatedAt: now,
      lastActivityAt: now,
      ...(write.sessionSet ?? {}),
    }).where(and(eq(creationSessions.id, sessionId), eq(creationSessions.tenantId, tenantId))),
    creationEventStatement(db, {
      sessionId,
      revision,
      actorType: write.actorType,
      actorRef: write.actorRef,
      eventType: write.eventType,
      objectId: write.eventObjectId,
      payload: write.eventPayload,
      idempotencyKey: write.idempotencyKey,
    }),
  ];
}

/**
 * The statements that put ONE object on a board: insert it, or replace it when the id is
 * already there. The conflict update is scoped to THIS session, so an id that names an
 * object of another board writes nothing (the caller sees no returned row) instead of
 * overwriting somebody else's card.
 */
export function objectUpsertStatement(db: Db, sessionId: string, object: GraphObjectInput, authorUserId: string | null) {
  const row = objectInsertRow(sessionId, object, authorUserId);
  return db.insert(creationSessionObjects).values(row).onConflictDoUpdate({
    target: creationSessionObjects.id,
    set: {
      kind: row.kind,
      resourceType: row.resourceType,
      resourceId: row.resourceId,
      resourceRevision: row.resourceRevision,
      canvasData: row.canvasData,
      content: row.content,
      searchText: row.searchText,
      updatedBy: authorUserId,
      updatedAt: new Date(),
    },
    setWhere: eq(creationSessionObjects.sessionId, sessionId),
  }).returning({ id: creationSessionObjects.id });
}

/** The statements that take ONE object off a board (its connections go with it by FK cascade). */
export function objectDeleteStatements(db: Db, tenantId: number, sessionId: string, objectId: string, now: Date): unknown[] {
  return [
    db.delete(creationSessionObjects).where(and(eq(creationSessionObjects.id, objectId), eq(creationSessionObjects.sessionId, sessionId)))
      .returning({ id: creationSessionObjects.id }),
    unpinRemovedObjectComments(db, tenantId, sessionId, now),
  ];
}

/** The statement that adds ONE connection to a board, or replaces it when the id is already there (scoped to this session, like {@link objectUpsertStatement}). */
export function connectionUpsertStatement(db: Db, sessionId: string, edge: GraphConnectionInput, authorUserId: string | null) {
  const row = connectionInsertRow(sessionId, edge, authorUserId);
  return db.insert(creationSessionConnections).values(row).onConflictDoUpdate({
    target: creationSessionConnections.id,
    set: {
      sourceObjectId: row.sourceObjectId,
      targetObjectId: row.targetObjectId,
      kind: row.kind,
      label: row.label,
      metadata: row.metadata,
    },
    setWhere: eq(creationSessionConnections.sessionId, sessionId),
  }).returning({ id: creationSessionConnections.id });
}

/** The statement that removes ONE connection from a board. */
export function connectionDeleteStatement(db: Db, sessionId: string, connectionId: string) {
  return db.delete(creationSessionConnections)
    .where(and(eq(creationSessionConnections.id, connectionId), eq(creationSessionConnections.sessionId, sessionId)))
    .returning({ id: creationSessionConnections.id });
}

/**
 * Build the ordered statement list that replaces a board's graph at a new revision.
 * The caller runs them — batched with whatever else must commit atomically alongside.
 */
export function creationGraphStatements(db: Db, write: CreationGraphWrite): unknown[] {
  const { sessionId, tenantId, objects, connections, revision, authorUserId } = write;
  const now = new Date();
  const inserted = write.added ?? { objects, connections };

  const statements: unknown[] = write.added ? [] : [
    db.delete(creationSessionConnections).where(eq(creationSessionConnections.sessionId, lockedSessionId(sessionId))),
    db.delete(creationSessionObjects).where(eq(creationSessionObjects.sessionId, sessionId)),
    unpinRemovedObjectComments(db, tenantId, sessionId, now),
  ];

  if (inserted.objects.length) {
    statements.push(db.insert(creationSessionObjects).values(inserted.objects.map((object) => objectInsertRow(sessionId, object, authorUserId))));
  }

  if (inserted.connections.length) {
    statements.push(db.insert(creationSessionConnections).values(inserted.connections.map((edge) => connectionInsertRow(sessionId, edge, authorUserId))));
  }

  // Built in execution order (bookkeeping, then snapshot) so construction order matches statement order.
  const bookkeeping = revisionBookkeepingStatements(db, {
    sessionId,
    tenantId,
    revision,
    authorUserId,
    actorType: write.actorType,
    actorRef: write.actorRef,
    eventType: write.eventType,
    eventPayload: write.eventPayload,
    idempotencyKey: write.idempotencyKey,
    sessionSet: { viewport: write.viewport, preview: previewKeepingFrontier(buildPreview(objects)) },
    now,
  });

  const snapshot = db.insert(creationSessionSnapshots).values({
    sessionId,
    revision,
    graph: { objects, connections },
    viewport: write.snapshotViewport === undefined ? write.viewport : write.snapshotViewport,
    createdBy: authorUserId,
  });

  statements.push(...bookkeeping, write.snapshotOnConflictDoNothing ? snapshot.onConflictDoNothing() : snapshot);

  return statements;
}

// ---------------------------------------------------------------------------
// Creating a board
// ---------------------------------------------------------------------------

/** One write, with enough about it to say WHICH one failed when the driver
 *  reports only a constraint name — see `describeClaimBatchFailure`. */
export interface PlannedCreationWrite {
  table: string;
  rows: number;
  statement: unknown;
}

export interface NewCreationSession {
  sessionId: string;
  tenantId: number;
  segmentId: string | null;
  title: string;
  objects: GraphObjectInput[];
  connections?: GraphConnectionInput[];
  /** The owner, and the author stamped on every row this writes. */
  authorUserId: string;
  eventType: string;
  eventPayload?: unknown;
  /** The object the creating event is ABOUT, when it is about one. */
  eventObjectId?: string | null;
  idempotencyKey?: string | null;
  /** The board's camera. Defaults to origin. */
  viewport?: unknown;
  /** The owner's own camera, when it differs from the board's (a claim carries one). */
  memberViewport?: unknown;
  copiedFrom?: BoardCopySource;
  /**
   * Extra columns on the `creation_sessions` row — `description`, `folderId`, and
   * the branch lineage a fork records. Deliberately open: they are per-caller
   * FACTS about the new board, not variations on how it is written.
   */
  columns?: Record<string, unknown>;
}

/**
 * The five-statement core every "create a board" path runs, in the one order
 * that works.
 *
 * There were SEVEN hand-written copies of it in `creationSessionRoutes`
 * alone — claim, create, duplicate, branch, from-project, from-build,
 * from-resource — and they had already drifted: `from-project` wrote its session
 * row OUTSIDE the batch (so a failed member insert left a board with no owner),
 * and only two of the seven recorded a `search_text` on the objects they seeded,
 * which is what decides whether a seeded board is findable. Installing a canvas
 * pack from a marketplace template would have been an eighth copy, which is
 * exactly the moment a repo decides whether it has a primitive.
 *
 * Like `creationGraphStatements` it BUILDS statements rather than running them:
 * every caller has extras that must commit in the same batch — the claim row,
 * the project links, the initial timeline message — and a helper that ran its own
 * `db.batch` would force those back into a second transaction.
 *
 * The ORDER is load-bearing: the session row first (everything references it),
 * then its registry object and the owner's membership on it (a board with no member
 * is unreachable), then the graph, then the bookkeeping whose unique constraints
 * serialize concurrent writers.
 */
export function newCreationSessionStatements(db: Db, input: NewCreationSession): PlannedCreationWrite[] {
  const { sessionId, tenantId, authorUserId, objects, connections = [] } = input;
  const viewport = input.viewport ?? { x: 0, y: 0, zoom: 1 };

  const writes: PlannedCreationWrite[] = [
    {
      table: 'creation_sessions',
      rows: 1,
      statement: db.insert(creationSessions).values({
        id: sessionId,
        tenantId,
        segmentId: input.segmentId,
        title: input.title.slice(0, 255),
        preview: newBoardPreview(buildPreview(objects), input.copiedFrom),
        createdBy: authorUserId,
        updatedBy: authorUserId,
        canvasRevision: 1,
        viewport,
        ...(input.columns ?? {}),
      }),
    },
    // The board's registry object, the owner's kernel membership on it (1264), and
    // the owner's presence row (their camera, when the claim carried one) — one
    // primitive for every creator of a board, so none can forget the owner.
    ...newBoardOwnerStatements(db, {
      sessionId, tenantId, title: input.title, ownerUserId: authorUserId, ownerViewport: input.memberViewport,
    }).map((write) => ({ ...write, rows: 1 })),
  ];

  if (objects.length) {
    writes.push({
      table: 'creation_session_objects',
      rows: objects.length,
      statement: db.insert(creationSessionObjects).values(objects.map((object) => objectInsertRow(sessionId, object, authorUserId))),
    });
  }

  if (connections.length) {
    writes.push({
      table: 'creation_session_connections',
      rows: connections.length,
      statement: db.insert(creationSessionConnections).values(connections.map((edge) => connectionInsertRow(sessionId, edge, authorUserId))),
    });
  }

  writes.push(
    {
      table: 'creation_session_events',
      rows: 1,
      statement: creationEventStatement(db, {
        sessionId,
        revision: 1,
        actorType: 'user',
        actorRef: authorUserId,
        eventType: input.eventType,
        objectId: input.eventObjectId,
        payload: input.eventPayload ?? {},
        idempotencyKey: input.idempotencyKey ?? null,
      }),
    },
    {
      table: 'creation_session_snapshots',
      rows: 1,
      statement: db.insert(creationSessionSnapshots).values({
        sessionId,
        revision: 1,
        graph: { objects, connections },
        viewport,
        createdBy: authorUserId,
      }),
    },
  );

  return writes;
}

/**
 * Ids are compared the way POSTGRES compares them.
 *
 * What a canvas id may look like is `isUuid`, the one check the devices' ids are made
 * against: any UUID version, since a derived id (`stableEntityId`) is a version 8 one.
 * It accepts either case, and every uniqueness check below used a
 * case-SENSITIVE `Set` — so `A1B2…` and `a1b2…` passed validation as two
 * distinct objects, and then hit a `uuid` column that considers them the same
 * value. The request died on `duplicate key value violates unique constraint
 * "creation_session_objects_pkey"`, i.e. a 500 for input the validator had
 * already declared valid. A `uuid` is case-insensitive by definition; the
 * validator has to agree with the column it is validating for.
 */
export const uuidKey = (id: string) => id.toLowerCase();

/** The size a board may reach — read by the whole-graph validator below and by the per-edit sync importers. */
export const MAX_CREATION_OBJECTS = 1_000;
export const MAX_CREATION_CONNECTIONS = 4_000;

export function validCreationGraph(objects: GraphObjectInput[], connections: GraphConnectionInput[]): string | null {
  if (objects.length > MAX_CREATION_OBJECTS) return 'A session may contain at most 1,000 objects';
  if (connections.length > MAX_CREATION_CONNECTIONS) return 'A session may contain at most 4,000 connections';
  const ids = new Set<string>();
  for (const object of objects) {
    if (!isUuid(object.id)) return `Invalid object id: ${object.id}`;
    if (!isCreationObjectKind(object.kind)) return `Unsupported object kind: ${object.kind || 'missing'}`;
    if (ids.has(uuidKey(object.id))) return `Duplicate object id: ${object.id}`;
    ids.add(uuidKey(object.id));
  }
  const connectionIds = new Set<string>();
  for (const edge of connections) {
    if (!isUuid(edge.id)) return `Invalid connection id: ${edge.id}`;
    if (connectionIds.has(uuidKey(edge.id))) return `Duplicate connection id: ${edge.id}`;
    connectionIds.add(uuidKey(edge.id));
    if (!ids.has(uuidKey(edge.sourceObjectId)) || !ids.has(uuidKey(edge.targetObjectId))) return 'A connection references an object outside this session';
    if (edge.kind && !isCreationConnectionKind(edge.kind)) return `Unsupported connection kind: ${edge.kind}`;
  }
  return null;
}
