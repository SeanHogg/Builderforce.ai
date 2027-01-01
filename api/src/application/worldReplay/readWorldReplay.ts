/**
 * World replay — the use case: what really happened in a project or on a board over a time range, as ordered Agent World
 * events (docs/specs/agent-world-systems.md §9.5).
 *
 * Access first and on every call (`replayAccess.ts`), then one page: each lane reads at most a page's worth in one or two
 * queries whatever it holds, the merge orders them, and the page's actors are named together. Only the page is cached.
 */
import type { WorldReplayDay, WorldReplayPage, WorldReplaySource, WorldReplaySourceId } from '@builderforce/agent-world/replay-page';
import type { Env } from '../../env';
import type { DbHandle } from '../shared/dbHandle';
import { limitParam } from '../../domain/shared/boundedInt';
import { RequestValidationError } from '../../domain/shared/errors';
import { DAY_MS, MINUTE_MS, SECOND_MS } from '../../domain/shared/time';
import { getCacheVersion, getOrSetCached } from '../../infrastructure/cache/readThroughCache';
import { projectsListVersionKey } from '../project/projectsListCache';
import { mergeLanes, toEvents } from './mergeReplay';
import { resolveReplayAccess } from './replayAccess';
import { nameActors } from './replayActors';
import { decodeCursor, encodeCursor, instantOf, msOf, startCursor, windowAfter, type ReplayCursor } from './replayKeyset';
import { REPLAY_LANES, REPLAY_RETENTION } from './replayLanes';
import type { LaneRead, ReplayAccess, ReplayContext, ReplayLane, ReplayRecord, ReplayTarget, ReplayViewer } from './replayModel';

export const REPLAY_MAX_RANGE_MS = 31 * DAY_MS;
export const REPLAY_PAGE_DEFAULT = 500;
export const REPLAY_PAGE_MAX = 1000;
/** The newest moments are left for the next read: a row written now may carry a time a moment ago. */
const SETTLE_MS = 2 * SECOND_MS;
/** A range that ended this long ago does not change any more. */
const CLOSED_AFTER_MS = 5 * MINUTE_MS;
const CLOSED_TTL = { kvTtlSeconds: 6 * 60 * 60 } as const;
const OPEN_TTL = { kvTtlSeconds: 60, l1TtlMs: 5 * SECOND_MS } as const;
/** The last ms a four-digit year has: a later one would not be written in the instants' fixed width. */
const LAST_MS = Date.UTC(10_000, 0, 1) - 1;

const SOURCES: readonly WorldReplaySourceId[] = [...new Set(REPLAY_LANES.map((lane) => lane.source))];
const ID_TYPES = REPLAY_LANES.map((lane) => lane.idType);

/** The range as the caller wrote it. */
export interface ReplayRangeInput {
  from?: string;
  to?: string;
  cursor?: string;
  limit?: string;
}

interface ReplayRange {
  from: number;
  to: number;
  limit: number;
  /** Undefined: the first page. */
  cursor: ReplayCursor | undefined;
}

/** What is cached: the page without what depends on when it is asked for. */
interface ReplayBody extends Pick<WorldReplayPage, 'through' | 'more' | 'cursor' | 'events' | 'days'> {
  partial: WorldReplaySourceId[];
}

export function parseReplayRange(input: ReplayRangeInput): ReplayRange {
  const ms = (path: 'from' | 'to'): number => {
    const value = input[path] && /^\d{1,15}$/.test(input[path]) ? Number(input[path]) : NaN;
    if (!(value <= LAST_MS)) throw new RequestValidationError([{ path, message: `${path} must be a time in milliseconds` }]);
    return value;
  };
  const from = ms('from');
  const to = ms('to');
  if (to <= from) throw new RequestValidationError([{ path: 'to', message: 'to must be after from' }]);
  if (to - from > REPLAY_MAX_RANGE_MS) throw new RequestValidationError([{ path: 'to', message: 'the range may span at most 31 days' }]);
  return {
    from, to,
    limit: limitParam(input.limit, REPLAY_PAGE_DEFAULT, REPLAY_PAGE_MAX),
    cursor: input.cursor ? decodeCursor(input.cursor, ID_TYPES, { from, to }) : undefined,
  };
}

const streamOf = (target: ReplayTarget): string => (target.kind === 'project' ? `replay:project:${target.projectId}` : `replay:session:${target.sessionId}`);

