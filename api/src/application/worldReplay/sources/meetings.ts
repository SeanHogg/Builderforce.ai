/**
 * World replay — who was in which of the project's meetings, from when until when.
 *
 * Access: `meetingAccess.ts`, the rule that opens a meeting: a manager or a member of the project's team sees them all,
 * anybody else the ones they organised or are listed in. A meeting of another segment is not read, as in the meeting list.
 */
import { and, asc, eq, isNotNull, sql, type SQL } from 'drizzle-orm';
import { worldMeetingPlace } from '@builderforce/agent-world/replay-page';
import { meetingAttendees, meetings } from '../../../infrastructure/database/schema';
import { scopedToTenant } from '../../../infrastructure/database/tenantScope';
import { DAY_MS } from '../../../domain/shared/time';
import { ownMeetingSql } from '../../meetings/meetingAccess';
import { memberActor } from '../replayActors';
import { inWindow, instantOf, instantSql, msOf, timestampSql, utcSql } from '../replayKeyset';
import type { ReplayAccess, ReplayContext, ReplayLane, ReplayRecord } from '../replayModel';
import { REPLAY_OPENING_LIMIT } from './runs';
import { withActor } from './withActor';

const joinedAt = utcSql(meetingAttendees.joinedAt);
/** Somebody who never left was there until the meeting ended. */
const leftAt = utcSql(sql`coalesce(${meetingAttendees.leftAt}, ${meetings.endedAt})`);

interface Attendance { id: string; at: string; meetingId: string; title: string; memberKind: string; memberRef: string; memberName: string }

function readAttendance({ db, access }: ReplayContext, at: SQL, where: SQL | undefined, limit: number): Promise<Attendance[]> {
  return db
    .select({
      id: meetingAttendees.id, at: instantSql(at), meetingId: meetings.id, title: meetings.title,
      memberKind: meetingAttendees.memberKind, memberRef: meetingAttendees.memberRef, memberName: meetingAttendees.memberName,
    })
    .from(meetingAttendees)
    .innerJoin(meetings, eq(meetings.id, meetingAttendees.meetingId))
    .where(scopedToTenant(
      meetingAttendees, access.tenantId,
      eq(meetings.tenantId, access.tenantId), eq(meetings.segmentId, access.viewer.segmentId), eq(meetings.projectId, access.projectId ?? -1),
      access.allMeetings ? undefined : ownMeetingSql(access.viewer),
      withActor(meetingAttendees.memberKind, meetingAttendees.memberRef),
      isNotNull(meetingAttendees.joinedAt),
      where,
    ))
    .orderBy(asc(at), asc(meetingAttendees.id))
    .limit(limit);
}

function record(row: Attendance, bodies: ReplayRecord['bodies'], at = row.at): ReplayRecord[] {
  const actor = memberActor(row.memberKind, row.memberRef, row.memberName);
  return actor ? [{ at, id: row.id, actor, bodies }] : [];
}

const joined = (row: Attendance, at = row.at): ReplayRecord[] => record(row, (agentId) => [
  { type: 'agent.status', agentId, state: 'executing', task: row.title },
  // After the status, which clears where an agent stands.
  { type: 'agent.tool', agentId, tool: 'meeting', phase: 'start', place: worldMeetingPlace(row.meetingId) },
], at);

// No segment, no meetings: an absent scope must close the lane, never widen it.
const open = (access: ReplayAccess): boolean => access.projectId !== null && !!access.viewer.segmentId;

export const meetingsJoined: ReplayLane = {
  source: 'meetings', idType: 'uuid', open,
  async read(context, window) {
    const rows = await readAttendance(context, joinedAt, inWindow(joinedAt, meetingAttendees.id, 'uuid', window), window.limit);
    return { records: rows.flatMap((row) => joined(row)) };
  },
  async opening(context, from) {
    // A day back at most: a meeting nobody ended would otherwise hold its attendees in the room for good.
    const rows = await readAttendance(context, joinedAt, and(
      sql`${joinedAt} < ${timestampSql(from)}`,
      sql`${joinedAt} >= ${timestampSql(instantOf(msOf(from) - DAY_MS))}`,
      sql`(${leftAt} IS NULL OR ${leftAt} >= ${timestampSql(from)})`,
    ), REPLAY_OPENING_LIMIT);
    return rows.flatMap((row) => joined(row, from));
  },
};

export const meetingsLeft: ReplayLane = {
  source: 'meetings', idType: 'uuid', open,
  async read(context, window) {
    const rows = await readAttendance(context, leftAt, inWindow(leftAt, meetingAttendees.id, 'uuid', window), window.limit);
    return { records: rows.flatMap((row) => record(row, (agentId) => [{ type: 'agent.status', agentId, state: 'idle', settled: true }])) };
  },
};
