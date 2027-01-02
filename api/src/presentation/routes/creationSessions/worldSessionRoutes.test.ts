/**
 * `GET /api/creation-sessions/world` and `PATCH /:id/world-area` through the whole creation-session router, so their place ahead of
 * its `/:id` routes is proved too. Only storage and the board-role lookup are faked; the use case and its cache are the real ones.
 */
import { Hono } from 'hono';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AreaGroundRefusal } from '@builderforce/creation-canvas-contract';
import type { AreaPlacement, AreaPlacementResult, StoredWorldSession, WorldGround } from '../../../application/creation/worldSessions';

const TENANT = 91;
const SEGMENT = '99999999-9999-4999-8999-999999999999';
const SESSION = '11111111-1111-4111-8111-111111111111';
const AREA = { x: 66, y: 2, w: 14, h: 10, hue: 200 };

vi.mock('../../middleware/authMiddleware', () => ({
  authMiddleware: async (c: any, next: any) => {
    c.set('tenantId', 91);
    c.set('segmentId', '99999999-9999-4999-8999-999999999999');
    c.set('userId', c.req.header('x-user') ?? 'ann');
    c.set('role', 'manager');
    await next();
  },
  requireRole: () => async (_c: any, next: any) => next(),
}));

const board = vi.hoisted(() => ({ role: 'editor', status: 'active', worldArea: null as unknown }));
vi.mock('../../../application/creation/sessionAccess', async (original) => {
  const real = await original<{ SESSION_ROLE_RANK: Record<string, number> }>();
  const accessTo = (id: string) => (
    { role: board.role, session: { id, tenantId: 91, segmentId: '99999999-9999-4999-8999-999999999999', title: 'Budget', status: board.status, worldArea: board.worldArea, canvasRevision: 1 } });
  return {
    ...real,
    requireSessionRole: async (_db: unknown, id: string, _tenant: number, _user: string, minimum: string) => (
      real.SESSION_ROLE_RANK[board.role]! >= real.SESSION_ROLE_RANK[minimum]! ? accessTo(id) : null),
    // The archive reads it again in its own transaction, the row locked.
    resolveSessionAccess: async (_db: unknown, id: string) => accessTo(id),
  };
});

const store = vi.hoisted(() => ({ sessionsOf: vi.fn(), takenByOthers: vi.fn(), place: vi.fn() }));
vi.mock('../../../infrastructure/repositories/WorldSessionRepository', () => ({ createWorldSessionStore: () => store }));

import { buildPreview } from '../../../application/creation/creationGraphWriter';
import { sessionWorkFor } from '../../../composition/sessionWorkFor';
import { openWorldGround } from '../../../test/openWorldGround';
import { errorHandler } from '../../middleware/errorHandler';
import { createCreationSessionRoutes } from '../creationSessionRoutes';

const stored = (over: Partial<StoredWorldSession> = {}): StoredWorldSession => ({
  id: SESSION, title: 'Budget', createdAt: new Date('2026-12-01T00:00:00.000Z'), worldArea: AREA,
  preview: { objectCount: 20, objects: [{ x: 10, y: 50 }, { x: -5, y: 70 }, { x: 'bad', y: 1 }, null] },
  role: 'owner', needsYou: 2, running: true, ...over,
});

let sets: Array<Record<string, unknown>> = [];
function app() {
  const rows = (answer: unknown[]) => {
    const chain: Record<string, unknown> = {};
    for (const method of ['from', 'innerJoin', 'leftJoin', 'where', 'orderBy', 'limit', 'offset', 'returning']) chain[method] = () => chain;
    chain.then = (resolve: (value: unknown) => void) => resolve(answer);
    return chain;
  };
  const db = {
    select: () => rows([]),
    update: () => ({ set: (value: Record<string, unknown>) => { sets.push(value); return rows([{ id: SESSION }]); } }),
    execute: async () => ({ rows: [] }),
    transaction: (work: (tx: unknown) => Promise<unknown>) => work(db),
  };
  const host = new Hono();
  // As the deployment mounts it: the archive is the real use case and its real store.
  host.route('/api/creation-sessions', createCreationSessionRoutes(db as never, { workFor: sessionWorkFor(db as never) }) as never);
  host.onError(errorHandler as never);
  return host;
}

async function send(method: string, path: string, body?: unknown, user = 'ann'): Promise<{ status: number; body: any }> {
  const after: Promise<unknown>[] = [];
  const ctx = { waitUntil: (work: Promise<unknown>) => { after.push(work); }, passThroughOnException: () => undefined, props: {} };
  const res = await app().request(`/api/creation-sessions${path}`, {
    method, headers: { 'content-type': 'application/json', 'x-user': user }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }, {}, ctx as never);
  await Promise.allSettled(after);
  return { status: res.status, body: await res.json() };
}
const move = (body: unknown) => send('PATCH', `/${SESSION}/world-area`, body);

