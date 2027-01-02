/**
 * SESSIONS AS AREAS ON THE WORLD'S GROUND — the list the World stands on, and the one way a session is given a place.
 *
 * The ground is shared by everybody in a workspace segment, a session only by its members. So the list names the caller's own
 * sessions and answers the rest as bare rectangles, and a refused placement names the session in the way only to its members.
 * What an area is, and when two overlap, is the contract's (`sessionArea.ts`).
 */
import {
  boardExtentOf, readBoardExtent, readSessionArea,
  type AreaGroundRefusal, type SessionArea, type SessionAreaRect, type WorldSessionRow, type WorldSessionsResponse,
} from '@builderforce/creation-canvas-contract';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { getOrSetCached } from '../../infrastructure/cache/readThroughCache';
import { versionToken } from '../../infrastructure/cache/versionToken';
import { createWorldSessionStore } from '../../infrastructure/repositories/WorldSessionRepository';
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
  `world-sessions:t:${tenantId}:s:${segmentId ?? 'none'}:u:${userId}:v:${version}`;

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

function toRow({ id, title, createdAt, worldArea, preview, role, needsYou, running }: StoredWorldSession): WorldSessionRow {
  return {
    id, title, createdAt: createdAt.toISOString(),
    worldArea: readSessionArea(worldArea),
    ...boardSizeOf(preview),
    needsYou, running,
    canEdit: isSessionRole(role) && SESSION_ROLE_RANK[role] >= SESSION_ROLE_RANK.editor,
  };
}

export class WorldSessions {
  constructor(private readonly store: WorldSessionStore, private readonly env: Env, private readonly now: () => Date = () => new Date()) {}

  async list(ground: WorldGround, userId: string): Promise<WorldSessionsResponse> {
    const version = await versionToken(this.env, worldSessionsVersionKey(ground.tenantId));
    return getOrSetCached(this.env, worldSessionsCacheKey(ground, userId, version), async () => {
      const [sessions, taken] = await Promise.all([
        this.store.sessionsOf(ground, userId, this.now()),
        this.store.takenByOthers(ground, userId),
      ]);
      return { sessions: sessions.map(toRow), taken };
    }, CACHE_TTL);
  }

  async place(ground: WorldGround, placement: AreaPlacement): Promise<AreaPlacementResult> {
    const result = await this.store.place(ground, placement);
    if (result.kind === 'placed') await worldSessionsChanged(this.env, ground.tenantId);
    return result;
  }
}

export const worldSessionsFor = (db: Db, env: Env): WorldSessions => new WorldSessions(createWorldSessionStore(db), env);
