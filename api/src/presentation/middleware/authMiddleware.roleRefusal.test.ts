/**
 * A role refusal is recognisable by its CODE: `requireRole` answers 403 with
 * `{ error, code: 'role_required', details: { requiredRole } }`, so every client maps it to its
 * localized "Requires Developer role" sentence without reading the English text, and leaves
 * every other 403 alone.
 */
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import type { HonoEnv } from '../../env';
import { TenantRole } from '../../domain/shared/types';
import { ForbiddenError } from '../../domain/shared/errors';
import { requireRole } from './authMiddleware';
import { errorHandler } from './errorHandler';

/** The error handler adds CORS from `env.CORS_ORIGINS`; none is configured here. */
const ENV = {} as HonoEnv['Bindings'];

function appAs(role: string) {
  const app = new Hono<HonoEnv>();
  app.onError(errorHandler);
  app.use('*', async (c, next) => { c.set('role' as never, role as never); await next(); });
  app.post('/write', requireRole(TenantRole.DEVELOPER), (c) => c.json({ ok: true }));
  app.post('/manage', requireRole(TenantRole.MANAGER), (c) => c.json({ ok: true }));
  app.post('/other', () => { throw new ForbiddenError('Project belongs to another workspace'); });
  return app;
}

describe('requireRole refusal body', () => {
  it('regression: a viewer refused a Developer route gets the role code and the required role', async () => {
    const res = await appAs('viewer').request('/write', { method: 'POST' }, ENV);
    expect(res.status).toBe(403);
    const body = await res.json() as Record<string, unknown>;
    expect(body.code).toBe('role_required');
    expect(body.details).toEqual({ requiredRole: 'developer' });
    expect(body.error).toBe("Requires at least 'developer' role, caller has 'viewer'");
  });

  it('regression: a manager gate names manager as the required role', async () => {
    const res = await appAs('developer').request('/manage', { method: 'POST' }, ENV);
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ code: 'role_required', details: { requiredRole: 'manager' } });
  });

  it('regression: a role that meets the gate passes through', async () => {
    const res = await appAs('developer').request('/write', { method: 'POST' }, ENV);
    expect(res.status).toBe(200);
  });

  it('regression: any other 403 carries no role code', async () => {
    const res = await appAs('owner').request('/other', { method: 'POST' }, ENV);
    expect(res.status).toBe(403);
    const body = await res.json() as Record<string, unknown>;
    expect(body.code).toBeUndefined();
    expect(body.details).toBeUndefined();
  });
});
