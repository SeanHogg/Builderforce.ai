import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hasMinRole, TenantRole } from '../../domain/shared/types';

const h = vi.hoisted(() => ({
  role: 'developer',
  apply: vi.fn(),
  plan: vi.fn(),
  view: vi.fn(),
  launch: vi.fn(),
  regenerate: vi.fn(),
}));

vi.mock('../middleware/authMiddleware', () => ({
  authMiddleware: async (c: any, next: any) => {
    c.set('tenantId', 3);
    c.set('role', h.role);
    c.set('userId', 'u1');
    await next();
  },
  requireRole: (minimum: TenantRole) => async (c: any, next: any) => {
    if (!hasMinRole(c.get('role'), minimum)) return c.json({ error: 'forbidden' }, 403);
    return next();
  },
}));
// Tenant 3 owns project 7; anything else — another tenant's project included — is a miss.
vi.mock('./projectScope', () => ({
  assertProject: vi.fn(async (_db: unknown, tenantId: number, raw: string) => (tenantId === 3 && raw === '7' ? { id: 7, name: 'Shop' } : null)),
}));
vi.mock('../../application/backend/serverConversion/service', () => ({ applyServerConversion: h.apply, planServerConversion: h.plan }));
vi.mock('../../application/backend/serverConversion/view', () => ({ serverConversionView: h.view }));
vi.mock('../../application/backend/serverConversion/agentRun', () => ({ launchConversionAgent: h.launch }));
vi.mock('../../application/backend/regenerateBackend', () => ({ regenerateBackend: h.regenerate }));
vi.mock('../../application/activity/activityLog', () => ({
  recordActivity: vi.fn(async () => undefined),
  resolveActorFromContext: vi.fn(async () => ({ type: 'user', ref: 'u1' })),
}));

import { createProjectServerConversionRoutes } from './projectServerConversionRoutes';

const ENV = { UPLOADS: {} } as never;
const router = () => createProjectServerConversionRoutes({} as never);
const post = (body: unknown) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

beforeEach(() => {
  h.role = 'developer';
  for (const fn of [h.apply, h.plan, h.view, h.launch, h.regenerate]) fn.mockReset();
  h.apply.mockResolvedValue({ ok: true, result: { written: [], removed: [], flaggedStale: [], unchanged: [], awaitingApproval: [], conflicts: [] }, rejected: [] });
  h.view.mockResolvedValue({ detected: false });
});

describe('server conversion routes', () => {
  it('serves the view for the caller’s own project', async () => {
    const res = await router().request('/7/backend/server-conversion', {}, ENV);
    expect(res.status).toBe(200);
    expect(h.view).toHaveBeenCalledWith(expect.objectContaining({ tenantId: 3, projectId: 7 }));
  });

  it('regression: another tenant’s project is a 404 on every endpoint, and nothing runs', async () => {
    expect((await router().request('/8/backend/server-conversion', {}, ENV)).status).toBe(404);
    expect((await router().request('/8/backend/server-conversion/apply', post({ planHash: 'p' }), ENV)).status).toBe(404);
    expect((await router().request('/8/backend/server-conversion/agent', post({}), ENV)).status).toBe(404);
    expect(h.view).not.toHaveBeenCalled();
    expect(h.apply).not.toHaveBeenCalled();
    expect(h.launch).not.toHaveBeenCalled();
  });

  it('regression: apply and agent need DEVELOPER — a viewer is refused', async () => {
    h.role = 'viewer';
    expect((await router().request('/7/backend/server-conversion/apply', post({ planHash: 'p' }), ENV)).status).toBe(403);
    expect((await router().request('/7/backend/server-conversion/agent', post({}), ENV)).status).toBe(403);
    expect(h.apply).not.toHaveBeenCalled();
    expect(h.launch).not.toHaveBeenCalled();
  });

  it('regression: a stale planHash is answered 409 and regenerates nothing', async () => {
    h.apply.mockResolvedValue({ ok: false, status: 409, reason: 'The server code changed since this plan was shown; reload it' });
    const res = await router().request('/7/backend/server-conversion/apply', post({ planHash: 'old', accept: [{ name: 'srv-get-x-1', hash: 'h' }] }), ENV);
    expect(res.status).toBe(409);
    expect(h.apply).toHaveBeenCalledWith(expect.objectContaining({ projectId: 7 }), 'old', [{ name: 'srv-get-x-1', hash: 'h' }]);
    expect(h.regenerate).not.toHaveBeenCalled();
  });

  it('applies, then regenerates the backend', async () => {
    const res = await router().request('/7/backend/server-conversion/apply', post({ planHash: 'p' }), ENV);
    expect(res.status).toBe(200);
    expect(h.regenerate).toHaveBeenCalledWith(expect.anything(), ENV, 3, { id: 7, name: 'Shop' });
  });

  it('answers 503 when storage is not configured', async () => {
    expect((await router().request('/7/backend/server-conversion', {}, {} as never)).status).toBe(503);
  });

  it('passes a refused agent run’s status through (409 while one is running)', async () => {
    h.plan.mockResolvedValue({ routes: [], planHash: 'p' });
    h.launch.mockResolvedValue({ ok: false, status: 409, reason: 'A conversion run is already working on this project (task 41)' });
    const res = await router().request('/7/backend/server-conversion/agent', post({}), ENV);
    expect(res.status).toBe(409);
    expect(h.launch).toHaveBeenCalledWith(expect.objectContaining({ env: { UPLOADS: {} }, projectId: 7, tenantId: 3 }));
  });

  it('regression: a repo-backed refusal carries its shared reason code', async () => {
    h.plan.mockResolvedValue({ routes: [], planHash: 'p' });
    h.launch.mockResolvedValue({ ok: false, status: 409, code: 'repo-backed', reason: 'linked repository' });
    const res = await router().request('/7/backend/server-conversion/agent', post({}), ENV);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'linked repository', code: 'repo-backed' });
  });

  it('regression: auth runs only on conversion’s own paths, never on a sibling router’s', async () => {
    const app = router();
    app.get('/:projectId/other', (c) => c.json({ tenantId: c.get('tenantId') ?? null }));
    expect(await (await app.request('/7/other', {}, ENV)).json()).toEqual({ tenantId: null });
    expect((await app.request('/7/backend/server-conversion', {}, ENV)).status).toBe(200);
  });
});
