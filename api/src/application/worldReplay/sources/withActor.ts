/**
 * The records somebody is behind, filtered in the query: a page's limit counts only rows that become events, so a stretch
 * of system rows can neither empty a page nor end a range early.
 */
import { and, inArray, ne, type AnyColumn, type SQL } from 'drizzle-orm';
import { MEMBER_ACTOR_KINDS } from '../replayActors';

/** `ref <> ''` also drops a null ref. */
export const withActor = (kind: AnyColumn, ref: AnyColumn): SQL => and(inArray(kind, [...MEMBER_ACTOR_KINDS]), ne(ref, ''))!;
