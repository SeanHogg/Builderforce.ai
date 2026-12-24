/**
 * `PUT /agents/:id/mamba-state` labels the agent with THE rule (`resolveInferenceMode`) over its
 * registered artifact (M4): an agent registered by `artifact_id`, whose `r2_artifact_key` is NULL,
 * is `hybrid` — the route's old SQL `CASE` read only the raw key and called it `lora`.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const TENANT = 77;
const AGENT = 'AGENT-1';

vi.mock('../middleware/authMiddleware', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../middleware/authMiddleware')>()),
  authMiddleware: async (c: any, next: any) => { c.set('tenantId', TENANT); c.set('userId', 'u1'); c.set('role', 'developer'); await next(); },
}));

const written = vi.hoisted(() => ({ set: null as Record<string, unknown> | null }));
const fakeDb = vi.hoisted(() => ({
  update: () => ({
    set: (values: Record<string, unknown>) => {
      written.set = values;
      return {
        where: () => ({
          returning: async () => [{ id: 'AGENT-1', package_version: values.packageVersion, inference_mode: values.inferenceMode }],
        }),
      };
    },
  }),
}));
vi.mock('../../infrastructure/database/connection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../infrastructure/database/connection')>()),
  buildDatabase: () => fakeDb,
}));

const source = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock('../../application/agent/agentModelSource', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/agent/agentModelSource')>()),
  readAgentModelSource: source.read,
}));
vi.mock('../../application/project/projectOwnership', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/project/projectOwnership')>()),
  projectInTenant: async () => true,
}));

const { createIdeRoutes } = await import('./ideRoutes');
const { errorHandler } = await import('../middleware/errorHandler');

function putState() {
  const router = createIdeRoutes();
  router.onError(errorHandler as never);
  return router.request(`/agents/${AGENT}/mamba-state`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ data: [0], dim: 1, order: 1, channels: 1, step: 1 }),
  }, {} as never, { waitUntil: () => {}, passThroughOnException: () => {} } as never);
}

beforeEach(() => {
  source.read.mockReset();
  written.set = null;
});

describe('PUT /agents/:id/mamba-state', () => {
  it('regression: an agent registered by artifact_id with r2_artifact_key NULL is labelled hybrid', async () => {
    source.read.mockResolvedValue({ projectId: 5, artifactFormat: 'lora-adapter', r2ArtifactKey: null });
    const res = await putState();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, agent_id: AGENT, inference_mode: 'hybrid' });
    expect(written.set).toMatchObject({ inferenceMode: 'hybrid', packageVersion: '2.0' });
    expect(source.read).toHaveBeenCalledWith(fakeDb, TENANT, AGENT);
  });

  it('a legacy agent holding only a raw key is still hybrid', async () => {
    source.read.mockResolvedValue({ projectId: 5, artifactFormat: null, r2ArtifactKey: 'artifacts/5/j/adapter.bin' });
    expect(await (await putState()).json()).toMatchObject({ inference_mode: 'hybrid' });
  });

  it('an agent the tenant does not have is 404 and nothing is written', async () => {
    source.read.mockResolvedValue(null);
    const res = await putState();
    expect(res.status).toBe(404);
    expect(written.set).toBeNull();
  });
});
