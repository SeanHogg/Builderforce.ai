import { beforeEach, describe, expect, it, vi } from 'vitest';
import { canvasRoomDesignFrom, roomLayoutDesign } from '@builderforce/creation-canvas-contract';

/**
 * `POST /` with a `roomDesign` — the board a room is SOLD from (the VS Code World's Sell). The design is read by the contract's
 * reader and seeded as ONE room card through the one board-creation primitive (`newCreationSessionStatements`), and the answer
 * names that card so the caller can list it (`POST /api/creation-listings`, `{ sessionId, objectId }`).
 */

const TENANT = 91;
const USER = 'user-1';

vi.mock('../middleware/authMiddleware', () => ({
  authMiddleware: async (c: any, next: any) => {
    c.set('tenantId', TENANT);
    c.set('segmentId', null);
    c.set('userId', USER);
    c.set('role', 'manager');
    await next();
  },
  requireRole: () => async (_c: any, next: any) => next(),
}));

const quota = vi.hoisted(() => ({ allowed: true }));
vi.mock('../../domain/tenant/creationSessionQuota', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  resolveCreationSessionQuota: () => ({ allowed: quota.allowed, used: 0, limit: 3, currentPlan: 'free' }),
}));
vi.mock('../../infrastructure/auth/usageLimitsExemptFlag', () => ({ resolveUsageLimitsExemptFlag: async () => false }));
vi.mock('../../infrastructure/cache/readThroughCache', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  bumpPublicCanvasVersion: async () => undefined,
}));

const created = vi.hoisted(() => ({ inputs: [] as Array<{ objects: Array<{ id: string; kind: string; content: Record<string, unknown> }> }> }));
vi.mock('../../application/creation/creationGraphWriter', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  newCreationSessionStatements: (_db: unknown, input: never) => { created.inputs.push(input); return [{ statement: { kind: 'session' } }]; },
}));

import { createCreationSessionRoutes } from './creationSessionRoutes';

function makeDb() {
  const chain: Record<string, unknown> = {};
  for (const m of ['from', 'innerJoin', 'where', 'orderBy', 'limit']) chain[m] = () => chain;
  (chain as { then: unknown }).then = (resolve: (v: unknown[]) => void) => resolve([]);
  return {
    select: () => chain,
    insert: () => ({ values: () => ({ kind: 'insert' }) }),
    execute: async () => ({ rows: [{ count: 0 }] }),
    batch: async () => [],
  } as any;
}

const ctx = { waitUntil: () => {}, passThroughOnException: () => {} } as any;
const create = (body: unknown) => createCreationSessionRoutes(makeDb()).request('/', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
}, {}, ctx);

beforeEach(() => { created.inputs = []; quota.allowed = true; });

describe('POST / with a roomDesign', () => {
  it('creates the board WITH one room card holding the design, and names it', async () => {
    const design = roomLayoutDesign('boardroom');
    const res = await create({ title: 'HQ', roomDesign: design });
    expect(res.status).toBe(201);
    const answer = await res.json() as { session: { id: string }; roomObjectId: string };
    const objects = created.inputs[0]!.objects;
    expect(objects).toHaveLength(1);
    expect(objects[0]!.id).toBe(answer.roomObjectId);
    expect(objects[0]!.kind).toBe('room');
    expect(objects[0]!.content).toMatchObject({ kind: 'room', title: 'HQ', roomLayout: 'boardroom', roomDesign: canvasRoomDesignFrom(design) });
  });

  it('stores what the contract reader makes of a malformed design, never the raw body', async () => {
    const res = await create({ roomDesign: { floor: { width: 9999 }, furniture: [{ kind: 'nope' }, 'x'], evil: '<script>' } });
    expect(res.status).toBe(201);
    const stored = created.inputs[0]!.objects[0]!.content.roomDesign as Record<string, unknown>;
    expect(stored).toEqual(canvasRoomDesignFrom({ floor: { width: 9999 }, furniture: [{ kind: 'nope' }, 'x'], evil: '<script>' }));
    expect(stored).not.toHaveProperty('evil');
  });

  it('refuses a roomDesign that is not a design object', async () => {
    for (const roomDesign of ['boardroom', 7, [1, 2], null]) {
      const res = await create({ roomDesign });
      expect(res.status, JSON.stringify(roomDesign)).toBe(400);
    }
    expect(created.inputs).toHaveLength(0);
  });

  it('regression: a board created without a roomDesign is unchanged — no room card, no roomObjectId', async () => {
    const res = await create({ title: 'Plain' });
    expect(res.status).toBe(201);
    expect(await res.json()).not.toHaveProperty('roomObjectId');
    expect(created.inputs[0]!.objects).toEqual([]);
  });

  it('keeps the plan gate: over the session quota, no board is made', async () => {
    quota.allowed = false;
    const res = await create({ roomDesign: roomLayoutDesign('kitchen') });
    expect(res.status).toBe(402);
    expect(created.inputs).toHaveLength(0);
  });
});