/** One page of the replay, or null when there is no such target for this viewer. Throws `RequestValidationError` for a bad range. */
export async function readWorldReplay(
  env: Env, db: DbHandle, viewer: ReplayViewer, target: ReplayTarget, input: ReplayRangeInput, now = Date.now(),
): Promise<WorldReplayPage | null> {
  const access = await resolveReplayAccess(env, db, viewer, target);
  if (!access) return null;
  // After the access, so a range cannot be used to tell a target that exists from one that does not.
  const range = parseReplayRange(input);
  const stream = streamOf(target);
  // Any ticket write moves the token: a ticket that became a security one, or left the project, is out of the next read.
  const version = await getCacheVersion(env, projectsListVersionKey(access.tenantId));
  // The whole access is in the key, viewer included: a page is only ever read back by the person it was built for, with the
  // same access they had.
  const key = `world-replay:${version}:${JSON.stringify([stream, access, range.from, range.to, range.limit, input.cursor ?? ''])}`;
  const { partial, ...body } = await getOrSetCached(
    env, key, () => buildPage({ env, db, access }, stream, range, now),
    range.to <= now - CLOSED_AFTER_MS ? CLOSED_TTL : OPEN_TTL,
  );
  return { from: range.from, to: range.to, ...body, sources: describeSources(access, partial, now) };
}

async function buildPage(context: ReplayContext, stream: string, range: ReplayRange, now: number): Promise<ReplayBody> {
  const first = range.cursor === undefined;
  const cursor = range.cursor ?? startCursor(range.from);
  const horizon = instantOf(Math.min(range.to, now - SETTLE_MS));
  // Nothing has settled past the cursor yet: the same place again, to be asked for later.
  if (horizon <= cursor.at) return { events: [], days: [], partial: [], more: false, through: msOf(cursor.at), cursor: encodeCursor(cursor) };

  const lanes = REPLAY_LANES.map((lane) => (lane.open(context.access) ? lane : null));
  const [reads, opening, days] = await Promise.all([
    Promise.all(lanes.map((lane, index): LaneRead | Promise<LaneRead> =>
      lane?.read(context, windowAfter(cursor, index, horizon, range.limit + 1)) ?? { records: [] })),
    first ? alreadyGoing(context, lanes, cursor.at) : [],
    first ? summarize(context, range, now) : [],
  ]);
  const merged = mergeLanes(reads, range.limit, horizon);
  const records = [...opening, ...merged.records];
  const names = await nameActors(context.db, context.access.tenantId, records.map((record) => record.actor));
  const { events, seq } = toEvents(stream, records, names, cursor.seq);
  return {
    events, days,
    partial: SOURCES.filter((source) => REPLAY_LANES.some((lane, index) => lane.source === source && reads[index]?.partial)),
    more: merged.more,
    through: msOf(merged.next.at),
    cursor: encodeCursor({ ...merged.next, seq }),
  };
}

/** Who was at work, or in a meeting, when the range begins. */
async function alreadyGoing(context: ReplayContext, lanes: ReadonlyArray<ReplayLane | null>, from: string): Promise<ReplayRecord[]> {
  const perLane = await Promise.all(lanes.map((lane) => lane?.opening?.(context, from) ?? []));
  return perLane.flat();
}

/** The daily summaries of the part of the range that is past a source's full detail. */
async function summarize(context: ReplayContext, range: ReplayRange, now: number): Promise<WorldReplayDay[]> {
  const perSource = await Promise.all(SOURCES.map((source) => {
    const retention = REPLAY_RETENTION[source];
    const to = retention ? Math.min(range.to, retention.detailFrom(now)) : range.from;
    return retention && to > range.from && sourceOpen(context.access, source) ? retention.summarize(context, range.from, to) : [];
  }));
  return perSource.flat();
}

const sourceOpen = (access: ReplayAccess, source: WorldReplaySourceId): boolean =>
  REPLAY_LANES.some((lane) => lane.source === source && lane.open(access));

function describeSources(access: ReplayAccess, partial: readonly WorldReplaySourceId[], now: number): WorldReplaySource[] {
  return SOURCES.map((id) => ({
    id,
    open: sourceOpen(access, id),
    detailFrom: REPLAY_RETENTION[id]?.detailFrom(now) ?? null,
    pathsFrom: REPLAY_RETENTION[id]?.pathsFrom?.(now) ?? null,
    ...(partial.includes(id) ? { partial: true as const } : {}),
  }));
}
