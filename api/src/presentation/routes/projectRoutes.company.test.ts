/**
 * HOST-G006: a project write carrying a `companyId` must name one of the CALLER'S
 * companies. A foreign (or nonexistent) company answers 404 — never 403, which would
 * confirm another tenant's company exists — and no project is created.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const TENANT = 5;
const OWN_COMPANY = 11;

const mocks = vi.hoisted(() => ({
  companyInTenant: vi.fn(),
}));

vi.mock('../middleware/authMiddleware', () => ({
  authMiddleware: async (c: any, next: any) => {
    c.set('userId', 'user-abc');
    c.set('tenantId', TENANT);
    c.set('role', 'owner');
    await next();
  },
  requireRole: () => async (_c: any, next: any) => next(),
}));
vi.mock('../middleware/requirePermission', () => ({
  requirePermission: () => async (_c: any, next: any) => next(),
}));
vi.mock('../middleware/planLimitsGuard', () => ({
  buildPlanLimitsGuard: () => ({ checkProjectLimit: async () => null }),
}));
vi.mock('../../application/companies/companyDirectory', () => ({ companyInTenant: mocks.companyInTenant }));
vi.mock('../../application/project/provisionProject', () => ({ provisionProject: vi.fn(async () => undefined) }));
vi.mock('../../application/project/ensureProjectCodingTarget', () => ({ ensureProjectCodingTarget: vi.fn(async () => undefined) }));

import { createProjectRoutes } from './projectRoutes';
import type { Db } from '../../infrastructure/database/connection';

function harness() {
  const project = { id: 99, toPlain: () => ({ id: 99 }) };
  const projectService = {
    createProject: vi.fn(async () => project),
    createProjectWithGeneratedKey: vi.fn(async () => project),
    listProjects: vi.fn(async () => []),
  };
  const router = createProjectRoutes(projectService as never, {} as Db);
  const post = (path: string, body: unknown) => router.request(
    path,
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) },
    {} as never,
    { waitUntil: () => {}, passThroughOnException: () => {} } as never,
  );
  const created = () => projectService.createProject.mock.calls.length + projectService.createProjectWithGeneratedKey.mock.calls.length;
  return { post, created };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.companyInTenant.mockImplementation(async (_db: unknown, tenantId: number, companyId: number) =>
    tenantId === TENANT && companyId === OWN_COMPANY);
});

describe.each([
  ['POST /', '/', { name: 'Site' }],
  ['POST /upsert', '/upsert', { name: 'Site' }],
])('%s: companyId must belong to the tenant', (_label, path, base) => {
  it('a foreign companyId answers 404 and creates nothing', async () => {
    const { post, created } = harness();
    const res = await post(path, { ...base, companyId: 777 });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'Company not found' });
    expect(created()).toBe(0);
    expect(mocks.companyInTenant).toHaveBeenCalledWith(expect.anything(), TENANT, 777);
  });

  it('companyId 0 is checked, not treated as absent', async () => {
    const { post, created } = harness();
    const res = await post(path, { ...base, companyId: 0 });
    expect(res.status).toBe(404);
    expect(created()).toBe(0);
  });

  it('the tenant\'s own company creates the project (201)', async () => {
    const { post, created } = harness();
    const res = await post(path, { ...base, companyId: OWN_COMPANY });
    expect(res.status).toBe(201);
    expect(created()).toBe(1);
  });

  it('a null companyId skips the check and creates the project (201)', async () => {
    const { post, created } = harness();
    const res = await post(path, { ...base, companyId: null });
    expect(res.status).toBe(201);
    expect(created()).toBe(1);
    expect(mocks.companyInTenant).not.toHaveBeenCalled();
  });
});

describe('POST /scaffold: companyId must belong to the tenant', () => {
  it('a foreign companyId answers 404 before anything is generated or created', async () => {
    const { post, created } = harness();
    const res = await post('/scaffold', { prompt: 'a bakery site', companyId: 777 });
    expect(res.status).toBe(404);
    expect(created()).toBe(0);
  });
});
