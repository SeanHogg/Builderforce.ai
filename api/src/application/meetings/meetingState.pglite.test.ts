/** A meeting's moves against a real Postgres, and the token the attention poll carries for them. */
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import type { Env } from '../../env';
import { __clearL1CacheForTests } from '../../infrastructure/cache/readThroughCache';
import { at, openReplayDb, OTHER_TENANT, SEGMENT, TENANT, uuidOf, type ReplayDb } from '../worldReplay/__fixtures__/replayDb';
import { meetingStateVersion, moveMeeting } from './meetingState';

const CALL = uuidOf(1);
const env = {} as Env;
let store: ReplayDb;
beforeAll(async () => { store = await openReplayDb(); });
afterAll(async () => { await store.client.close(); });
beforeEach(async () => {
  __clearL1CacheForTests();
  await store.reset();
  await store.insert('meetings', { id: CALL, tenant_id: TENANT, segment_id: SEGMENT, kind: 'adhoc', title: 'Call', status: 'scheduled', room_key: 'room', created_at: at(0) });
});

const stored = async () => (await store.client.query<{ status: string; started_at: Date | null; ended_at: Date | null }>('SELECT status, started_at, ended_at FROM meetings')).rows[0]!;

it('regression: a meeting going live, ending or being cancelled changes its tenant\'s token, and nobody else\'s', async () => {
  const other = await meetingStateVersion(env, OTHER_TENANT);
  const seen = new Set([await meetingStateVersion(env, TENANT)]);
  for (const status of ['live', 'ended', 'cancelled'] as const) {
    await moveMeeting(store.db, env, { id: CALL, tenantId: TENANT, startedAt: null }, status);
    expect((await stored()).status).toBe(status);
    seen.add(await meetingStateVersion(env, TENANT));
  }
  expect(seen.size).toBe(4);
  expect(await meetingStateVersion(env, TENANT)).toBe([...seen].at(-1));
  expect(await meetingStateVersion(env, OTHER_TENANT)).toBe(other);
});

it('keeps the first start, and moves no meeting of another tenant', async () => {
  const first = new Date('2026-12-30T09:00:00.000Z');
  await moveMeeting(store.db, env, { id: CALL, tenantId: OTHER_TENANT, startedAt: null }, 'live');
  expect((await stored()).status).toBe('scheduled');
  await moveMeeting(store.db, env, { id: CALL, tenantId: TENANT, startedAt: null }, 'live', first);
  const started = (await stored()).started_at;
  expect(started).not.toBeNull();
  await moveMeeting(store.db, env, { id: CALL, tenantId: TENANT, startedAt: first }, 'live', new Date(first.getTime() + 60_000));
  expect((await stored()).started_at).toEqual(started);
});
