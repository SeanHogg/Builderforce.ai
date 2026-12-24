/**
 * SECP-G021: running an eval (`POST /models/artifacts/:id/evaluate`) and recording a client eval
 * (`POST /models/artifacts/:id/evals`) feed the promotion gate, so a session needs DEVELOPER — the
 * gate re-pointing a model has. A job token binds DEVELOPER itself (`bindTrainJobRun`).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const access = vi.hoisted(() => ({ role: 'developer' }));

vi.mock('../middleware/authMiddleware', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../middleware/authMiddleware')>()),
  authMiddleware: async (c: any, next: any) => { c.set('tenantId', 7); c.set('userId', 'u1'); c.set('role', access.role); await next(); },
}));
// A session caller (no job token): the role is the session's.
vi.mock('../middleware/trainJobTokenAuth', () => ({
  trainJobTokenOrSession: () => async (c: any, next: any) => { c.set('tenantId', 7); c.set('role', access.role); await next(); },
  trainJobOf: () => null,
}));
const uc = vi.hoisted(() => ({ evaluateArtifact: vi.fn(), recordClientEval: vi.fn() }));
vi.mock('../../application/modelArtifacts/modelArtifactServices', () => ({
  modelArtifactServices: () => ({ store: { repo: {} }, register: { models: {} }, evals: {}, evaluate: {}, recordClientEval: {} }),
}));
vi.mock('../../application/modelArtifacts/evaluateArtifact', () => ({ evaluateArtifact: uc.evaluateArtifact }));
vi.mock('../../application/modelArtifacts/recordClientEval', () => ({ recordClientEval: uc.recordClientEval }));

const { createModelArtifactRoutes } = await import('./modelArtifactRoutes');
const { errorHandler } = await import('../middleware/errorHandler');

const ART = '00000000-0000-4000-8000-000000000001';

function post(path: string, body: unknown) {
  const router = createModelArtifactRoutes({} as never);
  router.onError(errorHandler as never);
  return router.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }, { JWT_SECRET: 'x' } as never, { waitUntil: () => {}, passThroughOnException: () => {} } as never);
}

const clientEval = {
  datasetId: 'ds-1',
  summary: { rows: 1, metrics: { exact: 1 }, scored: true, engine: 'bfi', artifactDigest: 'd' },
  transcriptDigest: 't',
};

beforeEach(() => {
  access.role = 'developer';
  uc.evaluateArtifact.mockReset();
  uc.recordClientEval.mockReset();
});

describe('eval routes need DEVELOPER', () => {
  it('regression: a viewer\'s POST /models/artifacts/:id/evaluate is 403 and runs no eval', async () => {
    access.role = 'viewer';
    const res = await post(`/models/artifacts/${ART}/evaluate`, { datasetId: 'ds-1' });
    expect(res.status).toBe(403);
    expect(uc.evaluateArtifact).not.toHaveBeenCalled();
  });

  it('regression: a viewer\'s POST /models/artifacts/:id/evals is 403 and records nothing', async () => {
    access.role = 'viewer';
    const res = await post(`/models/artifacts/${ART}/evals`, clientEval);
    expect(res.status).toBe(403);
    expect(uc.recordClientEval).not.toHaveBeenCalled();
  });

  it('regression: a developer still records a client eval', async () => {
    uc.recordClientEval.mockResolvedValue({ ok: true, evalId: 'e1', traceId: 'a'.repeat(32) });
    const res = await post(`/models/artifacts/${ART}/evals`, clientEval);
    expect(res.status).toBe(201);
    expect(uc.recordClientEval).toHaveBeenCalledTimes(1);
  });
});
