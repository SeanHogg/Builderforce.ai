import { Hono } from 'hono';
import { expect, it, vi } from 'vitest';
import type { HonoEnv } from '../../env';
import { errorHandler } from '../middleware/errorHandler';
import { createIdeAgentRoutes } from './ideAgentRoutes';

const ingest = vi.hoisted(() => vi.fn(async () => 1));
vi.mock('../../application/agent/agentKnowledge', () => ({ ingestAgentKnowledge: ingest }));
vi.mock('../../application/shared/dbHandle', () => ({
  requestDb: () => ({ select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ projectId: null }] }) }) }) }),
}));
vi.mock('../../application/project/projectOwnership', () => ({ projectInTenant: async () => false }));

it.each([['owner', 200], ['manager', 403], ['developer', 403]] as const)(
  'regression: a %s may replace account agent documents only with owner rights',
  async (role, expected) => {
    ingest.mockClear();
    const app = new Hono<HonoEnv>();
    app.use('*', async (c, next) => {
      c.set('tenantId', 41);
      c.set('userId', 'two');
      c.set('role', role as never);
      await next();
    });
    app.onError(errorHandler as never);
    app.route('/', createIdeAgentRoutes());
    const response = await app.request('/agents/acct-a/ingest', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'document' }),
    }, {});
    expect(response.status).toBe(expected);
    expect(ingest).toHaveBeenCalledTimes(expected === 200 ? 1 : 0);
  },
);
