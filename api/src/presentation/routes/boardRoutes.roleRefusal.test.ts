/**
 * The board's manager-only writes answer a role refusal a client can recognise by its code:
 * `code: 'role_required'` + `details.requiredRole`, beside the sentence each has always sent
 * (OWN-G019). Both refusals fire before any query, so the db is untouchable.
 *
 * Auth is the REAL middleware, skipped through the documented emulation context (as in
 * `kanbanRoutes.gate.test.ts`), with tenant and role stamped on the request.
 */
import { describe, expect, it } from 'vitest';
import { Hono } from 'hono';
import type { HonoEnv } from '../../env';
import type { Db } from '../../infrastructure/database/connection';
import { TenantRole } from '../../domain/shared/types';
import { errorHandler } from '../middleware/errorHandler';
import { createBoardRoutes } from './boardRoutes';

const untouchableDb = new Proxy({}, {
  get(_target, prop) {
    throw new Error(`db.${String(prop)} was reached before the role gate`);
  },
}) as unknown as Db;

function app(): Hono<HonoEnv> {
  const root = new Hono<HonoEnv>();
  root.onError(errorHandler);
  root.use('*', async (c, next) => {
    c.set('isEmulation', true);
    c.set('tenantId', 5);
    c.set('userId', 'user-1');
    c.set('role', TenantRole.DEVELOPER);
    await next();
  });
  root.route('/api/boards', createBoardRoutes(untouchableDb));
  return root;
}

const json = (method: string, body: unknown) => ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

describe('board manager-only writes — role refusal body', () => {
  it('regression: a developer adding a lane requirement gets the old sentence plus code role_required naming manager', async () => {
    const res = await app().request('/api/boards/b1/swimlanes/l1/requirements', json('POST', { kind: 'role', ref: 'qa' }), {});
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      error: 'manager role required',
      code: 'role_required',
      details: { requiredRole: 'manager' },
    });
  });

  it('regression: a developer changing the approval requirement gets code role_required naming manager', async () => {
    const res = await app().request('/api/boards/b1', json('PATCH', { requireExecutionApproval: true }), {});
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      error: 'Only a manager can change the approval requirement for this board',
      code: 'role_required',
      details: { requiredRole: 'manager' },
    });
  });
});
