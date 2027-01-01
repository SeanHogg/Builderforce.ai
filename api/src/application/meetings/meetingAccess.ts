/**
 * THE meeting access check — "may this person VIEW/JOIN this meeting".
 *
 * Extracted from `meetingRoutes` (it was a private closure over the request context) so
 * the media-room relay asks the identical question the REST routes do.
 *
 * Cross-tenant is already blocked (meeting rows are fetched by tenantId). Within the
 * tenant a caller may access a meeting when they are: a manager, the organizer, a listed
 * attendee, or — for a project meeting — a member of that project's team. A tenant-wide
 * meeting (no project) is open to any authenticated tenant member holding the link.
 */
import { and, eq, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { meetings, meetingAttendees, teamMembers, teamProjects, teams } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { TenantRole, hasMinRole } from '../../domain/shared/types';
import { loadProjectTeamMembers } from '../metrics/assigneeRecommender';

export interface MeetingCaller { tenantId: number; userId: string; role: TenantRole | string | undefined; }
type MeetingRow = typeof meetings.$inferSelect;
type AttendeeRow = typeof meetingAttendees.$inferSelect;

/** Pass `attendees` when the caller already loaded them; otherwise they are read here. */
export async function canAccessMeeting(
  db: Db,
  caller: MeetingCaller,
  meeting: MeetingRow,
  attendees?: AttendeeRow[],
): Promise<boolean> {
  const userId = caller.userId ?? '';
  if (hasMinRole(caller.role as TenantRole, TenantRole.MANAGER)) return true;
  if (meeting.createdBy === userId) return true;
  const listed = attendees
    ?? await db.select().from(meetingAttendees)
      .where(scopedToTenant(meetingAttendees, caller.tenantId, eq(meetingAttendees.meetingId, meeting.id)));
  if (listed.some((a) => a.memberRef === userId)) return true;
  if (meeting.projectId != null) return canAccessProjectMeetings(db, { ...caller, userId }, meeting.projectId);
  return true; // tenant-wide meeting: any tenant member with the link
}

/** Whether the caller may access EVERY meeting of a project: the two clauses of {@link canAccessMeeting} that do not depend on the meeting. */
export async function canAccessProjectMeetings(db: Db, caller: MeetingCaller, projectId: number): Promise<boolean> {
  if (hasMinRole(caller.role as TenantRole, TenantRole.MANAGER)) return true;
  const members = await loadProjectTeamMembers(db, projectId, caller.tenantId);
  return members.some((m) => m.memberRef === caller.userId);
}

/** The clauses of {@link canAccessMeeting} that name the caller (organizer, listed attendee), for a read of many meetings. */
export function ownMeetingSql(caller: Pick<MeetingCaller, 'tenantId' | 'userId'>): SQL {
  return sql`(${meetings.createdBy} = ${caller.userId} OR EXISTS (
    SELECT 1 FROM ${meetingAttendees} listed
    WHERE listed.meeting_id = ${meetings.id} AND listed.tenant_id = ${caller.tenantId} AND listed.member_ref = ${caller.userId}))`;
}

/**
 * {@link canAccessMeeting} for a read that LISTS or counts meetings, as one predicate inside the query, so a limit, a page
 * and a count are of the rows the caller gets. Undefined means every row (a manager).
 *
 * A meeting with no project opens to a member who holds its link. A list is what hands out links, so there it shows only to
 * the people it names (and to managers).
 */
export function listableMeetingSql(caller: MeetingCaller): SQL | undefined {
  if (hasMinRole(caller.role as TenantRole, TenantRole.MANAGER)) return undefined;
  return sql`(${ownMeetingSql(caller)} OR EXISTS (
    SELECT 1 FROM ${teamProjects} project_team
    JOIN ${teams} team ON team.id = project_team.team_id AND team.tenant_id = ${caller.tenantId}
    JOIN ${teamMembers} teammate ON teammate.team_id = project_team.team_id AND teammate.member_ref = ${caller.userId}
    WHERE project_team.project_id = ${meetings.projectId}))`;
}

/** The meeting whose media room key this is, in the caller's tenant, or null. */
export async function loadMeetingByRoomKey(db: Db, tenantId: number, roomKey: string): Promise<MeetingRow | null> {
  const [row] = await db.select().from(meetings)
    .where(and(eq(meetings.roomKey, roomKey), eq(meetings.tenantId, tenantId)))
    .limit(1);
  return row ?? null;
}
