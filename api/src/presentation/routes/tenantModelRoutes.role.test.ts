/**
 * regression: M3 — creating, editing and deleting a tenant model takes the developer role; a
 * viewer is refused (403) before the service runs. Listing stays open to every member.
 */
import { describe, expect, it, vi } from 'vitest';

/** The caller's tenant role — set per test. */
const access = vi.hoisted(() => ({ role: 'developer' }));

vi.mock('../middleware/authMiddleware', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../middleware/authMiddleware')>()),
  authMiddleware: async (c: any, next: any) => { c.set('tenantId', 7); c.set('userId', 'u1'); c.set('role', access.role); await next(); },
}));
const svc = vi.hoisted(() => ({
  listTenantModels: vi.fn(async () => []),
  createTenantModel: vi.fn(),
  updateTenantModel: vi.fn(),
  deleteTenantModel: vi.fn(),
}));
vi.mock('../../application/llm/tenantModelService', () => svc);

const { createTenantModelRoutes } = await import('./tenantModelRoutes');
const { errorHandler } = await import('../middleware/errorHandler');

function send(path: string, init: RequestInit = {}) {
  const router = createTenantModelRoutes({} as never);
  router.onError(errorHandler as never);
  return router.request(path, init, { JWT_SECRET: 'x' } as never, { waitUntil: () => {}, passThroughOnException: () => {} } as never);
}
const json = (method: string, body: unknown): RequestInit => ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

describe('tenant model writes — role', () => {
  it('regression: a viewer cannot create, edit or delete a tenant model (403); the service never runs', async () => {
    access.role = 'viewer';
    try {
      expect((await send('/', json('POST', { name: 'bot' }))).status).toBe(403);
      expect((await send('/m1', json('PATCH', { name: 'bot2' }))).status).toBe(403);
      expect((await send('/m1', { method: 'DELETE' })).status).toBe(403);
      expect(svc.createTenantModel).not.toHaveBeenCalled();
      expect(svc.updateTenantModel).not.toHaveBeenCalled();
      expect(svc.deleteTenantModel).not.toHaveBeenCalled();
    } finally {
      access.role = 'developer';
    }
  });

  it('a viewer can still list the models', async () => {
    access.role = 'viewer';
    try {
      expect((await send('/')).status).toBe(200);
    } finally {
      access.role = 'developer';
    }
  });

  it('a developer can still create one', async () => {
    svc.createTenantModel.mockResolvedValueOnce({ id: 'm1', slug: 'bot' });
    expect((await send('/', json('POST', { name: 'bot' }))).status).toBe(201);
  });
});
