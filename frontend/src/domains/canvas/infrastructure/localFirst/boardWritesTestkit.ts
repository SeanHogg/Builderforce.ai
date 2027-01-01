/**
 * TEST KIT: how the fake board server (`boardTestkit.ts`) decides one write, and the records it holds. Its rules are those named there:
 * what a write waits for, a create, and an edit or a delete, each in its own function.
 */

import type { JournalEvent, SyncReceipt } from '@builderforce/local-first';
import { givenBoardName, replacesUnseenFolder, replacesUnseenName, UNNAMED_SESSION } from '@builderforce/creation-canvas-contract';
import { CANVAS_BOARD, type BoardPayload } from './boardRecords';
import type { SentBoardHeader } from './boardChange';

export interface Entity { entityType: string; id: string; version: number; payload: unknown; deleted: boolean }

/** A header as any client sends it: an older one leaves fields out. */
type SentHeader = Partial<SentBoardHeader>;

/** What the server says of one write. */
type Answer = Pick<SyncReceipt, 'status' | 'serverVersion' | 'detail'>;

/**
 * A board's header as the server holds it after a write, always with a title and a mode: what the write sets, over what was held or the
 * defaults of a new board (`importSyncedCanvasBoard`). Undefined when the title is refused. `oldApi`: the whole header as it comes.
 */
function headerAfter({ titleWas, folderWas: _folderWas, ...sent }: SentHeader, held: BoardPayload | undefined, oldApi: boolean): BoardPayload | undefined {
  if (oldApi ? !sent.title?.trim() : [sent.title, titleWas].some((name) => name?.trim() === '')) return undefined;
  const title = oldApi ? sent.title : givenBoardName(sent.title) ?? held?.title ?? UNNAMED_SESSION;
  const folder = sent.folder === undefined ? held?.folder : sent.folder;
  return { ...sent, title, mode: sent.mode ?? (oldApi ? undefined : held?.mode) ?? 'chat', ...(folder === undefined ? {} : { folder }) };
}

const HEADER_FIELDS = ['title', 'mode', 'folder'] as const;
/**
 * Whether the board says all of `after` already. A header that says nothing of the folder (`sent`) leaves it. `folderCounts`:
 * one that does is a change, also where it names the folder the board is in.
 */
const sameHeader = (held: unknown, after: unknown, { folder }: SentHeader, folderCounts: boolean): boolean =>
  HEADER_FIELDS.every((field) => (field === 'folder' && (folderCounts || folder === undefined) ? folder === undefined : (held as BoardPayload)[field] === (after as BoardPayload)[field]));

/** A header that gives no name and no folder, and says so: it is set on the board as it is now, and asks nobody (`importSyncedCanvasBoard`). */
const setsModeAtMost = ({ title, titleWas, folder }: SentHeader, isCreate: boolean): boolean =>
  titleWas !== undefined && givenBoardName(title) === undefined && (title === undefined || title.trim() !== '') && (isCreate ? !folder : folder === undefined);

const entityKey = (type: string, id: string): string => `${type}\u0000${id}`;
const boardOfEvent = (event: JournalEvent): string => event.entityType === CANVAS_BOARD ? event.clientEntityId : (event.payload as { boardId: string }).boardId;
const isCreate = (event: JournalEvent): boolean => event.operation === 'create';
const isDelete = (event: JournalEvent): boolean => event.operation === 'delete';
/** The board header a write sends, if it writes one. */
const headerOf = (event: JournalEvent): SentHeader | undefined => (event.entityType === CANVAS_BOARD && !isDelete(event) ? event.payload as SentHeader : undefined);

const conflict = (detail: string, { version }: Entity): Answer => ({ status: 'conflict', detail, serverVersion: version });
const TITLE_REFUSED: Answer = { status: 'rejected', detail: 'canvas_board_title_invalid' };

export interface BoardRecords {
  put(entity: Entity): void;
  entity(type: string, id: string): Entity | undefined;
  all(): Entity[];
  /** How many writes of the board were accepted. */
  revision(boardId: string): number;
  bump(boardId: string): void;
  /** Decides a write, and makes it when it is accepted. */
  apply(event: JournalEvent): Answer;
}

