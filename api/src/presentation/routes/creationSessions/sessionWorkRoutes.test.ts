/** Merging, deleting and bringing back a session over HTTP. Storage and the board-role lookup are faked; the routes are the real ones. */
import { Hono } from 'hono';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SESSION_ROLE_RANK } from '../../../application/creation/sessionRoles';

const SESSION = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const AREA = { x: 1, y: 2, w: 20, h: 10, hue: 200 };

const board = vi.hoisted(() => ({ role: 'owner' }));
vi.mock('../../../application/creation/sessionAccess', async (original) => ({
  ...(await original<object>()),
  requireSessionRole: async (_db: unknown, id: string, _tenant: number, _user: string, minimum: keyof typeof SESSION_ROLE_RANK) => (
    SESSION_ROLE_RANK[board.role as keyof typeof SESSION_ROLE_RANK] >= SESSION_ROLE_RANK[minimum] ? { role: board.role, session: { id, tenantId: 9 } } : null),
}));
const work = vi.hoisted(() => ({ contents: vi.fn(), merge: vi.fn(), unmerge: vi.fn(), remove: vi.fn(), restore: vi.fn() }));
vi.mock('../../../application/creation/sessionWork', () => ({ SessionWork: class { constructor() { return work; } } }));
const tell = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock('../../../infrastructure/relay/broadcastRoom', () => ({ broadcastRoom: tell, creationSessionRoomName: (tenant: number, id: string) => `${tenant}:${id}` }));
vi.mock('../../../infrastructure/cache/readThroughCache', async (original) => ({ ...(await original<object>()), bumpPublicCanvasVersion: async () => undefined }));

import { errorHandler } from '../../middleware/errorHandler';
import { mountSessionWorkRoutes } from './sessionWorkRoutes';

async function send(method: string, path: string, body?: unknown): Promise<{ status: number; body: any }> {
  const router = new Hono<any>();
  router.use('*', async (c, next) => { c.set('tenantId', 9); c.set('userId', 'ann'); await next(); });
  mountSessionWorkRoutes(router as never, { db: {} as never });
  router.onError(errorHandler as never);
  const res = await router.request(path, { method, headers: { 'content-type': 'application/json' }, ...(body !== undefined && { body: JSON.stringify(body) }) }, {});
  return { status: res.status, body: await res.json() };
}
const session = { id: SESSION, tenantId: 9, title: 'Budget', revision: 4 };

beforeEach(() => {
  board.role = 'owner';
  for (const call of Object.values(work)) call.mockReset();
  tell.mockClear();
});

describe('the whole session over HTTP', () => {
  it('a merge hands on only what it knows, and tells everyone who has the board open', async () => {
    work.merge.mockResolvedValue({ kind: 'merged', session, mergeId: 'm' });
    const body = { sourceSessionId: OTHER.toUpperCase(), keepNameOf: OTHER, area: { ...AREA, owner: 'x' }, shift: { x: 5, y: 6 }, stamps: { target: '1.1', source: '2.2' }, more: 1 };
    expect(await send('POST', `/${SESSION}/merge`, body)).toEqual({ status: 200, body: { session: { id: SESSION, title: 'Budget', revision: 4 }, mergedSessionId: OTHER, mergeId: 'm' } });
    expect(work.merge).toHaveBeenCalledWith({ tenantId: 9, userId: 'ann' }, SESSION, { sourceSessionId: OTHER, keepNameOf: OTHER, area: AREA, shift: { x: 5, y: 6 }, stamps: { target: '1.1', source: '2.2' } });
    expect(tell).toHaveBeenCalledWith(undefined, `9:${SESSION}`, JSON.stringify({ type: 'canvas.changed', revision: 4 }));
  });

  it('a merge of the library names the other session only', async () => {
    work.merge.mockResolvedValue({ kind: 'merged', session, mergeId: 'm' });
    await send('POST', `/${SESSION}/merge`, { sourceSessionId: OTHER });
    expect(work.merge).toHaveBeenCalledWith(expect.anything(), SESSION, { sourceSessionId: OTHER });
  });

  it.each([[{}], [{ sourceSessionId: 'x' }], [{ sourceSessionId: SESSION }], [{ sourceSessionId: OTHER, area: { off: true } }], [{ sourceSessionId: OTHER, shift: { x: 1e9, y: 0 } }]])(
    'refuses a merge that says %j', async (body) => {
      expect((await send('POST', `/${SESSION}/merge`, body)).status).toBe(400);
      expect(work.merge).not.toHaveBeenCalled();
    });

  it('regression: a refusal says why, and names what is in the way only as the use case does', async () => {
    work.merge.mockResolvedValue({ kind: 'refused', refusal: 'session_running', sessionId: OTHER });
    expect(await send('POST', `/${SESSION}/merge`, { sourceSessionId: OTHER })).toMatchObject({ status: 409, body: { code: 'session_running', details: { sessionId: OTHER } } });
    work.merge.mockResolvedValue({ kind: 'refused', refusal: 'session_area_overlap', blocking: null });
    expect(await send('POST', `/${SESSION}/merge`, { sourceSessionId: OTHER, area: AREA })).toMatchObject({ status: 409, body: { code: 'session_area_overlap', details: { blocking: null } } });
    expect(tell).not.toHaveBeenCalled();
  });

  it('a merge is taken back by its id, and the answer names both boards', async () => {
    work.unmerge.mockResolvedValue({ kind: 'unmerged', session, sourceSessionId: OTHER });
    const mergeId = crypto.randomUUID();
    expect(await send('POST', `/${SESSION}/unmerge`, { mergeId })).toMatchObject({ status: 200, body: { session: { id: SESSION }, mergedSessionId: OTHER } });
    expect(work.unmerge).toHaveBeenCalledWith({ tenantId: 9, userId: 'ann' }, SESSION, mergeId);
  });

  it('a session is deleted and brought back', async () => {
    work.remove.mockResolvedValue({ kind: 'deleted', session, worldArea: null });
    expect(await send('DELETE', `/${SESSION}`)).toEqual({ status: 200, body: { session: { id: SESSION, status: 'deleted' }, recoverable: true } });
    work.restore.mockResolvedValue({ kind: 'restored', session, worldArea: AREA });
    expect(await send('POST', `/${SESSION}/restore`)).toMatchObject({ status: 200, body: { session: { id: SESSION }, worldArea: AREA } });
  });

  it('regression: each asks for the role it needs', async () => {
    board.role = 'editor';
    expect((await send('DELETE', `/${SESSION}`)).status).toBe(404);
    expect((await send('POST', `/${SESSION}/restore`)).status).toBe(404);
    board.role = 'viewer';
    expect((await send('POST', `/${SESSION}/merge`, { sourceSessionId: OTHER })).status).toBe(404);
    expect((await send('POST', `/${SESSION}/unmerge`, { mergeId: crypto.randomUUID() })).status).toBe(404);
    work.contents.mockResolvedValue({ id: SESSION, title: 'Budget', stamp: '1.1', objects: [], messages: 0, links: 0, agents: [], running: false });
    expect((await send('GET', `/${SESSION}/contents`)).body).toMatchObject({ stamp: '1.1', canEdit: false, canDelete: false });
    for (const call of [work.remove, work.restore, work.merge, work.unmerge]) expect(call).not.toHaveBeenCalled();
  });
});
