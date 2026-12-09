/**
 * AUTH-G025 — the workspace snapshot (the members page's source) never lists a service
 * account: the QA agent is a machine, not a teammate.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('../middleware/authMiddleware', () => ({
  authMiddleware: async (c: any, next: any) => { c.set('tenantId', 4); await next(); },
  requireRole: () => async (_c: any, next: any) => next(),
}));
vi.mock('../../infrastructure/cache/readThroughCache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../infrastructure/cache/readThroughCache')>()),
  getOrSetCached: async (_env: unknown, _key: string, load: () => Promise<unknown>) => load(),
}));

import { createTenantRoutes } from './tenantRoutes';

const member = (userId: string, seatKind: string) => ({ userId, role: 'viewer', isActive: true, joinedAt: new Date(0), seatKind });

describe('regression: GET /api/tenants/:id members', () => {
  it('omits the service-seat QA agent and keeps every person', async () => {
    const members = [member('owner', 'seat'), member('guest', 'collaborator'), member('qa-agent', 'service')];
    const tenant = {
      members,
      toPlain: () => ({ id: 4, name: 'Acme', members }),
      effectivePlan: () => 'free',
      billingStatus: 'none',
      trialEndsAt: null,
    };
    const routes = createTenantRoutes({ getTenant: async () => tenant } as never, {} as never);
    const res = await routes.request('/4', {}, {} as never);
    expect(res.status).toBe(200);
    const body = await res.json() as { members: Array<{ userId: string }> };
    expect(body.members.map((m) => m.userId)).toEqual(['owner', 'guest']);
  });
});
