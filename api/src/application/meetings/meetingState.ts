/**
 * WHICH MEETINGS ARE LIVE — the one writer of a meeting's `status`, and the token that says it moved.
 *
 * A meeting goes live when somebody joins or starts it, or when a ceremony opens its own (`ceremonyMeeting.ts`). Surfaces that
 * count live meetings do not poll the list for that: `GET /api/runtime/attention`, which they already poll, carries the
 * tenant's token, and they read the list again when it differs. The token says nothing of which meeting moved, so it is safe to
 * give to a caller who may open none of them.
 */
import { eq } from 'drizzle-orm';
import type { Env } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { bumpCacheVersionSafe, getCacheVersion } from '../../infrastructure/cache/readThroughCache';
import { meetingAttendees, meetings } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';

const meetingStateKey = (tenantId: number): string => `meetings-state:tenant:${tenantId}`;

/** The tenant's current token. Short-lived in the isolate, so a bump reaches the others about as soon as the rest of the poll's answer. */
export const meetingStateVersion = (env: Env, tenantId: number): Promise<string> =>
  getCacheVersion(env, meetingStateKey(tenantId), { l1TtlMs: 15_000 });

/** Say that a meeting went live or stopped being live. Best-effort: a failure is reported, and the meeting has moved all the same. */
export const bumpMeetingState = (env: Env, tenantId: number): Promise<void> =>
  bumpCacheVersionSafe(env, meetingStateKey(tenantId), 'bumpMeetingState', { details: { tenantId } });

/** Add people to a meeting that is live: it is on their list from now on, so the token moves for them too. */
export async function addToLiveMeeting(
  db: Db, env: Env, meeting: Pick<typeof meetings.$inferSelect, 'id' | 'tenantId'>, people: ReadonlyArray<Omit<typeof meetingAttendees.$inferInsert, 'tenantId' | 'meetingId'>>,
): Promise<void> {
  if (people.length === 0) return;
  await db.insert(meetingAttendees).values(people.map((person) => ({ ...person, tenantId: meeting.tenantId, meetingId: meeting.id })));
  await bumpMeetingState(env, meeting.tenantId);
}

/** Move a meeting on. Its first start is the one that counts, however often it is started. */
export async function moveMeeting(
  db: Db, env: Env, meeting: Pick<typeof meetings.$inferSelect, 'id' | 'tenantId' | 'startedAt'>, status: 'live' | 'ended' | 'cancelled', at: Date = new Date(),
): Promise<void> {
  await db.update(meetings).set({
    status, updatedAt: at,
    ...(status === 'live' ? { startedAt: meeting.startedAt ?? at } : {}),
    ...(status === 'ended' ? { endedAt: at } : {}),
  }).where(scopedToTenant(meetings, meeting.tenantId, eq(meetings.id, meeting.id)));
  await bumpMeetingState(env, meeting.tenantId);
}
