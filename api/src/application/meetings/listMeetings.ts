/**
 * The meeting list: one segment's meetings that the caller may open, newest first, each with its attendees.
 * Who sees what is `listableMeetingSql`, inside the query, so the limit counts the caller's own rows.
 */
import { and, desc, eq, gt, gte, inArray, isNull, or } from 'drizzle-orm';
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
const ATTENDEE_PAGE_SIZE = 500;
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

  const byMeeting = new Map<string, MeetingWithAttendees['attendees']>(rows.map((row) => [row.id, []]));
  // Page across the entire meeting list so a large meeting cannot truncate a later roster.
  const scope = scopedToTenant(meetingAttendees, caller.tenantId, inArray(meetingAttendees.meetingId, [...byMeeting.keys()]));
  const pageAfter = (cursor?: string) => db.select().from(meetingAttendees)
    .where(and(scope, cursor ? gt(meetingAttendees.id, cursor) : undefined))
    .orderBy(meetingAttendees.id)
    .limit(ATTENDEE_PAGE_SIZE);
  let cursor: string | undefined;
  for (;;) {
    const page = await pageAfter(cursor);
    for (const attendee of page) byMeeting.get(attendee.meetingId)?.push(attendee);
    if (page.length < ATTENDEE_PAGE_SIZE) break;
    cursor = page[page.length - 1]!.id;
  }
  return rows.map((meeting) => ({ meeting, attendees: byMeeting.get(meeting.id) ?? [] }));
}
