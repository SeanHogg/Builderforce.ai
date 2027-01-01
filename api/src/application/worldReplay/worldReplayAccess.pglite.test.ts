/**
 * Who may replay what, against REAL Postgres (PGlite) and the real gates: a target a person may not read is null (one 404),
 * and in one they may, each record still passes its own source's rule.
 */
import type { ProtocolEvent, WorldReplayPage } from '@builderforce/agent-world/replay-page';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../../env';
import { __clearL1CacheForTests } from '../../infrastructure/cache/readThroughCache';
import { ann, at, BOARD, boss, call, CARD, FROM, MEETING, NOW, openReplayDb, OTHER_PROJECT, OTHER_TENANT, PROJECT, run, SEGMENT, TENANT, TO, uuidOf, vic, viewer, type ReplayDb } from './__fixtures__/replayDb';
import { readWorldReplay } from './readWorldReplay';
import type { ReplayTarget, ReplayViewer } from './replayModel';

vi.setConfig({ hookTimeout: 60_000, testTimeout: 60_000 });

const env = { AUTH_CACHE_KV: undefined } as unknown as Env;
const project: ReplayTarget = { kind: 'project', projectId: PROJECT };
const board: ReplayTarget = { kind: 'session', sessionId: BOARD };
let store: ReplayDb;

beforeAll(async () => { store = await openReplayDb(); });
afterAll(async () => { await store.client.close(); });
beforeEach(async () => {
  __clearL1CacheForTests();
  await store.reset();
});

const read = (who: ReplayViewer, target: ReplayTarget) => readWorldReplay(env, store.db, who, target, { from: String(FROM), to: String(TO) }, NOW);
const tools = (page: WorldReplayPage | null) => (page?.events ?? []).filter((event): event is Extract<ProtocolEvent, { type: 'agent.tool' }> => event.type === 'agent.tool').map((event) => event.tool);
const isOpen = (page: WorldReplayPage | null, id: string) => page?.sources.find((source) => source.id === id)?.open;

const edit = (n: number, minute: number, more: Record<string, unknown> = {}) => ({
  id: uuidOf(100 + n), session_id: BOARD, revision: n, actor_type: 'user', actor_ref: 'ann', event_type: `edit.${n}`, object_id: CARD, payload: '{}', created_at: at(minute), ...more,
});

describe('a target the viewer may not read', () => {
  it('a project of another workspace is not there', async () => {
    expect(await read(boss, { kind: 'project', projectId: OTHER_PROJECT })).toBeNull();
    expect(await read(viewer('boss', 'owner', OTHER_TENANT), project)).toBeNull();
  });

  it('a person whose project access was taken away reads nothing', async () => {
    await store.insert('user_permission_overrides', { id: uuidOf(300), tenant_id: TENANT, user_id: 'vic', permission: 'project:read', granted: false });
    expect(await read(vic, project)).toBeNull();
  });

  it('a board is only for its members, whatever their role in the workspace', async () => {
    expect(await read(boss, board)).toBeNull();
    expect(await read(vic, board)).toBeNull();
    expect(await read(ann, board)).not.toBeNull();
  });

  it('a board of another workspace, a deleted one and an id that is none are not there', async () => {
    expect(await read(viewer('ann', 'owner', OTHER_TENANT), board)).toBeNull();
    expect(await read(ann, { kind: 'session', sessionId: 'nope' })).toBeNull();
    await store.client.exec(`UPDATE creation_sessions SET status = 'deleted'`);
    expect(await read(ann, board)).toBeNull();
  });

  it('no user or no role is no access', async () => {
    expect(await read(viewer('', 'owner'), project)).toBeNull();
    expect(await read(viewer('boss', ''), project)).toBeNull();
  });
});

