/**
 * The route side of the full EvaluationRecord (own-model.md §4): `POST /models/artifacts/:id/evals`
 * passes an optional `record` through to the use case unshaped (the shared contract validates it
 * there), answers 400 on its refusal, and keeps serving a legacy summary-only body.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../middleware/authMiddleware', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../middleware/authMiddleware')>()),
  authMiddleware: async (c: any, next: any) => { c.set('tenantId', 7); c.set('userId', 'u1'); c.set('role', 'developer'); await next(); },
}));
vi.mock('../middleware/trainJobTokenAuth', () => ({
  trainJobTokenOrSession: () => async (c: any, next: any) => { c.set('tenantId', 7); c.set('role', 'developer'); await next(); },
  trainJobOf: () => null,
}));
const uc = vi.hoisted(() => ({ recordClientEval: vi.fn() }));
vi.mock('../../application/modelArtifacts/modelArtifactServices', () => ({
  modelArtifactServices: () => ({ store: { repo: {} }, register: { models: {} }, evals: {}, evaluate: {}, recordClientEval: {} }),
}));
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
  summary: { rows: 2, metrics: { rougeL: 0.5 }, scored: true, engine: 'bfi', artifactDigest: 'a'.repeat(64) },
  transcriptDigest: 'f'.repeat(64),
};
const record = {
  version: 1,
  artifactId: ART,
  artifactDigest: 'a'.repeat(64),
  template: 'chatml-v1',
  dataset: { id: 'ds-1', digest: 'd'.repeat(64), split: 'eval', seed: 'seed-1', evalRatio: 0.3, rows: 2 },
  engine: 'bfi',
  backend: 'cpu',
  engineVersion: 'bfi-2026.12',
  evaluatorVersion: 'eval-1.4.0',
  hardware: { backend: 'cpu' },
  arms: { candidate: { rows: 2, passes: 1, rougeL: 0.5, ttftMsP50: 40, ttftMsP95: 90, decodeTokensPerSec: 31, memoryBytes: 4096, loadMs: 120 } },
  counts: { functionalPasses: 1, lostPasses: 0, failures: 0 },
  decision: 'no-control',
  createdAt: '2026-12-23T00:00:00.000Z',
};

beforeEach(() => uc.recordClientEval.mockReset());

describe('POST /models/artifacts/:id/evals — the record field', () => {
  it('passes a posted record through to the use case and answers 201', async () => {
    uc.recordClientEval.mockResolvedValue({ ok: true, evalId: 'e1', traceId: 'a'.repeat(32) });
    const res = await post(`/models/artifacts/${ART}/evals`, { ...clientEval, record });
    expect(res.status).toBe(201);
    expect(uc.recordClientEval).toHaveBeenCalledTimes(1);
    expect(uc.recordClientEval.mock.calls[0]![1]).toMatchObject({ artifactId: ART, datasetId: 'ds-1', record });
  });

  it('answers 400 with the use case\'s refusal when the record does not validate or bind', async () => {
    uc.recordClientEval.mockResolvedValue({ ok: false, code: 'invalid_eval', reason: 'record: version must be 1' });
    const res = await post(`/models/artifacts/${ART}/evals`, { ...clientEval, record: { version: 2 } });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code: 'invalid_eval' });
  });

  it('regression: a summary-only body carries no record and still records', async () => {
    uc.recordClientEval.mockResolvedValue({ ok: true, evalId: 'e1', traceId: 'a'.repeat(32) });
    const res = await post(`/models/artifacts/${ART}/evals`, clientEval);
    expect(res.status).toBe(201);
    expect(uc.recordClientEval.mock.calls[0]![1]).not.toHaveProperty('record');
  });
});
