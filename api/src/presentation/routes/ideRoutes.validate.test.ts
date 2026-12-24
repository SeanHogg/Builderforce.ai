/**
 * `POST /agents/validate` — the candidate's stored artifact labels it as it will publish: a
 * LoRA artifact named by `artifact_id` validates as `lora`, never `base` (item 8, own-model.md §3).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const TENANT = 77;
const ARTIFACT = '11111111-2222-4333-8444-555555555555';

vi.mock('../middleware/authMiddleware', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../middleware/authMiddleware')>()),
  authMiddleware: async (c: any, next: any) => { c.set('tenantId', TENANT); c.set('userId', 'u1'); c.set('role', 'developer'); await next(); },
}));
vi.mock('../../infrastructure/database/connection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../infrastructure/database/connection')>()),
  buildDatabase: () => ({}),
}));
const artifacts = vi.hoisted(() => ({ findById: vi.fn() }));
vi.mock('../../application/modelArtifacts/modelArtifactServices', () => ({
  modelArtifactServices: () => ({ store: { repo: artifacts } }),
}));
vi.mock('../../application/llm/LlmProxyService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/llm/LlmProxyService')>()),
  ideProxy: () => ({ complete: async () => ({}) }),
  readProxyChoice: async () => ({ content: 'Hello, I review pull requests.' }),
}));

const { createIdeRoutes } = await import('./ideRoutes');
const { errorHandler } = await import('../middleware/errorHandler');

function validate(body: Record<string, unknown>) {
  const router = createIdeRoutes();
  router.onError(errorHandler as never);
  return router.request('/agents/validate', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Reviewer', base_model: 'evermind-small', ...body }),
  }, { OPENROUTER_API_KEY: 'k' } as never, { waitUntil: () => {}, passThroughOnException: () => {} } as never);
}

beforeEach(() => artifacts.findById.mockReset());

describe('POST /agents/validate with artifact_id', () => {
  it('regression: a LoRA artifact validates as lora (read through the artifact port, tenant-scoped)', async () => {
    artifacts.findById.mockResolvedValue({ id: ARTIFACT, format: 'lora-adapter' });
    const res = await validate({ artifact_id: ARTIFACT });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, inference_mode: 'lora' });
    expect(artifacts.findById).toHaveBeenCalledWith(TENANT, ARTIFACT);
  });

  it('a non-adapter artifact validates as base even beside a legacy key', async () => {
    artifacts.findById.mockResolvedValue({ id: ARTIFACT, format: 'evermind' });
    const res = await validate({ artifact_id: ARTIFACT, r2_artifact_key: 'ide/old.bin' });
    expect(await res.json()).toMatchObject({ ok: true, inference_mode: 'base' });
  });

  it('an artifact the tenant does not own is 404, and nothing is called', async () => {
    artifacts.findById.mockResolvedValue(null);
    const res = await validate({ artifact_id: ARTIFACT });
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ ok: false, code: 'artifact_not_found' });
  });

  it('a non-uuid artifact_id is refused at the boundary (400); the repository is never read', async () => {
    const res = await validate({ artifact_id: 'not-a-uuid' });
    expect(res.status).toBe(400);
    expect(artifacts.findById).not.toHaveBeenCalled();
  });

  it('no artifact_id: the legacy key still decides (unchanged)', async () => {
    const res = await validate({ r2_artifact_key: 'ide/old.bin' });
    expect(await res.json()).toMatchObject({ ok: true, inference_mode: 'lora' });
    expect(artifacts.findById).not.toHaveBeenCalled();
  });
});
