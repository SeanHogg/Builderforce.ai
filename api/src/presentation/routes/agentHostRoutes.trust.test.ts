/** What registering and removing an agent host changes for the rest of the workspace. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeDb } from '../../../test/fakeDb';
import type { HonoEnv } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import type { Context, Next } from 'hono';

const mocks = vi.hoisted(() => ({ role: 'developer', egress: vi.fn(async (..._args: unknown[]) => undefined) }));
vi.mock('../middleware/authMiddleware', async (original) => ({
  ...(await original<typeof import('../middleware/authMiddleware')>()),
  authMiddleware: async (c: Context<HonoEnv>, next: Next) => {
    c.set('tenantId', 7);
    c.set('userId', 'u1');
    c.set('role', mocks.role as never);
    await next();
  },
}));
vi.mock('../middleware/planLimitsGuard', () => ({ buildPlanLimitsGuard: () => ({ checkAgentHostLimit: async () => null }) }));
vi.mock('../../application/llm/hostEgress', async (original) => ({
  ...(await original<typeof import('../../application/llm/hostEgress')>()),
  invalidateOnlineAgentHost: mocks.egress,
}));
vi.mock('../../application/shared/siblingCascade', async (original) => ({
  ...(await original<typeof import('../../application/shared/siblingCascade')>()),
  cascadeAgentHostDelete: async () => undefined,
}));
vi.setConfig({ hookTimeout: 120_000, testTimeout: 120_000 });

import { createAgentHostRoutes } from './agentHostRoutes';

const send = (db: ReturnType<typeof fakeDb>, path: string, method: string, body?: unknown) =>
  createAgentHostRoutes(db as unknown as Db, {} as never).request(path, {
    method,
    ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}),
  }, {} as never);

beforeEach(() => { mocks.role = 'developer'; mocks.egress.mockClear(); });

describe('POST /', () => {
  const register = async (role: string) => {
    mocks.role = role;
    const db = fakeDb([[{ id: 9, name: 'h', slug: 'h', status: 'active' }]]);
    expect((await send(db, '/', 'POST', { name: 'h' })).status).toBe(201);
    return db.calls.filter((call) => call.kind === 'update').map((call) => call.payload);
  };

  it.each(['viewer', 'contributor', 'developer'])('regression: a host a %s registers does not become the workspace default', async (role) => {
    expect(await register(role)).toEqual([]);
  });

  it.each(['manager', 'owner'])('the first host a %s registers does', async (role) => {
    expect(await register(role)).toEqual([expect.objectContaining({ defaultAgentHostId: 9 })]);
  });
});

describe('DELETE /:id', () => {
  it('regression: a removed host stops being chosen for provider calls at once', async () => {
    expect((await send(fakeDb([[{ apiKeyHash: 'h' }]]), '/5', 'DELETE')).status).toBe(204);
    expect(mocks.egress).toHaveBeenCalledWith(expect.anything(), 7);
  });

  it('a host this workspace does not have changes nothing', async () => {
    expect((await send(fakeDb([[]]), '/5', 'DELETE')).status).toBe(204);
    expect(mocks.egress).not.toHaveBeenCalled();
  });
});
