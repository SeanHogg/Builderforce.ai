import { describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import type { HonoEnv } from '../../../env';
import { errorHandler } from '../../middleware/errorHandler';
import { ServiceUnavailableError } from '../../../domain/shared/errors';
import { DATABASE_UNAVAILABLE_CODE } from '../../../infrastructure/database/neonAvailability';
import { orRefusal, respondToAccessError, TenantAccessError } from './access';

/** The Worker bindings the error handler's CORS step reads (`c.env.CORS_ORIGINS`). */
const TEST_ENV = { CORS_ORIGINS: '*' } as unknown as HonoEnv['Bindings'];

/** A gateway-shaped route: `requireTenantAccess` is replaced by whatever `fail` throws. */
function appThrowing(fail: () => never) {
  const app = new Hono<HonoEnv>();
  app.onError(errorHandler);
  app.get('/', (c) => {
    try { fail(); } catch (thrown) { return respondToAccessError(c, thrown); }
    return c.text('ok');
  });
  return app;
}

describe('respondToAccessError', () => {
  it('regression: a database outage is a 503 database_unavailable, never a fake 401', async () => {
    const res = await appThrowing(() => {
      throw new ServiceUnavailableError('down', { code: DATABASE_UNAVAILABLE_CODE });
    }).request('/', undefined, TEST_ENV);
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ code: DATABASE_UNAVAILABLE_CODE });
  });

  it('regression: a plain Error wrapping the outage (drizzle-style cause) is still a 503', async () => {
    const res = await appThrowing(() => {
      throw new Error('Failed query: select 1', { cause: new ServiceUnavailableError('down', { code: DATABASE_UNAVAILABLE_CODE }) });
    }).request('/', undefined, TEST_ENV);
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ code: DATABASE_UNAVAILABLE_CODE });
  });

  it('a plain Error (bad/missing/expired credential) still answers 401', async () => {
    const res = await appThrowing(() => { throw new Error('Token expired'); }).request('/');
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'Token expired' });
  });

  it('a TenantAccessError keeps its own status and code', async () => {
    const res = await appThrowing(() => { throw new TenantAccessError(403, 'origin_not_authorized', 'nope'); }).request('/');
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'nope', code: 'origin_not_authorized' });
  });
});

describe('orRefusal', () => {
  const appRunning = (authenticate: () => Promise<unknown>) => {
    const app = new Hono<HonoEnv>();
    app.onError(errorHandler);
    app.get('/', async (c) => {
      const principal = await orRefusal(c, authenticate);
      if (principal instanceof Response) return principal;
      return c.json({ principal });
    });
    return app;
  };

  it('hands back the authenticated principal when the check passes', async () => {
    const res = await appRunning(async () => ({ tenantId: 4 })).request('/', undefined, TEST_ENV);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ principal: { tenantId: 4 } });
  });

  it('answers a rejected credential as respondToAccessError does (typed code, plain Error -> 401)', async () => {
    const typed = await appRunning(async () => { throw new TenantAccessError(403, 'workspace_not_member', 'no'); }).request('/', undefined, TEST_ENV);
    expect(typed.status).toBe(403);
    expect(await typed.json()).toEqual({ error: 'no', code: 'workspace_not_member' });
    const plain = await appRunning(async () => { throw new Error('Token expired'); }).request('/', undefined, TEST_ENV);
    expect(plain.status).toBe(401);
  });

  it('regression: a database outage stays a 503, never a fake 401', async () => {
    const res = await appRunning(async () => {
      throw new ServiceUnavailableError('down', { code: DATABASE_UNAVAILABLE_CODE });
    }).request('/', undefined, TEST_ENV);
    expect(res.status).toBe(503);
  });
});
