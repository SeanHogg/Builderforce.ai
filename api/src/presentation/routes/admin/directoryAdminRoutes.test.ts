/**
 * The directories still answer at /api/admin/tenants and /api/admin/users after moving
 * out of adminRoutes.ts, behind the parent's superadmin gate (stubbed here), with the
 * historical list keys plus `total`.
 */
import { describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../../../test/fakeDb';

const dbRef = vi.hoisted(() => ({ current: null as ReturnType<typeof fakeDb> | null, gated: 0 }));

vi.mock('../../middleware/superAdminMiddleware', () => ({
  superAdminMiddleware: async (c: any, next: any) => {
    dbRef.gated += 1;
    c.set('userId', 'sa-1');
    c.set('db', dbRef.current);
    await next();
  },
}));

import { createAdminRoutes } from '../adminRoutes';

const get = (db: ReturnType<typeof fakeDb>, path: string) => {
  dbRef.current = db;
  return createAdminRoutes().request(path, { method: 'GET' }, {} as never, { waitUntil: () => {}, passThroughOnException: () => {} } as never);
};

describe('GET /api/admin/tenants and /users', () => {
  it('serves the workspace directory through the superadmin gate with paging', async () => {
    const before = dbRef.gated;
    const db = fakeDb([{ rows: [
      { id: 3, name: 'Teams Co', slug: 't', status: 'active', plan: 'teams', billingStatus: 'active', createdAt: '2026-12-07T00:00:00Z', memberCount: 4, agentHostCount: 1, totalCount: 9 },
    ] } as never, []]);
    const res = await get(db, '/tenants?q=teams&limit=1&offset=2');
    expect(res.status).toBe(200);
    const body = await res.json() as { tenants: Array<Record<string, unknown>>; total: number };
    expect(body.total).toBe(9);
    expect(body.tenants[0]).toMatchObject({ id: 3, effectivePlan: 'teams', isPaid: true, apiWalletBalanceCents: 0 });
    expect(dbRef.gated).toBe(before + 1);
  });

  it('serves the user directory with each user best plan', async () => {
    const db = fakeDb([{ rows: [
      { id: 'u1', email: 'a@x.io', tenantCount: 0, workspaces: null, totalCount: 1 },
    ] } as never]);
    const res = await get(db, '/users');
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ total: 1, users: [{ id: 'u1', highestPlan: 'free', hasPaidWorkspace: false }] });
  });
});
