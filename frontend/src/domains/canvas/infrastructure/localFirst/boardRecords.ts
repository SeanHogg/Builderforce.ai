/**
 * THE BOARD RECORD VOCABULARY — what a canvas board is as local-first records, with no I/O.
 *
 * A board is not one blob. It is five record types (studio-local-first design §1): the session row
 * (`canvas-board`), one record per object, one per connection, one per transcript message and one
 * per media manifest. Per-object records are what make an edit a small journal event, let two
 * devices edit different cards without a conflict, and let compaction collapse superseded updates
 * object by object.
 *
 * Everything here is a type, a constant or a pure function over ids and payloads: the shapes, the
 * id rules, the event-key rule and the one place a payload is split into what SYNCS and what stays on
 * this device (the viewport and the last server revision are this device's own).
 */

import { givenBoardName, UNNAMED_SESSION, type SessionArea } from '@builderforce/creation-canvas-contract';
import { canonicalJson, omitKeysDeep, stableEntityId, isLocalId, type LocalRecord } from '@builderforce/local-first';
import { normalizeChatMode, type ChatMode } from '@/lib/brain';
import { authorOf, type RecordAuthor } from './boardAuthors';
import { DOCX_RELATIONSHIP_PARAM, withDocxRelationship } from '@/lib/office/docx';
import type {
  PersistableCanvasConnection,
  PersistableCanvasGraph,
  PersistableCanvasObject,
  PersistedCanvasGraph,
} from '../../domain/canvasBoard';

export const CANVAS_BOARD = 'canvas-board' as const;
export const CANVAS_OBJECT = 'canvas-object' as const;
export const CANVAS_EDGE = 'canvas-edge' as const;
export const CANVAS_TIMELINE = 'canvas-timeline' as const;
export const CANVAS_MEDIA = 'canvas-media' as const;

/** The child types: each carries `boardId` and takes its destination from the board. */
export const CANVAS_CHILD_TYPES = [CANVAS_OBJECT, CANVAS_EDGE, CANVAS_TIMELINE, CANVAS_MEDIA] as const;
export type CanvasChildType = (typeof CANVAS_CHILD_TYPES)[number];

/** All five record types are `schemaVersion: 1`. */
export const CANVAS_RECORD_SCHEMA_VERSION = 1;

export interface BoardViewport {
  x: number; y: number; zoom: number;
  /** A person looked there themselves. A view kept before this was written down may be the World's own opening. */
  own?: true;
}

/**
 * The session row. `viewport` and `serverRevision` are THIS DEVICE's: the viewport is never merged
 * between devices, and `serverRevision` is the `canvasRevision` the replica was last reconciled
 * with. Neither is sent (`syncedBoardPayload`), and a write that changes only them is not journaled.
 */
export interface BoardPayload {
  /** The name somebody gave it: absent while nobody did (`givenBoardName` reads it, for older boards were stored with a default). */
  title?: string;
  /** The folder's NAME, the one form both sides hold; null once taken out of its folder. */
  folder?: string | null;
  serverFolder?: string | null;
  mode?: ChatMode;
  initialPrompt?: string;
  branchParentId?: string | null;
  viewport?: BoardViewport;
  serverRevision?: number;
  /** Where a draft stands on the World's ground, as `creation_sessions.world_area` says it for a workspace's board. Never sent. */
  worldArea?: SessionArea | null;
  /** When its person deleted this draft, which can still be brought back: no list has it. `putAwayDrafts.ts` says when it is deleted for good. `true` in an older record. Never sent. */
  putAway?: string | true | null;
  /** The role the server last gave THIS person on the board: kept so a viewer who opens it offline cannot edit. This device's own; never sent. */
  role?: 'viewer' | 'commenter' | 'editor' | 'runner' | 'owner';
}

export type SyncedBoardPayload = Omit<BoardPayload, 'title' | 'viewport' | 'serverRevision' | 'role' | 'serverFolder' | 'branchParentId' | 'worldArea' | 'putAway'> & { title: string };