describe('what each source shows within a project the viewer may read', () => {
  it('the edits of a board are only for its members', async () => {
    await store.insert('creation_session_events', edit(1, 5));
    expect(tools(await read(ann, project))).toEqual(['edit.1']);
    const page = await read(boss, project);
    expect(tools(page)).toEqual([]);
    expect(isOpen(page, 'sessions')).toBe(false);
    expect(JSON.stringify(page)).not.toContain(CARD);
  });

  it('a member who was removed from the board stops seeing its edits at once, cached page or not', async () => {
    await store.insert('creation_session_events', edit(1, 5));
    expect(tools(await read(ann, project))).toEqual(['edit.1']);
    await store.client.exec(`UPDATE memberships SET state = 'removed'`);
    expect(tools(await read(ann, project))).toEqual([]);
  });

  it('a security ticket, its runs and their calls are left out for who may not open it', async () => {
    await store.insert('executions', run(1, 11, 1, 9));
    await store.insert('tool_audit_events', call(1, 1, 2, 'read_file'));
    await store.insert('task_status_transitions', { id: 1, tenant_id: TENANT, project_id: PROJECT, task_id: 11, to_status: 'done', actor_kind: 'human', actor_ref: 'ann', occurred_at: at(3) });
    const hidden = await read(ann, project);
    expect(hidden?.events).toEqual([]);
    expect(tools(await read(boss, project))).toEqual(['read_file', 'task.moved']);
  });

  it('commits are for managers, as the contributor pages are', async () => {
    await store.insert('contributors', { id: 1, tenant_id: TENANT, display_name: 'Ann', user_id: 'ann' });
    await store.insert('activity_events', { id: 1, tenant_id: TENANT, project_id: PROJECT, contributor_id: 1, event_type: 'commit', title: 'secret plan', external_id: 'abcdef0123456789', repository_full_name: 'o/r', occurred_at: at(4) });
    const page = await read(boss, project);
    expect(page?.events.at(-1)).toMatchObject({ agentId: 'person:ann', tool: 'commit', label: 'o/r abcdef012345' });
    expect(JSON.stringify(page)).not.toContain('secret plan');
    const closed = await read(ann, project);
    expect(closed?.events).toEqual([]);
    expect(isOpen(closed, 'commits')).toBe(false);
  });

  it('a ticket moves only for who may read tickets, and a run then names none', async () => {
    await store.insert('user_permission_overrides', { id: uuidOf(300), tenant_id: TENANT, user_id: 'vic', permission: 'task:read', granted: false });
    await store.insert('executions', run(1, 10, 1, 9));
    await store.insert('task_status_transitions', { id: 1, tenant_id: TENANT, project_id: PROJECT, task_id: 10, to_status: 'done', actor_kind: 'human', actor_ref: 'ann', occurred_at: at(3) });
    const page = await read(vic, project);
    expect(isOpen(page, 'tasks')).toBe(false);
    expect(tools(page)).toEqual([]);
    expect(JSON.stringify(page)).not.toContain('Build it');
    expect(JSON.stringify(await read(ann, project))).toContain('Build it');
  });

  it('a board opened by a superadmin of another workspace shows the board and not that workspace\'s project', async () => {
    await store.insert('users', { id: 'root', display_name: 'Root', is_superadmin: true });
    await store.insert('memberships', { id: 2, tenant_id: TENANT, object_id: uuidOf(1), member_kind: 'user', member_ref: 'root', role: 'viewer', state: 'active' });
    await store.insert('creation_session_events', edit(1, 5));
    await store.insert('executions', run(1, 10, 1, 9));
    const page = await read(viewer('root', 'owner', OTHER_TENANT), board);
    expect(tools(page)).toEqual(['edit.1']);
    expect(page?.sources.filter((source) => source.open).map((source) => source.id)).toEqual(['sessions']);
  });
});

describe('meetings', () => {
  const attendee = (n: number, ref: string) => ({ id: uuidOf(200 + n), tenant_id: TENANT, meeting_id: MEETING, member_kind: 'human', member_ref: ref, member_name: ref, joined_at: `${at(10)}Z`, left_at: n === 1 ? `${at(20)}Z` : null });
  const meeting = { id: MEETING, tenant_id: TENANT, segment_id: SEGMENT, project_id: PROJECT, title: 'Planning', created_by: 'cleo', ended_at: `${at(30)}Z` };
  const metBy = (page: WorldReplayPage | null) => [...new Set((page?.events ?? []).flatMap((event) => (event.type === 'agent.joined' ? [event.agentId] : [])))];

  beforeEach(async () => {
    await store.insert('meetings', meeting);
    await store.insert('meeting_attendees', attendee(1, 'dan'), attendee(2, 'eve'));
  });

  it('a manager and a member of the project\'s team see who met; anybody else does not', async () => {
    expect(metBy(await read(boss, project))).toEqual(['person:dan', 'person:eve']);
    expect(metBy(await read(ann, project))).toEqual(['person:dan', 'person:eve']);
    expect(metBy(await read(vic, project))).toEqual([]);
  });

  it('an attendee and the organiser see their own meeting', async () => {
    expect(metBy(await read(viewer('dan', 'viewer'), project))).toEqual(['person:dan', 'person:eve']);
    expect(metBy(await read(viewer('cleo', 'viewer'), project))).toEqual(['person:dan', 'person:eve']);
  });

  it('a meeting of another segment is not read', async () => {
    expect(metBy(await read({ ...boss, segmentId: uuidOf(5) }, project))).toEqual([]);
    expect(metBy(await read({ ...boss, segmentId: '' }, project))).toEqual([]);
  });

  it('each leaves when they left, or when the meeting ended', async () => {
    const left = (await read(boss, project))?.events.filter((event) => event.type === 'agent.status' && event.settled);
    expect(left?.map((event) => event.ts)).toEqual([FROM + 20 * 60_000, FROM + 30 * 60_000]);
  });
});
