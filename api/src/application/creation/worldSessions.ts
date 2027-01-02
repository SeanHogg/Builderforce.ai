/**
 * SESSIONS AS AREAS ON THE WORLD'S GROUND — the list the World stands on, and the one way a session is given a place.
 *
 * The ground is shared by everybody in a workspace segment, a session only by its members. So the list names the caller's own
 * sessions and answers the rest as bare rectangles, and a refused placement names the session in the way only to its members.
 * What an area is, and when two overlap, is the contract's (`sessionArea.ts`).
 */
import {
  MOST_WORLD_MARKS, boardExtentOf, readBoardExtent, readSessionArea, readSessionMarkRefs, readSessionMarks, shareOut,
  type AreaGroundRefusal, type SessionArea, type SessionAreaRect, type SessionMark, type SessionMarkRef, type WorldSessionRow,
  type WorldSessionsResponse,
} from '@builderforce/creation-canvas-contract';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { getOrSetCached } from '../../infrastructure/cache/readThroughCache';
import { versionToken } from '../../infrastructure/cache/versionToken';
import { createWorldSessionStore } from '../../infrastructure/repositories/WorldSessionRepository';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import { closedResources, type IsClosed, type ResourceReader, type ResourceRef } from './resourceAccess';
import { SESSION_ROLE_RANK, isSessionRole } from './sessionRoles';
import { worldSessionsChanged, worldSessionsVersionKey } from './worldSessionsVersion';

/** One ground: a workspace's segment. */
export interface WorldGround {
  tenantId: number;
  segmentId: string | null;
}

/** A session as it is stored, for its World row. */
export interface StoredWorldSession {
  id: string;
  title: string;
  createdAt: Date;
  worldArea: unknown;
  preview: unknown;
  /** Of the board that the preview was made from. */
  revision?: number;
  role: string;
  needsYou: number;
  running: boolean;
}

export interface AreaPlacement {
  sessionId: string;
  /** Who places it: a session in the way is named only when they are in it. */
  userId: string;
  area: SessionArea | null;
  /**
   * The area comes along with a draft that was made elsewhere: the session gets it unless it has a place by now, and where something
   * stands there, on the nearest free ground.
   */
  carried?: boolean;
}

export type AreaPlacementResult =
  /** `area`: where a carried one stands now. */
  | { kind: 'placed'; area?: SessionArea }
  /** No such active session on this ground. */
  | { kind: 'missing' }
  | { kind: 'overlap'; blocking: { id: string; title: string } | null }
  /** It may not stand there, whoever else is on the ground. */
  | { kind: 'notOpen'; why: AreaGroundRefusal }
  /** There is no free ground of this size for a carried one. */
  | { kind: 'full' };

/** Storage of the ground. The Drizzle implementation is `infrastructure/repositories/WorldSessionRepository.ts`. */
export interface WorldSessionStore {
  /** The person's active sessions, oldest first (past the limit the oldest are left out), each with its waiting requests and whether an agent works in it at `now`. */
  sessionsOf(ground: WorldGround, userId: string, now: Date): Promise<StoredWorldSession[]>;
  /** The ground active sessions the person is not in are shown on (`standPlaced`). */
  takenByOthers(ground: WorldGround, userId: string): Promise<SessionAreaRect[]>;
  /**
   * Check and write as one step, the workspace's layout read in it too: of two placements that overlap, or of a placement and a town
   * that is moved there, one is stored. Touches nothing but the area.
   */
  place(ground: WorldGround, placement: AreaPlacement): Promise<AreaPlacementResult>;
}

/** KV's own floor. What changes without a bump (an agent's run, a board's size) is at most this old. */
const CACHE_TTL = { kvTtlSeconds: 60, l1TtlMs: 5_000 } as const;

export const worldSessionsCacheKey = ({ tenantId, segmentId }: WorldGround, userId: string, version: string): string =>
  `world-sessions:refs:t:${tenantId}:s:${segmentId ?? 'none'}:u:${userId}:v:${version}`;

const isPoint = (value: unknown): value is { x: number; y: number } => {
  const point = value as { x?: unknown; y?: unknown } | null;
  return typeof point === 'object' && point !== null && typeof point.x === 'number' && typeof point.y === 'number';
};

/** A card with room round it: what an object is taken to cover in a preview that does not say. */
const ASSUMED_SIZE = { width: 340, height: 300 };

