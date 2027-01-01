/**
 * The meeting list against a real Postgres: which meetings each caller is given, and that the limit counts only those.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ann, at, boss, OTHER_TENANT, openReplayDb, PROJECT, SEGMENT, TENANT, uuidOf, vic, viewer, type ReplayDb } from '../worldReplay/__fixtures__/replayDb';
import { listMeetings, type MeetingListFilter } from './listMeetings';
import { canAccessMeeting, type MeetingCaller } from './meetingAccess';

const OTHER_SEGMENT = '88888888-8888-4888-8888-888888888888';
const DIRECT = uuidOf(1);
const OPEN_CALL = uuidOf(2);
const STANDUP = uuidOf(3);

let store: ReplayDb;
beforeAll(async () => { store = await openReplayDb(); });
afterAll(async () => { await store.client.close(); });

const meeting = (id: string, more: Record<string, unknown> = {}) => ({
  id, tenant_id: TENANT, segment_id: SEGMENT, project_id: null, kind: 'adhoc', title: id, status: 'live', created_by: 'cat', room_key: `room-${id}`,
  scheduled_at: null, created_at: at(0), ...more,
});
const invite = (id: number, meetingId: string, ref: string) => ({
  id: uuidOf(500 + id), tenant_id: TENANT, meeting_id: meetingId, member_kind: 'human', member_ref: ref, member_name: ref, role: 'attendee', response: 'invited',
});

beforeEach(async () => {
  await store.reset();
  await store.insert('meetings',
    meeting(DIRECT, { kind: 'direct', created_at: at(3) }),
    meeting(OPEN_CALL, { created_at: at(2) }),
    meeting(STANDUP, { kind: 'standup', project_id: PROJECT, created_at: at(1) }));
  await store.insert('meeting_attendees', invite(1, DIRECT, 'cat'), invite(2, DIRECT, 'dan'));
});

const list = (caller: MeetingCaller, more: Partial<MeetingListFilter> = {}) => listMeetings(store.db, caller, { segmentId: SEGMENT, upcoming: false, ...more });
const ids = async (caller: MeetingCaller, more: Partial<MeetingListFilter> = {}) => (await list(caller, more)).map((row) => row.meeting.id);

describe('who a meeting is listed to', () => {
  it('keeps all attendees across a page boundary and groups later meetings correctly', async () => {
    const guests = Array.from({ length: 501 }, (_, i) => 'guest-' + i);
    await store.client.query(`INSERT INTO meeting_attendees (id, tenant_id, meeting_id, member_kind, member_ref, member_name, role, response)
      SELECT gen_random_uuid(), $1, $2, 'human', 'guest-' || i, 'Guest', 'attendee', 'invited'
      FROM generate_series(0, 500) AS i`, [TENANT, OPEN_CALL]);
    await store.insert('meeting_attendees', invite(512, STANDUP, 'last'));
    const rows = await list(boss);
    const roster = (id: string) => rows.find(({ meeting }) => meeting.id === id)!.attendees.map(({ memberRef }) => memberRef).sort();
    expect(roster(DIRECT)).toEqual(['cat', 'dan']);
    expect(roster(OPEN_CALL)).toEqual(guests.sort());
    expect(roster(STANDUP)).toEqual(['last']);
  });


  it('regression: a member who is not invited is not given the meeting', async () => {
    expect(await ids(vic)).toEqual([]);
  });

  it('regression: an attendee is given the meeting with everybody in it', async () => {
    const rows = await list(viewer('dan', 'developer'));
    expect(rows.map((row) => row.meeting.id)).toEqual([DIRECT]);
    expect(rows[0]?.attendees.map((row) => row.memberRef).sort()).toEqual(['cat', 'dan']);
  });

  it('regression: the organiser is given every meeting they started, listed in it or not', async () => {
    expect(await ids(viewer('cat', 'developer'))).toEqual([DIRECT, OPEN_CALL, STANDUP]);
  });

  it("regression: a member of the project's team is given the project's meetings", async () => {
    expect(await ids(ann)).toEqual([STANDUP]);
  });

  it('regression: a manager is given every meeting of the segment', async () => {
    expect(await ids(boss)).toEqual([DIRECT, OPEN_CALL, STANDUP]);
  });

  it('regression: a meeting of another segment or workspace is given to nobody', async () => {
    expect(await ids(boss, { segmentId: OTHER_SEGMENT })).toEqual([]);
    expect(await ids(viewer('cat', 'developer'), { segmentId: OTHER_SEGMENT })).toEqual([]);
    expect(await ids(viewer('cat', 'owner', OTHER_TENANT))).toEqual([]);
  });

  it("regression: a team of another workspace on the same project does not open the project's meetings", async () => {
    await store.insert('teams', { id: 2, tenant_id: OTHER_TENANT, name: 'Else' });
    await store.insert('team_projects', { id: 2, team_id: 2, project_id: PROJECT });
    await store.insert('team_members', { id: 2, team_id: 2, member_kind: 'human', member_ref: 'vic', member_name: 'Vic' });
    expect(await ids(vic)).toEqual([]);
  });

  it('every meeting in a list can be opened by whoever it is listed to', async () => {
    for (const caller of [boss, ann, vic, viewer('cat', 'developer'), viewer('dan', 'viewer')]) {
      for (const row of await list(caller)) expect(await canAccessMeeting(store.db, caller, row.meeting, row.attendees)).toBe(true);
    }
  });
});

describe('the list itself', () => {
  it("regression: the limit counts the caller's own meetings", async () => {
    await store.insert('meetings', ...Array.from({ length: 101 }, (_, n) => meeting(uuidOf(1_000 + n), { created_at: at(10 + n) })));
    expect(await ids(viewer('dan', 'developer'))).toEqual([DIRECT]);
    expect(await ids(boss)).toHaveLength(100);
  });

  it('upcoming keeps live, undated, coming and just started meetings', async () => {
    const now = Date.parse(at(0));
    const inMinutes = (minutes: number) => new Date(now + minutes * 60_000).toISOString();
    await store.insert('meetings',
      meeting(uuidOf(20), { status: 'scheduled', scheduled_at: inMinutes(30) }),
      meeting(uuidOf(21), { status: 'scheduled', scheduled_at: inMinutes(-30) }),
      meeting(uuidOf(22), { status: 'scheduled', scheduled_at: inMinutes(-90) }),
      meeting(uuidOf(23), { status: 'ended', scheduled_at: inMinutes(-10) }),
      meeting(uuidOf(24), { status: 'scheduled' }));
    const rows = await listMeetings(store.db, boss, { segmentId: SEGMENT, upcoming: true }, now);
    expect(rows.map((row) => row.meeting.id).sort()).toEqual([DIRECT, OPEN_CALL, STANDUP, uuidOf(20), uuidOf(21), uuidOf(24)].sort());
  });

  it('a project filter narrows what the caller may see and never widens it', async () => {
    expect(await ids(boss, { projectId: PROJECT })).toEqual([STANDUP]);
    expect(await ids(vic, { projectId: PROJECT })).toEqual([]);
  });
});
