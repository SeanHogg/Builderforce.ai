// @vitest-environment jsdom
/** What is done to a whole session from the World: a workspace's through the API, a draft in this device's own store. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionMergeRequest } from '@builderforce/creation-canvas-contract';

const api = vi.hoisted(() => ({
  create: vi.fn(), setWorldArea: vi.fn(), remove: vi.fn(), restore: vi.fn(), merge: vi.fn(), unmerge: vi.fn(), contents: vi.fn(), update: vi.fn(),
}));
const device = vi.hoisted(() => ({ create: vi.fn(), update: vi.fn(), read: vi.fn() }));
const store = vi.hoisted(() => ({ read: vi.fn(), title: vi.fn(), state: vi.fn() }));
const sent = vi.hoisted(() => ({ all: vi.fn(), after: vi.fn() }));
const rename = vi.hoisted(() => vi.fn());
const report = vi.hoisted(() => vi.fn());
vi.mock('@/lib/builderforceApi', () => ({ creationSessionsApi: api }));
vi.mock('@/lib/activity/tracker', () => ({ trackActivity: vi.fn() }));
vi.mock('@/lib/reportError', () => ({ recordedFailure: (what: string, fallback: unknown) => (error: unknown) => { report(what, error); return fallback; } }));
vi.mock('@/lib/pendingWork', () => ({
  createLocalCreationBoard: device.create, updateLocalCreationSession: device.update, readLocalCreationSession: device.read,
}));
vi.mock('./renameBoard', () => ({ renameBoard: rename }));
vi.mock('./worldSessionsStore', () => ({ readWorldSessions: store.read, noteWorldTitle: store.title, worldSessionsState: store.state }));
vi.mock('./boardsSent', () => ({ boardsAreSent: sent.all, sendAfterReturn: sent.after }));

import { ApiRequestError } from '@/lib/apiClient';
import { PlanLimitError } from '@/lib/planLimitError';
import { manageSessions, type ManagedGround } from './worldSessionManagement';

const AREA = { x: 1, y: 2, w: 14, h: 10, hue: 40 };
const conflict = (code: string, details?: unknown) => new ApiRequestError('no', 409, code, details);
const ground = (over: Partial<ManagedGround> = {}) => {
  const left = vi.fn();
  return { left, manage: manageSessions({ whose: 'u:t', isDraft: (id) => id.startsWith('draft'), left, openChat: vi.fn(), openObject: vi.fn(), ...over }) };
};

beforeEach(() => {
  for (const mock of [...Object.values(api), ...Object.values(device), ...Object.values(store), ...Object.values(sent), rename, report]) mock.mockReset().mockResolvedValue(undefined);
  sent.all.mockResolvedValue(true);
});

describe('a new session', () => {
  it('regression: is made in the workspace, stands where it was placed, and is in the list when it is answered', async () => {
    api.create.mockResolvedValue({ session: { id: 'new' } });
    expect(await ground().manage.create({ title: 'New', area: AREA })).toEqual({ ok: true, id: 'new' });
    expect(api.setWorldArea).toHaveBeenCalledWith('new', AREA);
    expect(store.read).toHaveBeenCalledWith('u:t');
  });

  it('regression: one whose place was taken meanwhile leaves no empty session behind', async () => {
    api.create.mockResolvedValue({ session: { id: 'new' } });
    api.setWorldArea.mockRejectedValue(conflict('session_area_overlap', { blocking: { id: 'b', title: 'Budget' } }));
    expect(await ground().manage.create({ title: 'New', area: AREA })).toEqual({ ok: false, reason: 'overlap', by: { id: 'b', title: 'Budget' } });
    expect(api.remove).toHaveBeenCalledWith('new');
  });

  it('regression: one that may not stand on water or a site is told so, not that a session is there', async () => {
    api.create.mockResolvedValue({ session: { id: 'new' } });
    api.setWorldArea.mockRejectedValue(conflict('session_area_ground', { reason: 'water' }));
    expect(await ground().manage.create({ title: 'New', area: AREA })).toEqual({ ok: false, reason: 'water' });
    expect(api.remove).toHaveBeenCalledWith('new');
  });

  it('regression: without a workspace it is a draft of this device, in the place it was given', async () => {
    device.create.mockReturnValue('draft-1');
    expect(await ground({ whose: null }).manage.create({ title: 'New', area: AREA })).toEqual({ ok: true, id: 'draft-1' });
    expect(device.create).toHaveBeenCalledWith({ title: 'New', stickies: [] });
    expect(device.update).toHaveBeenCalledWith('draft-1', { worldArea: AREA });
    expect(api.create).not.toHaveBeenCalled();
  });
});

describe('a name', () => {
  it('regression: the World shows the new one at once', async () => {
    rename.mockResolvedValue({ kind: 'server' });
    expect(await ground().manage.rename('a', 'Budget')).toEqual({ ok: true });
    expect(store.title).toHaveBeenCalledWith('u:t', 'a', 'Budget');
  });

  it('one that was not taken is not shown', async () => {
    rename.mockResolvedValue({ kind: 'kept' });
    expect(await ground().manage.rename('a', 'Untitled session')).toEqual({ ok: false, reason: 'failed' });
    expect(store.title).not.toHaveBeenCalled();
  });

  it('regression: is taken away again, once the workspace has every change of it', async () => {
    rename.mockResolvedValue({ kind: 'server' });
    sent.all.mockResolvedValueOnce(false);
    const { manage } = ground();
    expect(await manage.rename('a', null)).toEqual({ ok: false, reason: 'unsent' });
    expect(rename).not.toHaveBeenCalled();
    expect(await manage.rename('a', null)).toEqual({ ok: true });
    expect(rename).toHaveBeenCalledWith('a', { title: null });
    expect(store.title).toHaveBeenCalledWith('u:t', 'a', '');
  });
});

describe('merging two', () => {
  const request: SessionMergeRequest = { sourceSessionId: 'b', keepNameOf: 'a', area: AREA, shift: { x: 0, y: 0 }, stamps: { target: '1', source: '2' } };

  it('regression: waits for what this device changed in either, and is refused while that is not sent', async () => {
    sent.all.mockResolvedValue(false);
    expect(await ground().manage.merge('a', request)).toEqual({ ok: false, reason: 'unsent' });
    expect(sent.all).toHaveBeenCalledWith(['a', 'b']);
    expect(api.merge).not.toHaveBeenCalled();
  });

  it('regression: what a session holds is read after this device\'s edits went up, and all the same when they cannot', async () => {
    api.contents.mockResolvedValue({ id: 'a' });
    sent.all.mockResolvedValue(false);
    expect(await ground().manage.contents('a')).toEqual({ id: 'a' });
    expect(sent.all.mock.invocationCallOrder[0]).toBeLessThan(api.contents.mock.invocationCallOrder[0]!);
  });

  it('regression: is taken back by the merge\'s own id', async () => {
    api.merge.mockResolvedValue({ mergeId: 'm' });
    const { manage } = ground();
    expect(await manage.merge('a', request)).toEqual({ ok: true, mergeId: 'm' });
    expect(api.merge).toHaveBeenCalledWith('a', request, { expectedErrors: [409] });
    expect(await manage.unmerge('a', 'm')).toEqual({ ok: true });
    expect(api.unmerge).toHaveBeenCalledWith('a', 'm');
  });

  it.each(['session_running', 'session_changed'])('regression: refused as %s, the reason is told and the ground read again', async (code) => {
    api.merge.mockRejectedValue(conflict(code));
    expect(await ground().manage.merge('a', request)).toEqual({ ok: false, reason: code });
    expect(store.read).toHaveBeenCalledTimes(1);
    expect(report).not.toHaveBeenCalled();
  });

  it.each([
    [{ reason: 'water' }, { reason: 'water' }],
    [{ reason: 'site', id: 'town-1', site: 'town' }, { reason: 'site', id: 'town-1', site: 'town' }],
  ])('regression: refused by the ground %j, it says what is there', async (details, told) => {
    api.merge.mockRejectedValue(conflict('session_area_ground', details));
    expect(await ground().manage.merge('a', request)).toEqual({ ok: false, ...told });
    expect(store.read).toHaveBeenCalledTimes(1);
  });

  it('regression: anything else that goes wrong is reported', async () => {
    const broken = new Error('offline');
    api.merge.mockRejectedValue(broken);
    expect(await ground().manage.merge('a', request)).toEqual({ ok: false, reason: 'failed' });
    expect(report).toHaveBeenCalledWith('Merging two sessions', broken);
  });
});

describe('a session that goes', () => {
  it('regression: archiving it takes whoever is in it to the whole World, and it comes back to the list', async () => {
    const { manage, left } = ground();
    expect(await manage.archive('a')).toEqual({ ok: true });
    expect(api.update).toHaveBeenCalledWith('a', { status: 'archived' });
    expect(left).toHaveBeenCalledWith('a');
    expect(await manage.unarchive('a')).toEqual({ ok: true });
    expect(api.update).toHaveBeenLastCalledWith('a', { status: 'active' });
    expect(store.read).toHaveBeenCalledTimes(2);
  });

  it('a draft has no library to be archived in', async () => {
    const { manage, left } = ground();
    expect(await manage.archive('draft-1')).toEqual({ ok: false, reason: 'failed' });
    expect(api.update).not.toHaveBeenCalled();
    expect(left).not.toHaveBeenCalled();
  });

  it('regression: one the workspace keeps because agents work in it is not left', async () => {
    api.remove.mockRejectedValue(conflict('session_running'));
    const { manage, left } = ground();
    expect(await manage.remove('a')).toEqual({ ok: false, reason: 'session_running' });
    expect(left).not.toHaveBeenCalled();
  });

  it('regression: a deleted session is brought back by the workspace, a deleted draft by this device', async () => {
    const { manage, left } = ground();
    await manage.remove('a');
    expect(await manage.restore('a')).toEqual({ ok: true });
    expect(api.restore).toHaveBeenCalledWith('a');
    expect(await manage.remove('draft-2')).toEqual({ ok: true });
    expect(device.update).toHaveBeenLastCalledWith('draft-2', { putAway: true });
    expect(left).toHaveBeenLastCalledWith('draft-2');
    expect(await manage.restore('draft-2')).toEqual({ ok: true });
    expect(device.update).toHaveBeenLastCalledWith('draft-2', { putAway: false });
    expect(api.restore).toHaveBeenCalledTimes(1);
    expect(api.remove).toHaveBeenCalledTimes(1);
  });

  it('regression: what was changed here while it was deleted is sent once it is back', async () => {
    const { manage } = ground();
    await manage.restore('a');
    expect(sent.after).toHaveBeenCalledWith(['a']);
  });

  it('regression: one that somebody brought back already is back; one that is nowhere is not', async () => {
    api.restore.mockRejectedValue(new ApiRequestError('no', 404));
    store.state.mockReturnValue({ answer: { sessions: [{ id: 'a' }] } });
    const { manage } = ground();
    expect(await manage.restore('a')).toEqual({ ok: true });
    expect(store.read).toHaveBeenCalledTimes(1);
    sent.after.mockClear();
    expect(await manage.restore('b')).toEqual({ ok: false, reason: 'failed' });
    expect(sent.after).not.toHaveBeenCalled();
  });

  it('regression: one the plan has no room for is told so', async () => {
    api.restore.mockRejectedValue(new PlanLimitError({ error: 'full' } as ConstructorParameters<typeof PlanLimitError>[0]));
    expect(await ground().manage.restore('a')).toEqual({ ok: false, reason: 'planLimit' });
  });
});

it('regression: what was done in one workspace is not offered for Undo in another, and is there again on the way back', () => {
  const desk = ground().manage.desk, step = { kind: 'archived', id: 'a', title: 'Plan' } as const;
  desk.did(step);
  expect(ground({ whose: 'u:other' }).manage.desk.state.steps).toEqual([]);
  expect(ground({ whose: null }).manage.desk.state.steps).toEqual([]);
  expect(ground().manage.desk).toBe(desk);
  expect(desk.state.steps).toEqual([step]);
});

it('what is in a draft is told as the workspace tells it of its own', async () => {
  device.read.mockResolvedValue({ title: 'Mine', updatedAt: 'now', nodes: [{ id: 'n', data: { title: 'Mail', kind: 'email' } }], edges: [{}], timeline: [{}, {}] });
  expect(await ground().manage.contents('draft-1')).toEqual({
    id: 'draft-1', title: 'Mine', stamp: 'now', objects: [{ id: 'n', title: 'Mail', kind: 'email' }], messages: 2, links: 1, agents: [], people: [], running: false, canEdit: true, canDelete: true,
  });
  expect(api.contents).not.toHaveBeenCalled();
});
