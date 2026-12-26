/** Project memory is sent only to the online hosts the caller may use, and sending it needs the Developer role. */
import { beforeEach, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import type { BrainService } from '../../application/brain/BrainService';
import type { HonoEnv } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { errorHandler } from '../middleware/errorHandler';

const allowed = vi.hoisted(() => vi.fn(async (..._args: unknown[]) => [3, 4]));
vi.mock('../../application/llm/egressHosts', async (original) => ({
  ...(await original<typeof import('../../application/llm/egressHosts')>()), hostIdsAllowedFor: allowed,
}));
vi.setConfig({ hookTimeout: 120_000, testTimeout: 120_000 });

import { createBrainRoutes } from './brainRoutes';

const sent: string[] = [];
const relay = { idFromName: (name: string) => name, get: (name: string) => ({ fetch: async () => { sent.push(name); return new Response('{}'); } }) };
const db = { select: () => { throw new Error('the hosts come from hostIdsAllowedFor'); } } as unknown as Db;
const service = { getProjectMemory: async () => ({ consolidatedSummary: 'memory' }) } as unknown as BrainService;

function sync(role: string) {
  const app = new Hono<HonoEnv>();
  app.onError(errorHandler);
  app.use('*', async (c, next) => {
    c.set('isEmulation', true);
    c.set('tenantId', 7);
    c.set('userId', 'u1');
    c.set('role', role as never);
    await next();
  });
  app.route('/', createBrainRoutes(service, db));
  return app.request('/projects/12/memory-sync', { method: 'POST' }, { AGENT_HOST_RELAY: relay } as never);
}

beforeEach(() => { sent.length = 0; allowed.mockClear(); });

it.each(['viewer', 'contributor'])('regression: a %s is refused and nothing is sent', async (role) => {
  const res = await sync(role);
  expect(res.status).toBe(403);
  expect(await res.json()).toMatchObject({ code: 'role_required', details: { requiredRole: 'developer' } });
  expect(sent).toEqual([]);
});

it('regression: it is sent to the hosts the caller may use, and to no other', async () => {
  const res = await sync('developer');
  expect(await res.json()).toEqual({ ok: true, dispatched: 2, total: 2 });
  expect(allowed).toHaveBeenCalledWith(db, 7, 'u1');
  expect(sent).toEqual(['3', '4']);
});
