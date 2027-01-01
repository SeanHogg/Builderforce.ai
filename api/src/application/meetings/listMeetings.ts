/**
 * The meeting list: one segment's meetings that the caller may open, newest first, each with its attendees.
 * Who sees what is `listableMeetingSql`, inside the query, so the limit counts the caller's own rows.
 */
import { and, desc, eq, gte, inArray, isNull, or } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { meetingAttendees, meetings } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { listableMeetingSql, type MeetingCaller } from './meetingAccess';

export interface MeetingListFilter {
  segmentId: string;
  projectId?: number;
  /** A review or interview is tracked against one work item, posting or engagement. */
  ticketId?: number;
  jobId?: string;
  engagementId?: string;
  /** Only live meetings and scheduled ones that are undated, ahead, or an hour past their start. */
  upcoming: boolean;
}

export interface MeetingWithAttendees {
  meeting: typeof meetings.$inferSelect;
  attendees: Array<typeof meetingAttendees.$inferSelect>;
}

const MEETING_LIST_LIMIT = 100;
/** A standup that just started is still on the agenda. */
const STARTED_GRACE_MS = 60 * 60 * 1000;

const upcomingOnly = (now: number) => and(
  inArray(meetings.status, ['scheduled', 'live']),
  or(eq(meetings.status, 'live'), isNull(meetings.scheduledAt), gte(meetings.scheduledAt, new Date(now - STARTED_GRACE_MS))),
);

export async function listMeetings(db: Db, caller: MeetingCaller, filter: MeetingListFilter, now = Date.now()): Promise<MeetingWithAttendees[]> {
  const rows = await db.select().from(meetings)
    .where(scopedToTenant(
      meetings, caller.tenantId,
      eq(meetings.segmentId, filter.segmentId),
      listableMeetingSql(caller),
      filter.projectId === undefined ? undefined : eq(meetings.projectId, filter.projectId),
      filter.ticketId === undefined ? undefined : eq(meetings.ticketId, filter.ticketId),
      filter.jobId === undefined ? undefined : eq(meetings.jobId, filter.jobId),
      filter.engagementId === undefined ? undefined : eq(meetings.engagementId, filter.engagementId),
      filter.upcoming ? upcomingOnly(now) : undefined,
    ))
    .orderBy(desc(meetings.scheduledAt), desc(meetings.createdAt))
    .limit(MEETING_LIST_LIMIT);
  if (!rows.length) return [];

  const attendees = await db.select().from(meetingAttendees)
    .where(scopedToTenant(meetingAttendees, caller.tenantId, inArray(meetingAttendees.meetingId, rows.map((row) => row.id))));
  const byMeeting = new Map<string, MeetingWithAttendees['attendees']>(rows.map((row) => [row.id, []]));
  for (const attendee of attendees) byMeeting.get(attendee.meetingId)?.push(attendee);
  return rows.map((meeting) => ({ meeting, attendees: byMeeting.get(meeting.id) ?? [] }));
}
