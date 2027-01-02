/**
 * THE PULL RECONCILE SOURCE — a board's server copy, read from `/api/sync/v1/pull` by board id
 * (WC-G009), handed to `boardOpen` as a `ServerBoardSnapshot`.
 *
 * A board-scoped pull names the boards it wants (`boardIds`); the server keeps the ones this person may
 * read, projects them on demand and answers with their Canvas records, paged by cursor. The records
 * become snapshots in `snapshotsFromPulledRecords`. A board the answer does not carry is not readable
 * (deleted, never shared, or access revoked): `read` throws `board_not_readable`, which `reconcileBoard`
 * treats as offline — the replica stays on screen.
 *
 * Session facts (role, roster, personal viewport) are not board records: when the caller wants them
 * (`onDetail`), `read` fetches the session's collaboration view (`creationSessionCollaborationApi`,
 * no canvas graph) in parallel with the pull.
 *
 * The client also drops any record whose board was not asked for: an API that predates `boardIds`
 * ignores the field and answers with the whole destination.
 */

import { readMergedInto } from '@builderforce/creation-canvas-contract';
import { CANVAS_ENTITY_TYPES, type EntityDestination, type LocalRecord, type SyncTransport } from '@builderforce/local-first';
import { creationSessionCollaborationApi, type CreationSessionCollaboration } from '@/lib/creationSessionCollaborationApi';
import type { BoardReconcileSource } from './boardOpen';
import { CANVAS_BOARD, snapshotsFromPulledRecords, type ServerBoardSnapshot } from './boardRecords';

export interface PullBoardSourceDeps {
  transport: SyncTransport;
  destination: EntityDestination;
  /** The session facts of each read: role, roster, personal viewport. */
  onDetail?: (detail: CreationSessionCollaboration, objectIds: Set<string>) => void;
  /** The board was merged into this session. Told only with `onDetail`, whose answer says it; `read` throws `board_not_readable` all the same. */
  onMerged?: (into: string) => void;
  /** The snapshot each read produced, before it is reconciled (the place held conflicts are captured). */
  onSnapshot?: (s: ServerBoardSnapshot) => Promise<unknown>;
}

/** What `read` throws when the pull did not carry the board. */
export const BOARD_NOT_READABLE = 'board_not_readable';
/** The server's cap on the boards one pull may name (`MAX_PULL_BOARD_IDS`). */
export const PULL_BOARD_IDS_MAX = 50;
/** Records per pull page (the server clamps to its own page bound). */
export const PULL_BOARD_PAGE_LIMIT = 500;

const CANVAS_TYPES: ReadonlySet<string> = new Set(CANVAS_ENTITY_TYPES);

/** The board a Canvas record belongs to: its own id for a board, `payload.boardId` for a child. */
function boardIdOf(record: LocalRecord): string | undefined {
  if (record.entityType === CANVAS_BOARD) return record.id;
  const boardId = (record.payload as { boardId?: unknown } | null)?.boardId;
  return typeof boardId === 'string' ? boardId : undefined;
}

/**
 * The server's copy of these boards, by board-scoped pull: one request per page per 50 boards,
 * following the cursor. A board missing from the result is not readable. Throws when a request fails.
 */
export async function pullBoardSnapshots(
  deps: Pick<PullBoardSourceDeps, 'transport' | 'destination'>,
  boardIds: string[],
): Promise<ServerBoardSnapshot[]> {
  const ids = [...new Set(boardIds.map((id) => id.toLowerCase()))];
  if (ids.length === 0) return [];
  const requested = new Set(ids);
  const records: LocalRecord[] = [];
  for (let start = 0; start < ids.length; start += PULL_BOARD_IDS_MAX) {
    const chunk = ids.slice(start, start + PULL_BOARD_IDS_MAX);
    let cursor: string | undefined;
    for (;;) {
      const page = await deps.transport.pull({ destination: deps.destination, limit: PULL_BOARD_PAGE_LIMIT, boardIds: chunk, ...(cursor !== undefined ? { cursor } : {}) });
      if (page.resnapshotRequired) throw new Error('board_pull_resnapshot_required');
      for (const record of page.records) {
        const boardId = boardIdOf(record);
        if (CANVAS_TYPES.has(record.entityType) && boardId !== undefined && requested.has(boardId.toLowerCase())) records.push(record);
      }
      // A board pull's last page has no cursor. A short page also ends it: an API that ignores
      // `boardIds` hands its last snapshot page a DELTA cursor, which would never run dry.
      if (!page.cursor || page.records.length < PULL_BOARD_PAGE_LIMIT) break;
      cursor = page.cursor;
    }
  }
  return snapshotsFromPulledRecords(records);
}

export function createPullBoardSource(deps: PullBoardSourceDeps): BoardReconcileSource {
  return {
    async read(boardId: string): Promise<ServerBoardSnapshot> {
      const { onDetail, onSnapshot } = deps;
      const [snapshots, detail] = await Promise.allSettled([
        pullBoardSnapshots(deps, [boardId]),
        onDetail ? creationSessionCollaborationApi.get(boardId) : Promise.resolve(undefined),
      ]);
      const into = detail.status === 'rejected' ? readMergedInto(detail.reason ?? {}) : null;
      if (into !== null) {
        deps.onMerged?.(into);
        throw new Error(BOARD_NOT_READABLE);
      }
      if (snapshots.status === 'rejected') throw snapshots.reason;
      const snapshot = snapshots.value.find((candidate) => candidate.id.toLowerCase() === boardId.toLowerCase());
      if (!snapshot) throw new Error(BOARD_NOT_READABLE);
      if (detail.status === 'rejected') throw detail.reason;
      if (detail.value) {
        snapshot.role = detail.value.role;
        onDetail?.(detail.value, new Set(snapshot.graph.objects.map(({ id }) => id)));
      }
      await onSnapshot?.(snapshot);
      return snapshot;
    },
  };
}
