/**
 * `POST /ide/agents` with an `artifact_id` REGISTERS a tenant model, so it needs DEVELOPER
 * (SECP-G021) — the gate `POST /models/tenant-models/:slug/artifact` has. Without one, publishing
 * an agent stays open to the caller's role, as `POST /workforce/agents` is.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const caller = vi.hoisted(() => ({ role: 'developer' }));

vi.mock('../middleware/authMiddleware', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../middleware/authMiddleware')>()),
  authMiddleware: async (c: any, next: any) => {
    c.set('tenantId', 77);
    c.set('userId', 'user-abc');
    c.set('role', caller.role);
    await next();
  },
}));

vi.mock('../../infrastructure/database/connection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../infrastructure/database/connection')>()),
  buildDatabase: () => ({}),
}));

// The project lookup answers "not found", so a request that passes the gate stops there (404).
const ownership = vi.hoisted(() => ({ projectInTenant: vi.fn(async () => false) }));
vi.mock('../../application/project/projectOwnership', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/project/projectOwnership')>()),
  projectInTenant: ownership.projectInTenant,
}));

const agentModel = vi.hoisted(() => ({ registerAgentModel: vi.fn() }));
vi.mock('../../application/agent/agentTenantModel', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../application/agent/agentTenantModel')>()),
  registerAgentModel: agentModel.registerAgentModel,
}));

const { createIdeRoutes } = await import('./ideRoutes');
const { errorHandler } = await import('../middleware/errorHandler');

function publish(body: Record<string, unknown>) {
  const router = createIdeRoutes();
  router.onError(errorHandler as never);
  return router.request('/agents', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ project_id: 42, name: 'Ada', title: 'Analyst', bio: 'b', base_model: 'qwen3', ...body }),
  }, {} as never, { waitUntil: () => {}, passThroughOnException: () => {} } as never);
}

beforeEach(() => {
  caller.role = 'developer';
  ownership.projectInTenant.mockClear();
  agentModel.registerAgentModel.mockReset();
});

describe('POST /ide/agents — registering a model needs DEVELOPER', () => {
  it('regression: a viewer publishing an agent WITH an artifact_id is refused 403 and registers nothing', async () => {
    caller.role = 'viewer';
    const res = await publish({ artifact_id: '00000000-0000-4000-8000-000000000001' });
    expect(res.status).toBe(403);
    expect(agentModel.registerAgentModel).not.toHaveBeenCalled();
    expect(ownership.projectInTenant).not.toHaveBeenCalled();
  });

  it.each([{ r2_artifact_key: 'artifacts/42/job/a.bin' }, { mamba_state: { data: [] } }])(
    'regression: a viewer cannot publish legacy weights or state (%j)', async (payload) => {
      caller.role = 'viewer';
      expect((await publish(payload)).status).toBe(403);
      expect(ownership.projectInTenant).not.toHaveBeenCalled();
    },
  );

  it.each(['/agents/validate', '/agents/abc/chat'])('regression: a viewer cannot run %s', async (path) => {
    caller.role = 'viewer';
    const router = createIdeRoutes();
    router.onError(errorHandler as never);
    const response = await router.request(path, { method: 'POST' }, {} as never);
    expect(response.status).toBe(403);
  });

  it('regression: a developer with an artifact_id passes the gate (reaching the project lookup)', async () => {
    const res = await publish({ artifact_id: '00000000-0000-4000-8000-000000000001' });
    expect(res.status).toBe(404);
    expect(ownership.projectInTenant).toHaveBeenCalled();
  });

  it('regression: a viewer publishing an agent WITHOUT an artifact_id is not gated', async () => {
    caller.role = 'viewer';
    const res = await publish({});
    expect(res.status).toBe(404);
    expect(ownership.projectInTenant).toHaveBeenCalled();
  });
});