beforeEach(() => {
  Object.assign(board, { role: 'editor', status: 'active', worldArea: null });
  sets = [];
  store.sessionsOf.mockReset().mockResolvedValue([stored()]);
  store.takenByOthers.mockReset().mockResolvedValue([{ x: 40, y: 0, w: 14, h: 10 }]);
  store.place.mockReset().mockResolvedValue({ kind: 'placed' } satisfies AreaPlacementResult);
});

describe('GET /world', () => {
  it('answers the sessions with their board\'s size, and the ground others stand on', async () => {
    store.sessionsOf.mockResolvedValue([stored(), stored({ id: 'viewed', role: 'viewer', worldArea: { x: 'bad' }, preview: null, needsYou: 0, running: false })]);
    const { status, body } = await send('GET', '/world');
    expect(status).toBe(200);
    expect(body).toEqual({
      sessions: [
        { id: SESSION, title: 'Budget', createdAt: '2026-12-01T00:00:00.000Z', worldArea: AREA, objectCount: 20, extent: { minX: -5, minY: 50, maxX: 350, maxY: 370 }, needsYou: 2, running: true, canEdit: true },
        { id: 'viewed', title: 'Budget', createdAt: '2026-12-01T00:00:00.000Z', worldArea: null, objectCount: 0, extent: null, needsYou: 0, running: false, canEdit: false },
      ],
      taken: [{ x: 40, y: 0, w: 14, h: 10 }],
    });
    expect(store.sessionsOf.mock.calls[0]!.slice(0, 2)).toEqual([{ tenantId: TENANT, segmentId: SEGMENT } satisfies WorldGround, 'ann']);
  });

  it('regression: a board of more objects than its preview keeps is listed with the size of all of them', async () => {
    const objects = Array.from({ length: 20 }, (_, i) => ({ id: `o${i}`, kind: 'note', canvasData: { x: i * 100, y: 0, w: 300, h: 200 } }));
    store.sessionsOf.mockResolvedValue([stored({ preview: buildPreview(objects) })]);
    const { body } = await send('GET', '/world');
    expect(body).toMatchObject({ sessions: [{ objectCount: 20, extent: { minX: 0, minY: 0, maxX: 2200, maxY: 200 } }] });
  });

  it('regression: a session is listed with what stands on its board, and no words of it', async () => {
    const objects = [
      { id: 'a', kind: 'note', content: { title: 'Private plan' }, canvasData: { x: 10, y: 20, w: 300, h: 200 } },
      { id: 'b', kind: 'frame', canvasData: { x: 0, y: 0, w: 900, h: 900 } },
    ];
    store.sessionsOf.mockResolvedValue([stored({ preview: buildPreview(objects) })]);
    const { body } = await send('GET', '/world');
    expect(body.sessions[0].marks).toEqual([['note', 10, 20, 300, 200]]);
    expect(JSON.stringify(body)).not.toContain('Private plan');
  });

  it('is cached for the person, and for nobody else', async () => {
    await send('GET', '/world');
    await send('GET', '/world');
    expect(store.sessionsOf).toHaveBeenCalledTimes(1);
    await send('GET', '/world', undefined, 'bob');
    expect(store.sessionsOf).toHaveBeenCalledTimes(2);
    expect(store.sessionsOf.mock.calls[1]![1]).toBe('bob');
  });

  it('regression: a moved, renamed or archived session is read again, by everybody', async () => {
    const writes: Array<() => ReturnType<typeof send>> = [
      () => move({ area: AREA }),
      () => send('PATCH', `/${SESSION}`, { title: 'Renamed' }),
      () => send('PATCH', `/${SESSION}`, { status: 'archived' }),
    ];
    await send('GET', '/world', undefined, 'bob');
    for (const [index, write] of writes.entries()) {
      expect((await write()).status).toBe(200);
      await send('GET', '/world', undefined, 'bob');
      expect(store.sessionsOf).toHaveBeenCalledTimes(index + 2);
    }
  });

  it('a refused placement leaves the cached list', async () => {
    store.place.mockResolvedValue({ kind: 'overlap', blocking: null } satisfies AreaPlacementResult);
    await send('GET', '/world');
    await move({ area: AREA });
    await send('GET', '/world');
    expect(store.sessionsOf).toHaveBeenCalledTimes(1);
  });
});

