/**
 * `GET /projects/:id/deploys` + `POST /projects/:id/deploys/worker/redeploy` —
 * the route half: authz (developer+ to redeploy, tenant from auth only), body
 * validation, and the use-case result → HTTP status mapping. The use case itself
 * is covered by `application/deploy/deployRuns.test.ts`.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const TENANT = 77;
const SHA = 'a'.repeat(40);

const caller = vi.hoisted(() => ({ role: 'developer' }));

vi.mock('../middleware/authMiddleware', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../middleware/authMiddleware')>()),
  authMiddleware: async (c: any, next: any) => {
    c.set('tenantId', TENANT);
    c.set('userId', 'user-abc');
    c.set('role', caller.role);
    await next();
  },
}));

const db = vi.hoisted(() => ({ answers: [] as unknown[][] }));

vi.mock('../../infrastructure/database/connection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../infrastructure/database/connection')>()),
  buildDatabase: () => ({
    // The only read on these paths is the tenant gate.
    select: () => ({
      from: () => ({
        where: () => ({ limit: async () => db.answers.shift() ?? [] }),
      }),
    }),
  }),
}));

const deployRuns = vi.hoisted(() => ({
  listDeployRuns: vi.fn(),
  redeployWorker: vi.fn(),
}));
vi.mock('../../application/deploy/deployRuns', () => deployRuns);

const { createIdeRoutes } = await import('./ideRoutes');
const { errorHandler } = await import('../middleware/errorHandler');

function send(path: string, init: RequestInit = {}) {
  const router = createIdeRoutes();
  router.onError(errorHandler as never);
  return router.request(path, init, {} as never, { waitUntil: () => {}, passThroughOnException: () => {} } as never);
}

const redeploy = (body: unknown) => send('/projects/42/deploys/worker/redeploy', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

beforeEach(() => {
  caller.role = 'developer';
  db.answers = [[{ id: 42 }]];
  deployRuns.listDeployRuns.mockReset();
  deployRuns.redeployWorker.mockReset();
});

describe('GET /projects/:id/deploys', () => {
  it('returns the use-case result for a project in the caller’s tenant', async () => {
    const result = { provider: 'github', runs: [], workerReleases: [] };
    deployRuns.listDeployRuns.mockResolvedValue(result);
    const res = await send('/projects/42/deploys');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(result);
    expect(deployRuns.listDeployRuns).toHaveBeenCalledWith(expect.anything(), expect.anything(), TENANT, 42);
  });

  it('404s a project outside the tenant without reading any runs', async () => {
    db.answers = [[]];
    const res = await send('/projects/42/deploys');
    expect(res.status).toBe(404);
    expect(deployRuns.listDeployRuns).not.toHaveBeenCalled();
  });
});

describe('POST /projects/:id/deploys/worker/redeploy', () => {
  it('refuses a caller below developer with 403', async () => {
    caller.role = 'viewer';
    const res = await redeploy({ sha: SHA });
    expect(res.status).toBe(403);
    expect(deployRuns.redeployWorker).not.toHaveBeenCalled();
  });

  it('rejects a body that is not a full commit SHA with 400', async () => {
    const res = await redeploy({ sha: 'main' });
    expect(res.status).toBe(400);
    expect(deployRuns.redeployWorker).not.toHaveBeenCalled();
  });

  it('dispatches with the tenant from auth context', async () => {
    deployRuns.redeployWorker.mockResolvedValue({ ok: true });
    const res = await redeploy({ sha: SHA, tenantId: 1 });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, sha: SHA });
    expect(deployRuns.redeployWorker).toHaveBeenCalledWith(expect.anything(), expect.anything(), TENANT, 42, SHA);
  });

  it('passes a 409 through with its machine code', async () => {
    deployRuns.redeployWorker.mockResolvedValue({
      ok: false, status: 409, code: 'workflow_outdated', error: 're-run Enable deploys to update the workflow',
    });
    const res = await redeploy({ sha: SHA });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 're-run Enable deploys to update the workflow', code: 'workflow_outdated' });
  });

  it('404s a SHA that is not a recorded deploy', async () => {
    deployRuns.redeployWorker.mockResolvedValue({ ok: false, status: 404, error: 'not a recorded deploy' });
    const res = await redeploy({ sha: SHA });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not a recorded deploy' });
  });
});