/** One persisted node (`persistedGraphFromBoard`) plus the board it is on. */
export type ObjectPayload = PersistableCanvasObject & { boardId: string };

export interface EdgePayload {
  boardId: string;
  source: string;
  target: string;
  kind: string;
  data: { label: string | null; metadata: Record<string, unknown> };
}

export type TimelineRole = 'user' | 'assistant' | 'system';

export interface TimelinePayload {
  boardId: string;
  clientMessageId: string;
  role: TimelineRole;
  body: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export type MediaStatus = 'local' | 'uploading' | 'uploaded' | 'failed';

/** A blob's manifest. The BYTES are in the `BlobStore`, never in the record. */
export interface MediaPayload {
  boardId: string;
  objectId?: string;
  mimeType: string;
  bytes: number;
  sha256: string;
  name: string;
  status: MediaStatus;
  storageKey?: string;
  /** Upload attempts so far — this device's bookkeeping, not synced. */
  attempts?: number;
  /** ISO time before which a failed upload is not tried again — this device's bookkeeping, not synced. */
  nextAttemptAt?: string;
}

export type SyncedMediaPayload = Omit<MediaPayload, 'attempts' | 'nextAttemptAt'>;

export type BoardRecord = LocalRecord<BoardPayload>;

/** The server's board as the reconcile port hands it over (built from pulled records: `snapshotsFromPulledRecords`). */
export interface ServerBoardSnapshot {
  id: string;
  /** Empty for a board nobody named. */
  title: string;
  folder?: string | null;
  branchParentId?: string | null;
  role?: BoardPayload['role'];
  mode?: ChatMode;
  /** `canvasRevision`. */
  revision: number;
  graph: PersistedCanvasGraph;
  timeline: ReadonlyArray<Omit<TimelinePayload, 'boardId'>>;
  /** Per-record server versions, when the source knows them; the revision stands in otherwise. */
  versions?: Readonly<Record<string, number>>;
  /** Who last wrote each record and when, when the source knows (`actorId` is absent for a platform write). */
  authors?: Readonly<Record<string, RecordAuthor>>;
}

/** The journal's logical-write name, `<entityType>:<id>:v<version>` (the work-management convention). */
export const eventKey = (entityType: string, id: string, version: number): string => `${entityType}:${id}:v${version}`;

/** The key every child event waits on: a board's creating write, whatever local version it was made at. */
export const boardCreateKey = (boardId: string): string => eventKey(CANVAS_BOARD, boardId, 1);

/** A transcript message's record id: the package's one rule, shared with the server's pull projection. */
export { canvasTimelineRecordId as timelineRecordId } from '@builderforce/local-first';

/** A record id the sync envelope accepts: a UUID kept as is, anything else made deterministic. */
export const syncableId = (scope: string, id: string): string => (isLocalId(id) ? id : stableEntityId(`${scope}:${id}`));

/** What an object's `url` says when its bytes are only on this device. */
export const MEDIA_URL_PREFIX = 'media:';
export const mediaUrl = (mediaId: string): string => `${MEDIA_URL_PREFIX}${mediaId}`;

/**
 * One `media:<id>` reference, with the `?docx-rel=<rId>` an imported Word figure carries
 * (`withDocxRelationship`). The relationship id stops at anything that ends a markdown link or a
 * quoted attribute, or at the next query parameter.
 */
const MEDIA_REF = new RegExp(
  `${MEDIA_URL_PREFIX}([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})(?:\\?${DOCX_RELATIONSHIP_PARAM}=([^)\\s"'&]+))?`,
  'g',
);

/**
 * `text` with every `media:<id>[?docx-rel=<rId>]` reference handed to `map`; a reference `map`
 * returns `undefined` for is left as it is. The docx relationship id is passed decoded.
 */
export function replaceMediaRefs(text: string, map: (mediaId: string, docxRel?: string) => string | undefined): string {
  return text.replace(MEDIA_REF, (reference: string, mediaId: string, docxRel: string | undefined) =>
    map(mediaId, docxRel === undefined ? undefined : decodeURIComponent(docxRel)) ?? reference);
}

/** The media ids a payload refers to, by `media:<id>` anywhere in it. */
export function mediaIdsIn(payload: unknown): string[] {
  const found = new Set<string>();
  for (const match of JSON.stringify(payload ?? null).matchAll(MEDIA_REF)) found.add(match[1]!);
  return [...found];
}

/** What leaves the device: the board without this device's own fields. A board nobody named gets its `UNNAMED_SESSION` here, and only here. */
export function syncedBoardPayload(payload: BoardPayload): SyncedBoardPayload {
  const { viewport: _viewport, serverRevision: _serverRevision, role: _role, serverFolder: _serverFolder, branchParentId: _branchParentId, worldArea: _worldArea, putAway: _putAway, ...synced } = payload;
  return { ...synced, title: givenBoardName(payload.title) ?? UNNAMED_SESSION };
}

export function syncedMediaPayload(payload: MediaPayload): SyncedMediaPayload {
  const { attempts: _attempts, nextAttemptAt: _nextAttemptAt, ...synced } = payload;
  return synced;
}

export const objectPayloadOf = (boardId: string, object: PersistableCanvasObject): ObjectPayload => ({ ...object, boardId });

export function edgePayloadOf(boardId: string, connection: PersistableCanvasConnection): EdgePayload {
  return {
    boardId,
    source: connection.sourceObjectId,
    target: connection.targetObjectId,
    kind: connection.kind ?? 'reference',
    data: { label: connection.label ?? null, metadata: connection.metadata },
  };
}

/** The persisted object a record holds (the inverse of `objectPayloadOf`, for the anti-corruption boundary). */
export function persistedObjectOf(id: string, payload: ObjectPayload): PersistableCanvasObject {
  const { boardId: _boardId, ...object } = payload;
  return { ...object, id };
}

export function persistedConnectionOf(id: string, payload: EdgePayload): PersistableCanvasConnection {
  return {
    id,
    sourceObjectId: payload.source,
    targetObjectId: payload.target,
    kind: payload.kind,
    label: payload.data.label,
    metadata: payload.data.metadata,
  };
}

/**
 * An edge record's payload in either shape a pull carries: the device's (`data: { label, metadata }`)
 * or the server importer's / projector's canonical one (flat `label`, `metadata`).
 */
function edgePayloadFromWire(payload: EdgePayload & { label?: string | null; metadata?: Record<string, unknown> | null }): EdgePayload {
  if (payload.data) return payload;
  return { ...payload, data: { label: payload.label ?? null, metadata: payload.metadata ?? {} } };
}

const byCreatedAt = (a: { createdAt: string }, b: { createdAt: string }): number =>
  a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0;

/**
 * Pure: the boards a board-scoped pull returned, one snapshot per `boardId`. The `canvas-board` record
 * gives the title, mode, folder and revision (`payload.canvasRevision`, the server-owned board revision,
 * else the record's version); objects and edges become the graph and transcript messages the timeline
 * (by `createdAt`). Tombstones are skipped. A board with children but no live board record is not
 * returned (deleted, or not readable). `versions` holds each record's server version.
 */
export function snapshotsFromPulledRecords(records: readonly LocalRecord[]): ServerBoardSnapshot[] {
  interface Draft {
    board?: LocalRecord<BoardPayload & { canvasRevision?: number }>;
    objects: PersistableCanvasObject[];
    connections: PersistableCanvasConnection[];
    timeline: Array<Omit<TimelinePayload, 'boardId'>>;
    versions: Record<string, number>;
    authors: Record<string, RecordAuthor>;
  }
  const drafts = new Map<string, Draft>();
  const draftOf = (boardId: string): Draft => {
    let draft = drafts.get(boardId);
    if (!draft) {
      draft = { objects: [], connections: [], timeline: [], versions: {}, authors: {} };
      drafts.set(boardId, draft);
    }
    return draft;
  };
  for (const record of records) {
    if (record.deletedAt) continue;
    if (record.entityType === CANVAS_BOARD) {
      const draft = draftOf(record.id);
      draft.board = record as LocalRecord<BoardPayload & { canvasRevision?: number }>;
      draft.versions[record.id] = record.version;
      continue;
    }
    const boardId = (record.payload as { boardId?: unknown } | null)?.boardId;
    if (typeof boardId !== 'string') continue;
    if (record.entityType === CANVAS_OBJECT) {
      const draft = draftOf(boardId);
      draft.objects.push(persistedObjectOf(record.id, record.payload as ObjectPayload));
      draft.versions[record.id] = record.version;
      draft.authors[record.id] = authorOf(record);
    } else if (record.entityType === CANVAS_EDGE) {
      const draft = draftOf(boardId);
      draft.connections.push(persistedConnectionOf(record.id, edgePayloadFromWire(record.payload as EdgePayload)));
      draft.versions[record.id] = record.version;
      draft.authors[record.id] = authorOf(record);
    } else if (record.entityType === CANVAS_TIMELINE) {
      // A device-pushed message keeps only its canonical fields: its record's time stands in for `createdAt`.
      const draft = draftOf(boardId);
      const { boardId: _boardId, ...message } = record.payload as TimelinePayload;
      draft.timeline.push({ ...message, createdAt: message.createdAt ?? record.occurredAt });
      draft.versions[record.id] = record.version;
    }
  }
  const snapshots: ServerBoardSnapshot[] = [];
  for (const [id, draft] of drafts) {
    if (!draft.board) continue;
    const payload = draft.board.payload;
    snapshots.push({
      id,
      title: givenBoardName(payload.title) ?? '',
      ...(typeof payload.folder === 'string' || payload.folder === null ? { folder: payload.folder } : {}),
      ...(typeof payload.branchParentId === 'string' || payload.branchParentId === null ? { branchParentId: payload.branchParentId } : {}),
      ...(payload.mode !== undefined ? { mode: normalizeChatMode(payload.mode) } : {}),
      revision: typeof payload.canvasRevision === 'number' ? payload.canvasRevision : draft.board.version,
      graph: { objects: draft.objects, connections: draft.connections },
      timeline: draft.timeline.sort(byCreatedAt),
      versions: draft.versions,
      authors: draft.authors,
    });
  }
  return snapshots;
}

/** What changed between two persisted graphs, by id: the objects and connections to write and to delete. */
export interface GraphDiff {
  upsertObjects: PersistableCanvasObject[];
  deleteObjectIds: string[];
  upsertConnections: PersistableCanvasConnection[];
  deleteConnectionIds: string[];
}

/**
 * Two payloads that differ only in key order are the same payload. An absent value (`undefined`) is never the same as
 * a present one, `null` included: the shared canonical form renders a top-level `undefined` as `null`, and a field that
 * went from absent to null is a change the three-way merge must see.
 */
export const samePayload = (a: unknown, b: unknown): boolean =>
  (a === undefined || b === undefined) ? a === b : canonicalJson(a) === canonicalJson(b);

/** The storage-key field the upload queue sets beside a field it rewrote, when that field is not a plain media URL. */
const MEDIA_KEY_COMPANION: Readonly<Record<string, string>> = { sourceMediaUrl: 'sourceFileKey' };
const DEFAULT_MEDIA_COMPANION = 'storageKey';

/** Every field the upload queue rewrites: the URL fields and the storage keys it sets beside them. */
const MEDIA_LOCATION_KEYS: ReadonlySet<string> = new Set([
  'url', DEFAULT_MEDIA_COMPANION, ...Object.keys(MEDIA_KEY_COMPANION), ...Object.values(MEDIA_KEY_COMPANION),
]);

/**
 * A payload without the fields the upload queue rewrites (`MEDIA_LOCATION_KEYS`) — everything else a
 * person edited. A text body (a document's markdown) that embeds `media:<id>` is NOT one of them: two
 * copies that differ only in its rewritten figure URLs still compare as different.
 */
const withoutMediaUrls = (value: unknown): unknown => omitKeysDeep(value, (key) => MEDIA_LOCATION_KEYS.has(key));

/**
 * Whether two payloads differ ONLY in where their media lives. The upload queue rewrites
 * `media:<id>` to the uploaded url (a journaled edit); a tab that still holds the old reference has
 * not edited anything the person could disagree about, so that is a merge, not a conflict.
 */
export const sameExceptMediaUrls = (a: unknown, b: unknown): boolean => canonicalJson(withoutMediaUrls(a)) === canonicalJson(withoutMediaUrls(b));

const same = samePayload;

/** The per-object signature diff of design §3: only the changed, added and removed rows. */
export function diffGraphs(
  prev: Pick<PersistableCanvasGraph, 'objects' | 'connections'>,
  next: Pick<PersistableCanvasGraph, 'objects' | 'connections'>,
): GraphDiff {
  const before = new Map(prev.objects.map((object) => [object.id, object]));
  const beforeEdges = new Map(prev.connections.map((connection) => [connection.id, connection]));
  const nextIds = new Set(next.objects.map((object) => object.id));
  const nextEdgeIds = new Set(next.connections.map((connection) => connection.id));
  return {
    upsertObjects: next.objects.filter((object) => !same(before.get(object.id), object)),
    deleteObjectIds: prev.objects.filter((object) => !nextIds.has(object.id)).map((object) => object.id),
    upsertConnections: next.connections.filter((connection) => !same(beforeEdges.get(connection.id), connection)),
    deleteConnectionIds: prev.connections.filter((connection) => !nextEdgeIds.has(connection.id)).map((connection) => connection.id),
  };
}

/**
 * `value` with media `mediaId` pointed at its uploaded URL — the rewrite the upload queue journals once
 * the bytes are on the server.
 *
 *   - A field that IS `media:<id>` becomes the uploaded URL, and the storage key is set beside it under
 *     the field's companion (`MEDIA_KEY_COMPANION`; `storageKey` for any other field). Media that is still
 *     only on this device (`boardMediaAdopt.ts`) has no storage key, and none is set.
 *   - A string that EMBEDS `media:<id>` (a document's markdown figure) has each reference replaced; an
 *     imported Word figure keeps its `docx-rel` on the uploaded URL. No companion key is set for it.
 */
export function rewriteMediaRefs<T>(value: T, mediaId: string, uploaded: { url: string; storageKey?: string }): T {
  const ref = mediaUrl(mediaId);
  const embedded = (text: string): string => replaceMediaRefs(text, (id, docxRel) => {
    if (id !== mediaId) return undefined;
    return docxRel === undefined ? uploaded.url : withDocxRelationship(uploaded.url, docxRel);
  });
  const walk = (node: unknown): unknown => {
    if (typeof node === 'string') return embedded(node);
    if (Array.isArray(node)) return node.map(walk);
    if (node === null || typeof node !== 'object') return node;
    const companions: Record<string, string> = {};
    const rewritten = Object.fromEntries(Object.entries(node as Record<string, unknown>).map(([key, child]) => {
      if (child !== ref) return [key, walk(child)];
      if (uploaded.storageKey) companions[MEDIA_KEY_COMPANION[key] ?? DEFAULT_MEDIA_COMPANION] = uploaded.storageKey;
      return [key, uploaded.url];
    }));
    return { ...rewritten, ...companions };
  };
  return walk(value) as T;
}

/** Content with its references moved to media its board may name (`boardMediaAdopt.ts`). */
export type MediaRewrite = <T>(value: T) => T;

export { legacyBoardId } from '../../domain/boardId';

/** The legacy import's marker name for one board (`canvas-legacy-import:<localId>`). */
export const legacyImportMark = (localId: string): string => `canvas-legacy-import:${localId}`;
