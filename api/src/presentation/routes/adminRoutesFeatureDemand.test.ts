/**
 * HOST-G016 — the custom-domain demand count is a superadmin read.
 * The REAL superAdminMiddleware gates it (JWT + DB flag are stubbed at their seams): anonymous and
 * non-admin callers are refused before the read runs; a superadmin gets the counts and the read is audited.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';

const mocks = vi.hoisted(() => ({
  payload: {} as Record<string, unknown>,
  isSuperadmin: true,
  featureDemand: vi.fn(),
  auditAdmin: vi.fn(),
}));

vi.mock('../../infrastructure/auth/JwtService', () => ({ verifyWebJwt: vi.fn(async () => mocks.payload) }));
vi.mock('../../infrastructure/database/connection', () => ({ buildDatabase: () => ({}) }));
vi.mock('../../infrastructure/auth/superadminFlag', () => ({ resolveIsSuperadmin: vi.fn(async () => mocks.isSuperadmin) }));
vi.mock('../../application/legal/termsAcceptance', () => ({ checkTermsAcceptance: vi.fn(async () => ({ needsAcceptance: false })) }));
vi.mock('../../application/marketing/featureInterest', () => ({ featureDemand: mocks.featureDemand }));
vi.mock('./adminRouteAudit', () => ({ auditAdmin: mocks.auditAdmin }));

import type { HonoEnv } from '../../env';
import { superAdminMiddleware } from '../middleware/superAdminMiddleware';
import { errorHandler } from '../middleware/errorHandler';
import { createAdminFeatureDemandRoutes } from './adminRoutesFeatureDemand';

const ctx = { waitUntil: () => {}, passThroughOnException: () => {} } as never;

function get(headers: Record<string, string> = {}) {
  const app = new Hono<HonoEnv>();
  app.onError(errorHandler as never);
  app.use('*', superAdminMiddleware);
  app.route('/', createAdminFeatureDemandRoutes());
  return app.request('/feature-demand', { headers }, { JWT_SECRET: 's' } as never, ctx);
}

const DEMAND = {
  features: [{ feature: 'platform:custom-domain', people: 3, workspaces: 2, firstAt: '2026-12-18T00:00:00.000Z', lastAt: '2026-12-18T01:00:00.000Z' }],
  rows: [{ id: 1, feature: 'platform:custom-domain', tenantId: 7, tenantName: 'Acme', email: 'a@b.co', source: 'project:42', createdAt: '2026-12-18T00:00:00.000Z' }],
};

beforeEach(() => {
  mocks.payload = { sub: 'sa-1', sa: true };
  mocks.isSuperadmin = true;
  mocks.featureDemand.mockReset().mockResolvedValue(DEMAND);
  mocks.auditAdmin.mockReset().mockResolvedValue(undefined);
});

describe('regression: custom-domain demand is a superadmin read (HOST-G016)', () => {
  it('refuses an unauthenticated request and reads nothing', async () => {
    expect((await get()).status).toBe(401);
    expect(mocks.featureDemand).not.toHaveBeenCalled();
  });

  it('refuses a signed-in non-admin and reads nothing', async () => {
    mocks.payload = { sub: 'u-1' };
    expect((await get({ Authorization: 'Bearer t' })).status).toBe(403);
    expect(mocks.featureDemand).not.toHaveBeenCalled();
  });

  it('serves the counts to a superadmin and audits the read', async () => {
    const res = await get({ Authorization: 'Bearer t' });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ features: [{ feature: 'platform:custom-domain', people: 3, workspaces: 2 }] });
    expect(mocks.auditAdmin.mock.calls[0]![1]).toBe('FEATURE_DEMAND_VIEWED');
  });

  it('is mounted under the superadmin composer', () => {
    const composer = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), 'adminRoutes.ts'), 'utf8');
    expect(composer).toContain("router.use('*', superAdminMiddleware)");
    expect(composer).toContain('createAdminFeatureDemandRoutes()');
  });
});
