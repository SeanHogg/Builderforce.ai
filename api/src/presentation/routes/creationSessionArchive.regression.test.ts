/** The archive through `PATCH /:id`, and what the sync projection is told, over HTTP. The use case and the board-role lookup are faked; the routes are the real ones. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';
import { fakeDb } from '../../../test/fakeDb';

const SESSION = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

const h = vi.hoisted(() => ({ projected: vi.fn() }));
vi.mock('../middleware/authMiddleware', () => ({
  authMiddleware: async (c: any, next: any) => {
    c.set('tenantId', 7);
    c.set('userId', 'ann');
    c.set('role', 'manager');
    await next();
  },
  requireRole: () => async (_c: any, next: any) => next(),
}));
vi.mock('../../application/creation/sessionAccess', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  requireSessionRole: async () => ({ role: 'owner', session: { id: SESSION, tenantId: 7, segmentId: null, status: 'active', canvasRevision: 5, title: 'Budget' } }),
}));
vi.mock('../../application/creation/sync/canvasSyncProjection', async (orig) => ({
  ...(await orig<Record<string, unknown>>()), reconcileCanvasBoards: h.projected,
}));
vi.mock('../../infrastructure/cache/readThroughCache', async (orig) => ({
  ...(await orig<Record<string, unknown>>()), bumpPublicCanvasVersion: async () => undefined,
}));

import { createCreationSessionRoutes } from './creationSessionRoutes';

const work = { contents: vi.fn(), merge: vi.fn(), unmerge: vi.fn(), remove: vi.fn(), restore: vi.fn(), setArchived: vi.fn() };

/** Sends it, and waits for what runs after the answer. */
async function send(db: unknown, method: string, path: string, body: unknown): Promise<number> {
  const later: Promise<unknown>[] = [];
  const res = await createCreationSessionRoutes(db as Db, { workFor: () => work }).request(`/${SESSION}${path}`, {
    method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  }, {}, { waitUntil: (work: Promise<unknown>) => { later.push(work); }, passThroughOnException: () => {} } as any);
  await Promise.all(later);
  return res.status;
}

beforeEach(() => {
  for (const call of [h.projected, ...Object.values(work)]) call.mockReset();
  h.projected.mockResolvedValue(undefined);
});

describe('a session changed as a whole, and by its fields', () => {
  it.each([['archived', true], ['active', false]])('regression: the status %s goes through the use case, and the other fields are written beside it', async (status, archived) => {
    work.setArchived.mockResolvedValue({ kind: 'already' });
    const db = fakeDb([[{ id: SESSION }]]);
    expect(await send(db, 'PATCH', '', { status, title: 'Plan' })).toBe(200);
    expect(work.setArchived).toHaveBeenCalledWith({ tenantId: 7, userId: 'ann' }, SESSION, archived);
    const written = db.calls.find(({ kind }) => kind === 'update')!.payload;
    expect(written).toMatchObject({ title: 'Plan' });
    for (const field of ['status', 'archivedAt', 'worldArea']) expect(written).not.toHaveProperty(field);
  });

  it('regression: one that cannot be archived is left as it is', async () => {
    work.setArchived.mockResolvedValue({ kind: 'missing' });
    const db = fakeDb();
    expect(await send(db, 'PATCH', '', { status: 'archived', title: 'Plan' })).toBe(404);
    expect(db.calls).toEqual([]);
  });

  it('regression: a merge is projected by its use case only, a change of fields by the route', async () => {
    work.merge.mockResolvedValue({ kind: 'merged', session: { id: SESSION, tenantId: 7, title: 'Budget', revision: 6 }, mergeId: 'm' });
    expect(await send(fakeDb(), 'POST', '/merge', { sourceSessionId: OTHER })).toBe(200);
    expect(h.projected).not.toHaveBeenCalled();
    expect(await send(fakeDb([[{ id: SESSION }]]), 'PATCH', '', { title: 'Plan' })).toBe(200);
    expect(h.projected).toHaveBeenCalledWith(expect.anything(), expect.anything(), [SESSION]);
  });
});
