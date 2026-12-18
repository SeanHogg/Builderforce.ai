/**
 * POST /api/teams/:id/members refuses a human memberRef that is not an ACTIVE member of the
 * caller's workspace, so a foreign user id is never stored (and never resolved to that user's
 * name/email by the live-name lookup).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import type { HonoEnv } from '../../env';
import type { Db } from '../../infrastructure/database/connection';

const mocks = vi.hoisted(() => ({ isActiveTenantMember: vi.fn() }));

vi.mock('../middleware/authMiddleware', () => ({
  authMiddleware: async (c: { set: (k: string, v: unknown) => void }, next: () => Promise<void>) => {
    c.set('tenantId', 5);
    c.set('userId', 'manager-1');
    await next();
  },
  requireRole: () => async (_c: unknown, next: () => Promise<void>) => { await next(); },
}));
vi.mock('../../application/tenant/tenantRoles', () => ({ isActiveTenantMember: mocks.isActiveTenantMember }));

import { createTeamRoutes } from './teamRoutes';

function fakeDb() {
  const insert = vi.fn();
  // ownsTeam (existsInTenant): select().from().where().limit() resolves to the team row.
  const select = vi.fn(() => ({ from: () => ({ where: () => ({ limit: () => Promise.resolve([{ one: 1 }]) }) }) }));
  return { db: { select, insert } as unknown as Db, insert };
}

async function post(db: Db, body: unknown): Promise<Response> {
  const root = new Hono<HonoEnv>();
  root.route('/api/teams', createTeamRoutes(db));
  return root.request('/api/teams/1/members', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }, { JWT_SECRET: 'x' } as never);
}

describe('POST /api/teams/:id/members human memberRef', () => {
  beforeEach(() => mocks.isActiveTenantMember.mockReset());

  it('regression: rejects a human memberRef that is not an active member of the tenant', async () => {
    mocks.isActiveTenantMember.mockResolvedValue(false);
    const { db, insert } = fakeDb();
    const res = await post(db, { memberKind: 'human', memberRef: 'foreign-user', memberName: 'Eve' });
    expect(res.status).toBe(400);
    expect(mocks.isActiveTenantMember).toHaveBeenCalledWith(db, 5, 'foreign-user');
    expect(insert).not.toHaveBeenCalled();
  });

  it('does not ask the membership question for an agent member', async () => {
    const { db } = fakeDb();
    // An agent ref passes the gate and proceeds to the insert (which this fake does not provide).
    await post(db, { memberKind: 'cloud_agent', memberRef: 'agent-1', memberName: 'Bot' }).catch(() => undefined);
    expect(mocks.isActiveTenantMember).not.toHaveBeenCalled();
  });
});