/** The size of a board as its stored preview tells it (`buildPreview`). One stored before previews had an `extent` has a few corners. */
function boardSizeOf(preview: unknown): Pick<WorldSessionRow, 'objectCount' | 'extent'> {
  const { objectCount, objects, extent } = (typeof preview === 'object' && preview !== null ? preview : {}) as { objectCount?: unknown; objects?: unknown; extent?: unknown };
  return {
    objectCount: typeof objectCount === 'number' ? objectCount : 0,
    extent: readBoardExtent(extent) ?? boardExtentOf(Array.isArray(objects) ? objects.filter(isPoint).map(({ x, y }) => ({ x, y, ...ASSUMED_SIZE })) : []),
  };
}

function toRow({ id, title, createdAt, worldArea, preview, revision, role, needsYou, running }: StoredWorldSession, marks: readonly SessionMark[]): WorldSessionRow {
  return {
    id, title, createdAt: createdAt.toISOString(),
    worldArea: readSessionArea(worldArea),
    ...boardSizeOf(preview),
    ...(marks.length > 0 && { marks: [...marks] }),
    ...(revision !== undefined && { revision }),
    needsYou, running,
    canEdit: isSessionRole(role) && SESSION_ROLE_RANK[role] >= SESSION_ROLE_RANK.editor,
  };
}

/** Which of these resources are closed to a reader (`closedResources`). One question, however many sessions they come from. */
export type ClosedTo = (refs: readonly ResourceRef[], reader: ResourceReader) => Promise<IsClosed>;

const withheld = ({ marks: _marks, ...row }: WorldSessionRow): WorldSessionRow => ({ ...row, marksWithheld: true });
const refOf = ([resourceType, resourceId]: SessionMarkRef): ResourceRef => ({ resourceType, resourceId });

/** A person's list as it is cached. `refs`: the resources behind the marks of each session, by its id; null where its preview does not say them. */
interface StoredList extends WorldSessionsResponse { refs: Record<string, readonly SessionMarkRef[] | null> }

export class WorldSessions {
  constructor(
    private readonly store: WorldSessionStore, private readonly closedTo: ClosedTo,
    private readonly env: Env, private readonly now: () => Date = () => new Date(),
  ) {}

  /** A viewer receives marks only for what they may read, and that is asked at every read: no cached list says it. */
  async list(ground: WorldGround, userId: string): Promise<WorldSessionsResponse> {
    const { refs, ...listed } = await this.stored(ground, userId);
    if (!listed.sessions.some(({ marks }) => marks)) return listed;
    const open = await this.openTo({ ...ground, userId }, refs);
    return { ...listed, sessions: listed.sessions.map((row) => (row.marks && !open(row.id) ? withheld(row) : row)) };
  }

  /**
   * Of which sessions a reader may see the marks. A mark does not say which object it is of, so a session tells of all of them or of
   * none. Where it cannot be asked the list still comes, without any.
   */
  private async openTo(reader: ResourceReader, refs: StoredList['refs']): Promise<(sessionId: string) => boolean> {
    try {
      const closed = await this.closedTo(Object.values(refs).flatMap((behind) => behind ?? []).map(refOf), reader);
      return (id) => refs[id]?.every((ref) => !closed(refOf(ref))) ?? false;
    } catch (error) {
      reportCaughtError(error, { source: 'application/creation/worldSessions.ts', operation: 'openTo', context: { tenantId: reader.tenantId } });
      return () => false;
    }
  }

  private async stored(ground: WorldGround, userId: string): Promise<StoredList> {
    const version = await versionToken(this.env, worldSessionsVersionKey(ground.tenantId));
    return getOrSetCached(this.env, worldSessionsCacheKey(ground, userId, version), async () => {
      const [sessions, taken] = await Promise.all([
        this.store.sessionsOf(ground, userId, this.now()),
        this.store.takenByOthers(ground, userId),
      ]);
      const marks = shareOut(sessions.map(({ preview }) => readSessionMarks(preview)), MOST_WORLD_MARKS);
      const rows = sessions.map((session, at) => toRow(session, marks[at] ?? []));
      const refs = Object.fromEntries(sessions.flatMap(({ id, preview }, at) => (rows[at]?.marks ? [[id, readSessionMarkRefs(preview)]] : [])));
      return { sessions: rows, taken, refs };
    }, CACHE_TTL);
  }

  async place(ground: WorldGround, placement: AreaPlacement): Promise<AreaPlacementResult> {
    const result = await this.store.place(ground, placement);
    if (result.kind === 'placed') await worldSessionsChanged(this.env, ground.tenantId);
    return result;
  }
}

export const worldSessionsFor = (db: Db, env: Env): WorldSessions =>
  new WorldSessions(createWorldSessionStore(db), (refs, reader) => closedResources(db, refs, reader), env);
