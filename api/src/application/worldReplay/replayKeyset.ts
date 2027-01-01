/**
 * World replay — one order over records of several tables and two databases.
 *
 * Records sort by (instant, lane, id). Instants are compared as the database keeps them, to the microsecond: a JS `Date`
 * would cut them to milliseconds and a page boundary inside one millisecond would skip or repeat records. So an instant
 * travels as text (`2026-12-31T10:20:30.123456`, UTC), which also sorts correctly as text.
 */
import { sql, type SQL, type SQLWrapper } from 'drizzle-orm';
import { z } from 'zod';
import { RequestValidationError } from '../../domain/shared/errors';
import { base64UrlDecode, base64UrlEncode } from '../../domain/shared/bytes';
import { parseJsonOr } from '../../domain/shared/json';
import { isUuid } from '../../domain/shared/uuid';

/** What a lane's ids are in the database. */
export type ReplayIdType = 'integer' | 'uuid';

/** Records of a range `[at, to)` for one lane, in order, after the cursor. */
export interface ReplayWindow {
  /** Where to begin. */
  at: string;
  /** With an id, begin after that record of `at`; `'at'` begins with every record of that instant; `'after'` skips it. */
  from: { afterId: string } | 'at' | 'after';
  to: string;
  limit: number;
}

/** Where a page ended. `lane` -1: before every record of `at`. */
export interface ReplayCursor {
  at: string;
  lane: number;
  id: string;
  /** The last `seq` given out, so the next page's are higher. */
  seq: number;
}

const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}$/;

/** ms since the epoch → an instant. */
export const instantOf = (ms: number): string => `${new Date(ms).toISOString().slice(0, -1)}000`;
/** An instant → ms since the epoch. */
export const msOf = (instant: string): number => Date.parse(`${instant.slice(0, 23)}Z`);
/** An instant → µs since the epoch: below 2^53 until the year 2255, so it is exact. */
export const microsOf = (instant: string): number => msOf(instant) * 1000 + Number(instant.slice(23));

/** A `timestamp` column (UTC by convention here) as an instant. */
export const instantSql = (column: SQLWrapper): SQL<string> => sql<string>`to_char(${column}, 'YYYY-MM-DD"T"HH24:MI:SS.US')`;
/** A `timestamptz` expression as the UTC `timestamp` the others are. */
export const utcSql = (column: SQLWrapper): SQL => sql`(${column} AT TIME ZONE 'UTC')`;
/** An instant as a `timestamp` value. */
export const timestampSql = (instant: string): SQL => sql`${instant}::timestamp`;

/** The records of `window`: `at` is a `timestamp` expression, `id` the record's own column and `idType` its SQL type. */
export function inWindow(at: SQLWrapper, id: SQLWrapper, idType: ReplayIdType, window: ReplayWindow): SQL {
  const before = sql`${at} < ${timestampSql(window.to)}`;
  const since = timestampSql(window.at);
  if (window.from === 'at') return sql`(${at} >= ${since} AND ${before})`;
  if (window.from === 'after') return sql`(${at} > ${since} AND ${before})`;
  return sql`((${at}, ${id}) > (${since}, ${window.from.afterId}::${sql.raw(idType)}) AND ${before})`;
}

/** One lane's window after the cursor. */
export function windowAfter(cursor: ReplayCursor, lane: number, to: string, limit: number): ReplayWindow {
  const from = lane > cursor.lane ? 'at' : lane < cursor.lane ? 'after' : { afterId: cursor.id };
  return { at: cursor.at, from, to, limit };
}

export const startCursor = (from: number): ReplayCursor => ({ at: instantOf(from), lane: -1, id: '', seq: 0 });

export const encodeCursor = (cursor: ReplayCursor): string =>
  base64UrlEncode(JSON.stringify([cursor.at, cursor.lane, cursor.id, cursor.seq]));

const CursorParts = z.tuple([z.string().regex(INSTANT), z.number().int().min(-1), z.string(), z.number().int().nonnegative()]);

/** Whether `id` can be cast to its lane's id type: the cursor is the caller's text until it is checked. */
const ID_OF_TYPE: Readonly<Record<ReplayIdType, (id: string) => boolean>> = {
  integer: (id) => /^\d{1,10}$/.test(id) && Number(id) <= 2_147_483_647,
  uuid: isUuid,
};

/**
 * The cursor a caller sent back, for lanes whose ids are of `idTypes`. One this module did not write is the caller's error,
 * never a wider read.
 */
export function decodeCursor(raw: string, idTypes: readonly ReplayIdType[], range: { from: number; to: number }): ReplayCursor {
  const refused = new RequestValidationError([{ path: 'cursor', message: 'cursor is not one this range returned' }]);
  let text: string;
  try {
    text = base64UrlDecode(raw);
  } catch {
    throw refused;
  }
  const parts = CursorParts.safeParse(parseJsonOr<unknown>(text, null));
  if (!parts.success) throw refused;
  const [at, lane, id, seq] = parts.data;
  const ms = msOf(at);
  // A date the calendar does not have (`02-30`) parses as another one: it must read back as it was written.
  const real = ms >= range.from && ms <= range.to && instantOf(ms).slice(0, 23) === at.slice(0, 23);
  const idType = idTypes[lane];
  if (!real || (lane === -1 ? id !== '' : !idType || !ID_OF_TYPE[idType](id))) throw refused;
  return { at, lane, id, seq };
}
