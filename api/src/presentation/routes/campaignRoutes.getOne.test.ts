/**
 * `GET /campaigns/:id` — one campaign of the caller's own workspace, served from a short read-through cache that a person's
 * edit drops at once.
 */
import { describe, expect, it, vi } from 'vitest';
import type { MiddlewareHandler } from 'hono';
import type { HonoEnv } from '../../env';
import { fakeDb } from '../../../test/fakeDb';

const caller = vi.hoisted(() => ({ tenantId: 0 }));
vi.mock('../middleware/authMiddleware', async (importOriginal) => {
  const real = await importOriginal<typeof import('../middleware/authMiddleware')>();
  const fakeAuth: MiddlewareHandler<HonoEnv> = async (c, next) => {
    c.set('tenantId', caller.tenantId);
    c.set('userId', 'u1');
    c.set('role', 'manager' as never);
    await next();
  };
  return { ...real, authMiddleware: fakeAuth };
});

import { forgetCampaign, getCampaign } from '../../application/marketing/campaignEngine';
import { createGrowthRoutes } from './campaignRoutes';

const ask = (path: string, tenantId: number, rows: unknown[][]) => {
  caller.tenantId = tenantId;
  return createGrowthRoutes(fakeDb(rows as never) as never).request(path, {}, {} as never);
};

describe('GET /campaigns/:id', () => {
  it('returns the workspace’s campaign', async () => {
    const res = await ask('/campaigns/4', 7001, [[{ id: 4, name: 'Launch' }]]);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ campaign: { id: 4, name: 'Launch' } });
  });

  it('answers 404 for a campaign this workspace does not have, even when another workspace just read it', async () => {
    expect((await ask('/campaigns/5', 7002, [[{ id: 5 }]])).status).toBe(200);
    expect((await ask('/campaigns/5', 7003, [[]])).status).toBe(404);
  });

  it('refuses an id that is not a number', async () => {
    expect((await ask('/campaigns/abc', 7004, [])).status).toBe(400);
  });

  it('regression: an id the column cannot hold is a campaign that does not exist, and never reaches the database', async () => {
    caller.tenantId = 7007;
    for (const [method, path] of [['GET', ''], ['PATCH', ''], ['POST', '/send']] as const) {
      const db = fakeDb();
      const res = await createGrowthRoutes(db as never).request(`/campaigns/2147483648${path}`, { method }, {} as never);
      expect(res.status).toBe(404);
      expect(db.calls).toEqual([]);
    }
  });
});

describe('getCampaign', () => {
  const read = (rows: unknown[][]) => getCampaign(undefined, fakeDb(rows as never) as never, 7005, 6);

  it('serves a repeat read from the cache, and reads again once the campaign was changed', async () => {
    expect(await read([[{ id: 6, name: 'Before' }]])).toMatchObject({ name: 'Before' });
    expect(await read([[{ id: 6, name: 'After' }]])).toMatchObject({ name: 'Before' });
    await forgetCampaign(undefined, 7005, 6);
    expect(await read([[{ id: 6, name: 'After' }]])).toMatchObject({ name: 'After' });
  });

  it('does not remember that a campaign was missing', async () => {
    const readMissing = (rows: unknown[][]) => getCampaign(undefined, fakeDb(rows as never) as never, 7006, 6);
    expect(await readMissing([[]])).toBeNull();
    expect(await readMissing([[{ id: 6 }]])).toEqual({ id: 6 });
  });
});
