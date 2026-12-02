/**
 * `POST /api/deploy/worker` — the generated Worker workflow reporting its URL
 * and the commit it deployed. The commit is what the Worker's release history
 * (and the rollback allow-list) is built from, so it must be a full SHA.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';

const SHA = 'c'.repeat(40);
const CLAIM_SHA = 'd'.repeat(40);

const deps = vi.hoisted(() => ({
  verifyGitHubOidcToken: vi.fn(),
  recordWorkerDeployment: vi.fn(),
  db: null as unknown,
}));

vi.mock('../../application/ide/githubOidc', () => ({ verifyGitHubOidcToken: deps.verifyGitHubOidcToken }));
vi.mock('../../application/backend', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/backend')>()),
  recordWorkerDeployment: deps.recordWorkerDeployment,
}));
vi.mock('../../infrastructure/database/connection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../infrastructure/database/connection')>()),
  buildDatabase: () => deps.db,
}));

const { createDeployRoutes } = await import('./deployRoutes');
const { errorHandler } = await import('../middleware/errorHandler');

function report(body: unknown) {
  const router = createDeployRoutes();
  router.onError(errorHandler as never);
  return router.request('/worker', {
    method: 'POST',
    headers: { 'content-type': 'application/json', Authorization: 'Bearer oidc' },
    body: JSON.stringify(body),
  }, {} as never, { waitUntil: () => {}, passThroughOnException: () => {} } as never);
}

beforeEach(() => {
  deps.db = fakeDb([[{ projectId: 42, tenantId: 7 }]]);
  deps.verifyGitHubOidcToken.mockReset().mockResolvedValue({ ok: true, claims: { repository: 'acme/app', sha: CLAIM_SHA } });
  deps.recordWorkerDeployment.mockReset().mockResolvedValue({ ok: true, url: 'https://w.acme.workers.dev' });
});

describe('POST /worker', () => {
  it('records the reported commit with the deployment', async () => {
    const res = await report({ url: 'https://w.acme.workers.dev', sha: SHA });
    expect(res.status).toBe(201);
    expect(deps.recordWorkerDeployment).toHaveBeenCalledWith(expect.anything(), expect.anything(), {
      tenantId: 7, projectId: 42, url: 'https://w.acme.workers.dev', sha: SHA,
    });
  });

  it('records no sha when the workflow sends none (not rollback-capable)', async () => {
    await report({ url: 'https://w.acme.workers.dev' });
    expect(deps.recordWorkerDeployment).toHaveBeenCalledWith(expect.anything(), expect.anything(),
      expect.objectContaining({ sha: null }));
  });

  it('rejects a sha that is not a full lowercase commit id with 400', async () => {
    const res = await report({ url: 'https://w.acme.workers.dev', sha: 'main' });
    expect(res.status).toBe(400);
    expect(deps.recordWorkerDeployment).not.toHaveBeenCalled();
  });
});
