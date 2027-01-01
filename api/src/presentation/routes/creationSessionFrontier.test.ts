import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The board frontier through the session routes: a duplicate starts at its source's stage (copied in
 * SQL from the source row), and the PATCH body can no longer write `preview`.
 */

const TENANT = 91;
const USER = 'user-1';
const SESSION = '11111111-1111-4111-8111-111111111111';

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

vi.mock('../../application/creation/sessionAccess', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  requireSessionRole: async () => ({
    role: 'owner',
    session: {
      id: SESSION, tenantId: TENANT, segmentId: null, title: 'Roadmap', status: 'active', description: null,
      folderId: null, viewport: { x: 0, y: 0, zoom: 1 },
    },
  }),
}));

const seen = vi.hoisted(() => ({ inputs: [] as Array<Record<string, unknown>> }));
vi.mock('../../application/creation/creationGraphWriter', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  newCreationSessionStatements: (_db: unknown, input: Record<string, unknown>) => {
    seen.inputs.push(input);
    return [{ statement: { kind: 'session' } }];
  },
}));

vi.mock('../../infrastructure/auth/usageLimitsExemptFlag', () => ({ resolveUsageLimitsExemptFlag: async () => true }));
vi.mock('../../infrastructure/cache/readThroughCache', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  bumpPublicCanvasVersion: async () => undefined,
}));

import { createCreationSessionRoutes } from './creationSessionRoutes';

/** A db whose every select resolves to no rows and whose writes are recorded. */
function makeDb() {
  const sets: unknown[] = [];
  const chain: Record<string, unknown> = {};
  for (const m of ['from', 'innerJoin', 'where', 'orderBy', 'limit', 'returning', 'onConflictDoNothing']) chain[m] = () => chain;
  chain.then = (resolve: (v: unknown[]) => void) => resolve([{ id: SESSION }]);
  const db = {
    select: () => chain,
    execute: async () => ({ rows: [{ count: 0 }] }),
    insert: () => ({ values: () => chain }),
    update: () => ({ set: (v: unknown) => { sets.push(v); return chain; } }),
    batch: async () => [],
  };
  return { db: db as any, sets };
}

const executionCtx = { waitUntil: (p: Promise<unknown>) => { void p.then(undefined, () => undefined); }, passThroughOnException: () => undefined, props: {} };

beforeEach(() => {
  seen.inputs.length = 0;
});

describe('duplicating a board', () => {
  it('regression: the copy is created at the stage its source is at — copied from the source row in SQL', async () => {
    const { db } = makeDb();
    const res = await createCreationSessionRoutes(db).request(`/${SESSION}/duplicate`, { method: 'POST' }, {}, executionCtx);
    expect(res.status).toBe(201);
    expect(seen.inputs).toHaveLength(1);
    expect(seen.inputs[0]).toMatchObject({ eventType: 'session.duplicated', copiedFrom: expect.objectContaining({ id: SESSION, tenantId: TENANT }) });
    expect(seen.inputs[0]).not.toHaveProperty('frontier');
  });
});

describe('branching a board', () => {
  it('regression: the branch is created at the stage its parent is at — copied from the parent row in SQL', async () => {
    const { db } = makeDb();
    const res = await createCreationSessionRoutes(db).request(`/${SESSION}/branches`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Try another pricing page' }),
    }, {}, executionCtx);
    expect(res.status).toBe(201);
    expect(seen.inputs).toHaveLength(1);
    expect(seen.inputs[0]).toMatchObject({ eventType: 'session.branched', copiedFrom: expect.objectContaining({ id: SESSION, tenantId: TENANT }) });
    expect(seen.inputs[0]).not.toHaveProperty('frontier');
  });
});

describe('PATCH /:id', () => {
  it('regression: a `preview` in the body is never written', async () => {
    const { db, sets } = makeDb();
    const res = await createCreationSessionRoutes(db).request(`/${SESSION}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Renamed', preview: { frontier: 'run', objectCount: 99 } }),
    }, {}, executionCtx);
    expect(res.status).toBe(200);
    expect(sets).toHaveLength(1);
    expect(sets[0]).toMatchObject({ title: 'Renamed' });
    expect(sets[0]).not.toHaveProperty('preview');
  });

  it.each(['', '   ', 'Untitled session', 'Unbenannte Sitzung'])('regression: a title that is no name (%j) leaves the one the board has, and the rest of the change is made', async (title) => {
    const { db, sets } = makeDb();
    const res = await createCreationSessionRoutes(db).request(`/${SESSION}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title, description: 'Q3' }),
    }, {}, executionCtx);
    expect(res.status).toBe(200);
    expect(sets).toHaveLength(1);
    expect(sets[0]).toMatchObject({ description: 'Q3' });
    expect(sets[0]).not.toHaveProperty('title');
  });
});
