import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * `PUT /api/creation-sessions/:id/frontier`: an editor's report sets `preview.frontier` and nothing
 * else — no version, no change or sync record — a viewer is refused (404, like every sibling), a
 * deleted board is refused, access is checked before the body, and an unknown stage is a 400.
 */

const TENANT = 91;
const USER = 'user-1';
const SESSION = '11111111-1111-4111-8111-111111111111';

vi.mock('../middleware/authMiddleware', () => ({
  authMiddleware: async (c: any, next: any) => {
    c.set('tenantId', TENANT);
    c.set('userId', USER);
    await next();
  },
}));

const board = vi.hoisted(() => ({ role: 'editor' as string, status: 'active' as string, found: true }));
const requireSessionRole = vi.hoisted(() => vi.fn());
vi.mock('../../application/creation/sessionAccess', async (orig) => {
  const real = await orig<{ SESSION_ROLE_RANK: Record<string, number> }>();
  // The shared gate with the real role ranks; only the board lookup is faked.
  requireSessionRole.mockImplementation(async (_db: unknown, _id: string, _tenant: number, _user: string, minimum: string) => (board.found && real.SESSION_ROLE_RANK[board.role]! >= real.SESSION_ROLE_RANK[minimum]!
    ? { role: board.role, session: { id: SESSION, tenantId: TENANT, status: board.status, canvasRevision: 5 } }
    : null));
  return { ...real, requireSessionRole: (...a: unknown[]) => requireSessionRole(...a) };
});

import { createCreationSessionFrontierRoutes } from './creationSessionFrontierRoutes';

/** Every write the route makes, recorded; the frontier UPDATE answers one row unless told otherwise. */
function makeDb(returned: unknown[] = [{ id: SESSION }]) {
  const writes: Array<{ kind: 'update' | 'insert'; set?: Record<string, unknown> }> = [];
  const chain: Record<string, unknown> = {};
  for (const m of ['where', 'returning']) chain[m] = () => chain;
  chain.then = (resolve: (v: unknown[]) => void) => resolve(returned);
  const db = {
    update: () => ({ set: (set: Record<string, unknown>) => { writes.push({ kind: 'update', set }); return chain; } }),
    insert: () => { writes.push({ kind: 'insert' }); return { values: () => chain }; },
    select: () => { throw new Error('the frontier route reads nothing itself'); },
  };
  return { db: db as any, writes };
}

const put = (db: unknown, body: unknown) => createCreationSessionFrontierRoutes(db as never).request(`/${SESSION}/frontier`, {
  method: 'PUT',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

beforeEach(() => {
  board.role = 'editor';
  board.status = 'active';
  board.found = true;
  requireSessionRole.mockClear();
});

describe('PUT /:id/frontier', () => {
  it('regression: an editor\'s report writes the preview frontier and nothing else — no version, no change or sync record', async () => {
    const { db, writes } = makeDb();
    const res = await put(db, { frontier: 'run' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ frontier: 'run' });
    expect(writes).toHaveLength(1);
    expect(writes[0]!.kind).toBe('update');
    expect(Object.keys(writes[0]!.set!)).toEqual(['preview']);
  });

  it('regression: the route gates through the shared requireSessionRole at editor', async () => {
    await put(makeDb().db, { frontier: 'run' });
    expect(requireSessionRole.mock.calls[0]!.slice(1, 5)).toEqual([SESSION, TENANT, USER, 'editor']);
  });

  it('regression: a viewer is refused as a 404 (an id cannot be probed) and nothing is written', async () => {
    board.role = 'viewer';
    const { db, writes } = makeDb();
    expect((await put(db, { frontier: 'run' })).status).toBe(404);
    expect(writes).toHaveLength(0);
  });

  it('regression: access is checked before the body: a viewer with a bad body is a 404, not a 400', async () => {
    board.role = 'viewer';
    expect((await put(makeDb().db, { frontier: 'launch-party' })).status).toBe(404);
  });

  it('regression: a deleted board is refused and nothing is written', async () => {
    board.status = 'deleted';
    const { db, writes } = makeDb();
    expect((await put(db, { frontier: 'run' })).status).toBe(404);
    expect(writes).toHaveLength(0);
  });

  it('regression: a board deleted between the read and the write is refused', async () => {
    const { db } = makeDb([]);
    expect((await put(db, { frontier: 'run' })).status).toBe(404);
  });

  it('regression: an unknown stage is a 400 and nothing is written', async () => {
    const { db, writes } = makeDb();
    expect((await put(db, { frontier: 'launch-party' })).status).toBe(400);
    expect((await put(db, {})).status).toBe(400);
    expect(writes).toHaveLength(0);
  });

  it('regression: a board the person cannot see is a 404', async () => {
    board.found = false;
    const { db } = makeDb();
    expect((await put(db, { frontier: 'run' })).status).toBe(404);
  });
});