/** The records of a fake server. `oldApi`: one from before a header said only what somebody set. */
export function createBoardRecords(oldApi: boolean): BoardRecords {
  const entities = new Map<string, Entity>();
  const revisions = new Map<string, number>();
  const accepted = new Set<string>();
  const entity = (type: string, id: string): Entity | undefined => entities.get(entityKey(type, id));
  const put = (made: Entity): void => { entities.set(entityKey(made.entityType, made.id), made); };
  const revision = (boardId: string): number => revisions.get(boardId) ?? 0;
  const bump = (boardId: string): void => { revisions.set(boardId, revision(boardId) + 1); };

  /** Why a write is not looked at: what it needs is not here yet, or its board is deleted. */
  function notNow(event: JournalEvent): Answer | undefined {
    if (event.dependsOn.some((id) => !accepted.has(id))) return { status: 'dependency_pending', detail: 'dependency_unresolved' };
    const board = entity(CANVAS_BOARD, boardOfEvent(event));
    if (event.entityType !== CANVAS_BOARD && !board) return { status: 'dependency_pending', detail: 'canvas_board_unresolved' };
    // Nothing is put on a deleted board, and none is made again. An old API answers a write of the board itself like that of any deleted record.
    if (board?.deleted && !isDelete(event) && !(headerOf(event) && oldApi)) return { status: 'rejected', detail: 'canvas_board_deleted' };
    return undefined;
  }

  /** Whether a header is set on the board as it is now, whatever version it was written over. */
  function setsOverNow(event: JournalEvent, existing: Entity | undefined): boolean {
    const header = headerOf(event);
    if (oldApi || !existing || existing.deleted || !header || !setsModeAtMost(header, isCreate(event))) return false;
    return isCreate(event) || (event.baseVersion !== undefined && event.baseVersion < existing.version);
  }

  function create(event: JournalEvent, existing: Entity | undefined): Answer {
    const header = headerOf(event);
    const payload = header ? headerAfter(header, undefined, oldApi) : event.payload;
    if (payload === undefined) return TITLE_REFUSED;
    // Another device's create of the same record: the same value is acknowledged, another one is a conflict that names the version.
    if (existing) {
      const same = !existing.deleted && (header ? sameHeader(existing.payload, payload, header, oldApi) : JSON.stringify(existing.payload) === JSON.stringify(payload));
      return same ? { status: 'accepted', serverVersion: existing.version } : conflict('entity_already_imported', existing);
    }
    put({ entityType: event.entityType, id: event.clientEntityId, version: 1, payload, deleted: false });
    bump(boardOfEvent(event));
    return { status: 'accepted', serverVersion: 1 };
  }

  /** Whether an edit or a delete was made over something other than what the server holds. */
  function isBehind(event: JournalEvent, base: number, existing: Entity): boolean {
    const header = headerOf(event);
    const held = existing.payload as BoardPayload;
    // A name or a folder never replaces one its writer never saw, whatever version it names.
    if (!oldApi && header && (replacesUnseenName(held.title, header) || replacesUnseenFolder(held.folder, header))) return true;
    // An edit is made over the very version the server holds: one behind it, or ahead of it, is a conflict.
    return isDelete(event) ? base < existing.version : base !== existing.version;
  }

  /** An edit or a delete of a record, or a create that only sets the mode of a board that is there. */
  function change(event: JournalEvent, existing: Entity | undefined, overNow: boolean): Answer {
    if (!existing) return { status: 'rejected', detail: 'entity_not_imported' };
    const base = overNow ? existing.version : event.baseVersion;
    if (base === undefined) return { status: 'rejected', detail: 'base_version_required' };
    // Delete wins: an edit of a tombstone is never applied, and there is no timestamp tie-break.
    if (existing.deleted) return conflict('entity_deleted', existing);
    if (isBehind(event, base, existing)) return conflict('base_version_conflict', existing);
    const header = headerOf(event);
    // The default mode is what an older client's creation says where nobody chose one.
    const sent = header && isCreate(event) && header.mode === 'chat' ? { ...header, mode: undefined } : header;
    const payload = sent ? headerAfter(sent, existing.payload as BoardPayload, oldApi) : event.payload;
    if (payload === undefined) return TITLE_REFUSED;
    // A header that changes nothing is accepted as it stands. An older client that names a folder has numbered its next write on a new version.
    if (sent && sameHeader(existing.payload, payload, sent, oldApi || sent.titleWas === undefined)) return { status: 'accepted', serverVersion: existing.version };
    existing.version += 1;
    existing.payload = payload;
    existing.deleted = isDelete(event);
    bump(boardOfEvent(event));
    return { status: 'accepted', serverVersion: existing.version };
  }

  function decide(event: JournalEvent): Answer {
    const waits = notNow(event);
    if (waits) return waits;
    const existing = entity(event.entityType, event.clientEntityId);
    const overNow = setsOverNow(event, existing);
    return isCreate(event) && !overNow ? create(event, existing) : change(event, existing, overNow);
  }

  return {
    put, entity, revision, bump,
    all: () => [...entities.values()],
    apply(event) {
      const answer = decide(event);
      if (answer.status === 'accepted') accepted.add(event.eventId);
      return answer;
    },
  };
}