describe('PATCH /:id/world-area', () => {
  it('stores what the contract reads, and answers it', async () => {
    const { status, body } = await move({ area: { ...AREA, x: 66.004, title: 'kept out' } });
    expect(status).toBe(200);
    expect(body).toEqual({ id: SESSION, worldArea: AREA });
    expect(store.place.mock.calls).toEqual([[
      { tenantId: TENANT, segmentId: SEGMENT }, { sessionId: SESSION, userId: 'ann', area: AREA } satisfies AreaPlacement,
    ]]);
  });

  it.each([[{ off: true }], [null]])('accepts %j', async (area) => {
    expect(await move({ area })).toEqual({ status: 200, body: { id: SESSION, worldArea: area } });
  });

  it.each([[{}], [{ area: 'here' }], [{ area: { ...AREA, w: 1 } }], [{ area: { ...AREA, x: null } }], [{ area: { ...AREA, hue: 400 } }], [{ area: { off: false } }]])('refuses %j', async (body) => {
    expect((await move(body)).status).toBe(400);
    expect(store.place).not.toHaveBeenCalled();
  });

  it('a viewer, and a session that is not active, get the 404 of every sibling, before the body is read', async () => {
    board.role = 'viewer';
    expect((await move({ area: 'here' })).status).toBe(404);
    Object.assign(board, { role: 'owner', status: 'archived' });
    expect((await move({ area: AREA })).status).toBe(404);
    expect(store.place).not.toHaveBeenCalled();
  });

  it('a session gone between the check and the write is a 404', async () => {
    store.place.mockResolvedValue({ kind: 'missing' } satisfies AreaPlacementResult);
    expect((await move({ area: AREA })).status).toBe(404);
  });

  it.each([[{ id: 'other', title: 'Launch' }], [null]])('regression: an overlap is a 409 that says what is in the way: %j', async (blocking) => {
    store.place.mockResolvedValue({ kind: 'overlap', blocking } satisfies AreaPlacementResult);
    const { status, body } = await move({ area: AREA });
    expect(status).toBe(409);
    expect(body).toEqual({ error: expect.any(String), code: 'session_area_overlap', details: { blocking } });
  });
});

describe('ground that is not open', () => {
  // Where that is, is the store's to say, with the ground locked (`WorldSessionRepository.pglite.test.ts`).
  it.each<AreaGroundRefusal>([{ reason: 'site', id: 'make', site: 'town' }, { reason: 'site', id: 'city-west', site: 'city' }, { reason: 'water' }, { reason: 'edge' }])(
    'regression: is a 409 that says why: %j', async (why) => {
      store.place.mockResolvedValue({ kind: 'notOpen', why } satisfies AreaPlacementResult);
      expect(await move({ area: AREA })).toEqual({ status: 409, body: { error: expect.any(String), code: 'session_area_ground', details: why } });
    });
});

describe('an area that comes along with a draft', () => {
  it('regression: is stored on the nearest free ground, and the answer says where', async () => {
    const stands = { ...AREA, x: 90 };
    store.place.mockResolvedValue({ kind: 'placed', area: stands } satisfies AreaPlacementResult);
    expect(await move({ area: AREA, carried: true })).toEqual({ status: 200, body: { id: SESSION, worldArea: stands } });
    expect(store.place.mock.calls[0]![1]).toMatchObject({ sessionId: SESSION, area: AREA, carried: true });
  });

  it('with no free ground at all it is a 409', async () => {
    store.place.mockResolvedValue({ kind: 'full' } satisfies AreaPlacementResult);
    expect(await move({ area: AREA, carried: true })).toMatchObject({ status: 409, body: { code: 'session_ground_full' } });
  });
});

describe('PATCH /:id that restores a session', () => {
  /** What the use case writes, and then the route for the other fields. */
  const activate = async () => {
    expect((await send('PATCH', `/${SESSION}`, { status: 'active' })).status).toBe(200);
    return sets.splice(0);
  };

  // Where others stand on it by now, it goes beside them (`SessionWork.pglite.test.ts`).
  it('regression: a placed session comes back to its place while that ground is free', async () => {
    const place = { ...openWorldGround(14, 10), hue: 200 };
    Object.assign(board, { status: 'archived', worldArea: place });
    const [restored, fields, ...more] = await activate();
    expect(restored).toMatchObject({ status: 'active', archivedAt: null, worldArea: place });
    expect(fields).not.toHaveProperty('worldArea');
    expect(more).toEqual([]);
  });

  it('one taken off the ground stays off, and an active one keeps its place', async () => {
    Object.assign(board, { status: 'archived', worldArea: { off: true } });
    const [restored, fields] = await activate();
    expect(restored).toMatchObject({ status: 'active', worldArea: { off: true } });
    expect(fields).not.toHaveProperty('worldArea');
    Object.assign(board, { status: 'active', worldArea: AREA });
    const written = await activate();
    expect(written).toHaveLength(1);
    expect(written[0]).not.toHaveProperty('worldArea');
  });
});
