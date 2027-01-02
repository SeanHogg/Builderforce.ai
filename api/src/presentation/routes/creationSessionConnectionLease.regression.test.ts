/**
 * A connection follows the lease of the objects it joins: while olive holds an object, eddie's save or command that adds, changes or
 * removes a connection of it is answered 409 `OBJECT_LOCKED`. olive's own lease does not stop olive, and one that is over stops nobody.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Db } from '../../infrastructure/database/connection';
import { fakeDb } from '../../../test/fakeDb';

const SESSION = '11111111-1111-4111-8111-111111111111';
const CARD = '22222222-2222-4222-8222-222222222222';
const FREE = '33333333-3333-4333-8333-333333333333';
const EDGE = '44444444-4444-4444-8444-444444444444';

const h = vi.hoisted(() => ({ user: 'eddie', commit: vi.fn() }));
vi.mock('../middleware/authMiddleware', () => ({
  authMiddleware: async (c: any, next: any) => {
    c.set('tenantId', 7);
    c.set('segmentId', null);
    c.set('userId', h.user);
    c.set('role', 'manager');
    await next();
  },
  requireRole: () => async (_c: any, next: any) => next(),
}));
vi.mock('../../application/creation/sessionAccess', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  requireSessionRole: async () => ({ role: 'editor', session: { id: SESSION, tenantId: 7, segmentId: null, status: 'active', canvasRevision: 5, viewport: null } }),
}));
vi.mock('../../application/creation/resourceAccess', async (orig) => ({
  ...(await orig<Record<string, unknown>>()), validateResourceAccess: async () => null,
}));
vi.mock('../../application/canvas/commitBoardGraph', () => ({ commitBoardGraph: h.commit }));
vi.mock('../../application/creation/storedRoomGuard', async (orig) => ({
  ...(await orig<Record<string, unknown>>()), guardStoredRooms: async (_db: unknown, _id: string, _before: unknown, objects: unknown) => ({ objects, refused: [] }),
}));
vi.mock('../../application/creation/sync/canvasSyncProjection', async (orig) => ({
  ...(await orig<Record<string, unknown>>()), reconcileCanvasBoards: async () => undefined,
}));
vi.mock('../../infrastructure/cache/readThroughCache', async (orig) => ({
  ...(await orig<Record<string, unknown>>()), bumpPublicCanvasVersion: async () => undefined,
}));

import { createCreationSessionRoutes } from './creationSessionRoutes';

const object = (id: string, seconds?: number) => ({
  id, kind: 'note', resourceType: null, resourceId: null, resourceRevision: null, canvasData: {}, content: { title: id },
  lockedBy: seconds === undefined ? null : 'olive', lockExpiresAt: seconds === undefined ? null : new Date(Date.now() + seconds * 1_000),
});
const stored = { id: EDGE, sessionId: SESSION, sourceObjectId: FREE, targetObjectId: CARD, kind: 'reference', label: 'reads', metadata: null };

const ctx = { waitUntil: () => {}, passThroughOnException: () => {} } as any;
const send = (db: unknown, method: string, path: string, body: unknown) => createCreationSessionRoutes(db as Db).request(`/${SESSION}/${path}`, {
  method, headers: { 'content-type': 'application/json', 'If-Match': '5', 'Idempotency-Key': 'k-1' }, body: JSON.stringify(body),
}, {}, ctx);

/** The reads of a command batch: an answer already given to this key, the objects, the connections. */
const command = (seconds: number | undefined, sent: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
  send(fakeDb([[], [object(CARD, seconds), object(FREE)], [stored]]), 'POST', 'commands', { commands: [sent], ...extra });
/** The reads of a whole-board save: who holds what, then the connections when somebody does, then the objects. */
const save = (seconds: number | undefined, connections: unknown[]) => send(
  fakeDb(seconds === undefined ? [[], [object(CARD), object(FREE)]] : [[object(CARD, seconds)], [stored], [object(CARD, seconds), object(FREE)]]),
  'PUT', 'graph',
  { expectedRevision: 5, objects: [object(CARD), object(FREE)].map(({ id, kind, content }) => ({ id, kind, content })), connections },
);

const ADD = { type: 'connection.add', sourceId: CARD, targetId: FREE };
const REMOVE = { type: 'connection.delete', connectionId: EDGE };
const wire = { id: EDGE, sourceObjectId: FREE, targetObjectId: CARD, kind: 'reference', label: 'reads', metadata: null };

beforeEach(() => {
  h.user = 'eddie';
  h.commit.mockReset().mockResolvedValue({ refused: [] });
});

describe('regression: a connection of an object somebody else is editing', () => {
  it.each([['added', ADD], ['removed', REMOVE]])('is not %s by a command', async (_what, sent) => {
    const res = await command(60, sent);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: 'OBJECT_LOCKED', objectId: CARD, lockedBy: 'olive', rejected: [{ index: 0, objectId: CARD, code: 'OBJECT_LOCKED' }] });
    expect(h.commit).not.toHaveBeenCalled();
  });

  it('is left out, and named, in a batch that may be taken in part', async () => {
    const res = await command(60, ADD, { atomic: false });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ accepted: [], rejected: [{ index: 0, objectId: CARD, code: 'OBJECT_LOCKED' }] });
  });

  it.each([
    ['added', [wire, { ...wire, id: '55555555-5555-4555-8555-555555555555' }]],
    ['changed', [{ ...wire, label: 'writes' }]],
    ['removed', []],
  ])('is not %s by a save of the board', async (_what, connections) => {
    const res = await save(60, connections);
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: 'OBJECT_LOCKED', objectId: CARD, lockedBy: 'olive' });
    expect(h.commit).not.toHaveBeenCalled();
  });

  it('stays as it is through a save of the board', async () => {
    expect((await save(60, [wire])).status).toBe(200);
  });
});

it('regression: a batch that deletes the object a System\'s name is on, and the next one, leaves the name with the System', async () => {
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((letter) => `${letter.repeat(8)}-1111-4111-8111-111111111111`) as [string, string, string, string];
  const link = (sourceObjectId: string, targetObjectId: string, at: number) => ({ ...stored, id: `5555555${at}-5555-4555-8555-555555555555`, sourceObjectId, targetObjectId });
  // a, b and {c, d} all hang on a: deleting a and b leaves c and d, and somebody else holds c.
  const db = fakeDb([[], [{ ...object(a), content: { title: 'a', systemName: 'Orders' } }, object(b), object(c, 60), object(d)], [link(a, b, 1), link(a, c, 2), link(c, d, 3)]]);
  const res = await send(db, 'POST', 'commands', { commands: [{ type: 'object.delete', objectId: a }, { type: 'object.delete', objectId: b }] });
  expect(res.status).toBe(200);
  const { objects } = h.commit.mock.calls[0]![2] as { objects: Array<{ id: string; content: { systemName?: string } }> };
  expect(objects.map(({ id, content }) => [id, content.systemName])).toEqual([[c, undefined], [d, 'Orders']]);
});

describe('regression: a connection is open to', () => {
  it('the person who holds the lease', async () => {
    h.user = 'olive';
    expect((await command(60, ADD)).status).toBe(200);
    expect((await save(60, [])).status).toBe(200);
  });

  it('everybody, once the lease is over', async () => {
    expect((await command(-1, REMOVE)).status).toBe(200);
    expect((await save(undefined, [])).status).toBe(200);
  });
});
