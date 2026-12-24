/**
 * `PUT /training/:id` needs DEVELOPER on its SESSION path (final review M2): a viewer could rewrite a job's
 * status, epoch and loss. The notebook's job token is admitted by the REAL `trainJobTokenOrSession` here,
 * which binds the developer floor (`bindTrainJobRun`), so the token keeps working behind the same gate.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const TENANT = 77;
const access = vi.hoisted(() => ({
  role: 'viewer',
  admission: { kind: 'no_token' } as { kind: 'no_token' } | { kind: 'admitted'; claims: unknown; db: unknown; segmentId: string },
}));

vi.mock('../middleware/authMiddleware', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../middleware/authMiddleware')>()),
  authMiddleware: async (c: any, next: any) => {
    c.set('tenantId', TENANT);
    c.set('userId', 'user-abc');
    c.set('role', access.role);
    c.set('db', {});
    await next();
  },
}));
vi.mock('../../application/auth/containerRunTokens', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/auth/containerRunTokens')>()),
  admitContainerRun: async () => access.admission,
}));

const uc = vi.hoisted(() => ({ recordTrainingUpdate: vi.fn(), readTrainingJobView: vi.fn() }));
vi.mock('../../application/training/recordTrainingUpdate', () => ({ recordTrainingUpdate: uc.recordTrainingUpdate }));
vi.mock('../../application/training/trainingJobView', () => ({ readTrainingJobView: uc.readTrainingJobView }));
vi.mock('../../application/training/trainingServices', () => ({
  createTrainingJobDeps: () => ({}),
  recordTrainingUpdateDeps: () => ({}),
  storeJobArtifactDeps: () => ({}),
  readJobDatasetDeps: () => ({}),
  trainingJobs: () => ({}),
  trainJobScopePorts: () => ({}),
}));

const { createIdeTrainingRoutes } = await import('./ideTrainingRoutes');
const { errorHandler } = await import('../middleware/errorHandler');

function put(jobId: string, headers: Record<string, string> = {}) {
  const router = createIdeTrainingRoutes();
  router.onError(errorHandler as never);
  return router.request(`/training/${jobId}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ status: 'running', currentEpoch: 1 }),
  }, { JWT_SECRET: 'x' } as never, { waitUntil: () => {}, passThroughOnException: () => {} } as never);
}

beforeEach(() => {
  access.role = 'viewer';
  access.admission = { kind: 'no_token' };
  uc.recordTrainingUpdate.mockReset().mockResolvedValue({ ok: true, spanEmitted: false });
  uc.readTrainingJobView.mockReset().mockResolvedValue({ id: 'job-1', status: 'running' });
});

describe('PUT /training/:id — DEVELOPER (M2)', () => {
  it('regression: a viewer\'s session is refused 403 and the job is not updated', async () => {
    const res = await put('job-1');
    expect(res.status).toBe(403);
    expect(uc.recordTrainingUpdate).not.toHaveBeenCalled();
  });

  it('regression: a developer\'s session updates the job', async () => {
    access.role = 'developer';
    const res = await put('job-1');
    expect(res.status).toBe(200);
    expect(uc.recordTrainingUpdate.mock.calls[0]![1]).toMatchObject({ tenantId: TENANT, jobId: 'job-1', patch: { status: 'running', currentEpoch: 1 } });
  });

  it('regression: the notebook\'s job token still passes (it binds the developer floor, no session needed)', async () => {
    access.admission = { kind: 'admitted', claims: { typ: 'own-model-train-job', xt: TENANT, rid: 'job-1', iat: 0, exp: 0 }, db: {}, segmentId: 's' };
    const res = await put('job-1', { authorization: 'Bearer job.token' });
    expect(res.status).toBe(200);
    expect(uc.recordTrainingUpdate.mock.calls[0]![1]).toMatchObject({ tenantId: TENANT, jobId: 'job-1' });
  });
});
