/**
 * regression: M3 — publishing a Studio model and rolling one back take the developer role; a
 * viewer is refused (403) before any use case runs.
 */
import { describe, expect, it, vi } from 'vitest';

/** The caller's tenant role — set per test. */
const access = vi.hoisted(() => ({ role: 'developer' }));

vi.mock('../middleware/authMiddleware', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../middleware/authMiddleware')>()),
  authMiddleware: async (c: any, next: any) => { c.set('tenantId', 7); c.set('userId', 'u1'); c.set('role', access.role); await next(); },
}));
const uc = vi.hoisted(() => ({ publishEvaluatedArtifact: vi.fn(), rollbackModel: vi.fn() }));
vi.mock('../../application/modelArtifacts/publishEvaluatedArtifact', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/modelArtifacts/publishEvaluatedArtifact')>()),
  publishEvaluatedArtifact: uc.publishEvaluatedArtifact,
}));
vi.mock('../../application/modelArtifacts/rollbackModel', () => ({ rollbackModel: uc.rollbackModel, rollbackModelDeps: () => ({}) }));
vi.mock('../../application/modelArtifacts/modelArtifactServices', () => ({ modelArtifactServices: () => ({}) }));

const { createEvermindModelRoutes } = await import('./evermindModelRoutes');
const { errorHandler } = await import('../middleware/errorHandler');

function send(path: string, body: unknown) {
  const router = createEvermindModelRoutes({} as never);
  router.onError(errorHandler as never);
  return router.request(
    path,
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) },
    { JWT_SECRET: 'x', UPLOADS: {} } as never,
    { waitUntil: () => {}, passThroughOnException: () => {} } as never,
  );
}

describe('Studio models writes — role', () => {
  it.each(['test', 'generate-media', 'benchmark'])('regression: a viewer cannot run %s on a published model', async (operation) => {
    access.role = 'viewer';
    try {
      expect((await send('/bot/' + operation, { prompt: 'hello', corpus: 'a held-out sample for evaluation' })).status).toBe(403);
    } finally {
      access.role = 'developer';
    }
  });

  it('regression: a viewer cannot publish or roll back a model (403); no use case runs', async () => {
    access.role = 'viewer';
    try {
      expect((await send('/publish', { name: 'bot', model: 'AAAA', datasetId: 'ds-1' })).status).toBe(403);
      expect((await send('/bot/rollback', { targetSlug: 'bot-v1' })).status).toBe(403);
      expect(uc.publishEvaluatedArtifact).not.toHaveBeenCalled();
      expect(uc.rollbackModel).not.toHaveBeenCalled();
    } finally {
      access.role = 'developer';
    }
  });

  it('a developer reaches the rollback use case, and its codes map to the same answers as before', async () => {
    uc.rollbackModel.mockResolvedValueOnce({ ok: false, code: 'target_required' });
    const refused = await send('/bot/rollback', {});
    expect(refused.status).toBe(400);
    expect(await refused.json()).toEqual({ error: 'A tenant-owned targetSlug or targetEvermindRef is required' });
    uc.rollbackModel.mockResolvedValueOnce({ ok: true, model: { slug: 'bot' }, previousBaseModel: 'evermind/a', activeBaseModel: 'evermind/b', rollbackToken: 'a' });
    const ok = await send('/bot/rollback', { targetSlug: 'bot-v1' });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ rolledBack: true, model: { slug: 'bot' }, previousBaseModel: 'evermind/a', activeBaseModel: 'evermind/b', rollbackToken: 'a' });
    expect(uc.rollbackModel.mock.calls[1]![1]).toEqual({ tenantId: 7, slug: 'bot', targetSlug: 'bot-v1', targetEvermindRef: null });
  });
});
