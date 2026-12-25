import { describe, expect, it, vi } from 'vitest';

/**
 * Authorization coverage for autonomous-run dispatch + approvals.
 *
 * Two holes are asserted closed here:
 *   • runtimeRoutes had ZERO role gating — any authenticated member (including a
 *     read-only VIEWER) could start / cancel / steer a billable run.
 *   • PATCH /api/approvals/:id had no MANAGER check, so any member could clear an
 *     execution-approval gate and thereby trigger a billable autonomous run.
 *
 * The REAL `requireRole` / `isManager` run here — only `authMiddleware` is faked,
 * so each test can pick the caller's role.
 */

// The role the faked authMiddleware injects; each test sets it before requesting.
let callerRole = 'developer';

vi.mock('../middleware/authMiddleware', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../middleware/authMiddleware')>();
  return {
    ...actual,
    authMiddleware: async (c: any, next: any) => {
      c.set('userId', 'user-abc');
      c.set('tenantId', 7);
      c.set('role', callerRole);
      await next();
    },
  };
});

import { createRuntimeRoutes } from './runtimeRoutes';
import { createApprovalRoutes } from './approvalRoutes';
import { errorHandler } from '../middleware/errorHandler';

const json = (method: string, body: unknown) => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

/** Request a router with an empty Bindings env + a no-op executionCtx, the way
 *  the Worker supplies them in production. */
const req = (app: any, path: string, init?: RequestInit): Promise<Response> =>
  app.request(path, init, {}, { waitUntil: () => {}, passThroughOnException: () => {} });

// ---------------------------------------------------------------------------
// runtimeRoutes
// ---------------------------------------------------------------------------

/** Runtime router with the production error handler attached, so a thrown
 *  ForbiddenError maps to 403 exactly as it does behind index.ts's app.onError. */
function runtimeApp() {
  const runtimeService = {
    submit: vi.fn(async () => ({ id: 1, status: 'pending', toPlain: () => ({ id: 1 }) })),
    getExecution: vi.fn(async () => ({ toPlain: () => ({ id: 1, tenantId: 7, status: 'running' }) })),
    cancel: vi.fn(async () => ({ id: 1, status: 'cancelled', toPlain: () => ({ id: 1, status: 'cancelled' }) })),
    listByTenant: vi.fn(async () => []),
    update: vi.fn(async () => ({ id: 1, status: 'running', toPlain: () => ({ id: 1, status: 'running' }) })),
  };
  // Reached only if a gate lets the request through; every gated test asserts on
  // the 403 instead, and the DEVELOPER-allowed cases use routes that stop before
  // touching the db (or short-circuit on an empty task lookup → 404).
  const db = {
    select: () => ({ from: () => ({ innerJoin: () => ({ where: () => Promise.resolve([]) }) }) }),
    insert: () => ({ values: () => Promise.resolve(undefined) }),
    update: () => ({ set: () => ({ where: () => Promise.resolve(undefined) }) }),
  };
  const app = createRuntimeRoutes(runtimeService as never, db as never);
  app.onError(errorHandler as never);
  return { app, runtimeService };
}

const RUN_MUTATIONS: Array<[string, RequestInit]> = [
  ['/sessions',               json('POST', {})],
  ['/tasks/submit',           json('POST', { taskId: 1 })],
  ['/tasks/1/cancel',         { method: 'POST' }],
  ['/executions',             json('POST', { taskId: 1 })],
  ['/executions/1/telemetry', json('POST', {})],
  ['/executions/1/cancel',    { method: 'POST' }],
  ['/executions/1/messages',  json('POST', { text: 'go' })],
  ['/executions/1/state',     json('PATCH', { status: 'running' })],
  ['/tasks/1/broadcast',      json('POST', {})],
];

describe('runtimeRoutes — run dispatch is role-gated', () => {
  it.each(RUN_MUTATIONS)('refuses a VIEWER on %s', async (path, init) => {
    callerRole = 'viewer';
    const { app, runtimeService } = runtimeApp();
    const res = await req(app, path, init);
    expect(res.status).toBe(403);
    expect(runtimeService.submit).not.toHaveBeenCalled();
    expect(runtimeService.cancel).not.toHaveBeenCalled();
  });

  it.each(RUN_MUTATIONS)('lets a DEVELOPER through on %s', async (path, init) => {
    callerRole = 'developer';
    const { app } = runtimeApp();
    const res = await req(app, path, init);
    expect(res.status).not.toBe(403);
  });

  it('lets a MANAGER through on POST /executions', async () => {
    callerRole = 'manager';
    const { app } = runtimeApp();
    const res = await req(app, '/executions', json('POST', { taskId: 1 }));
    expect(res.status).not.toBe(403);
  });

  it('keeps reads open to a VIEWER', async () => {
    callerRole = 'viewer';
    const { app } = runtimeApp();
    const res = await req(app, '/executions');
    expect(res.status).toBe(200);
  });
});

// ---------------------------------------------------------------------------
// approvalRoutes
// ---------------------------------------------------------------------------

const PENDING_APPROVAL = {
  id: 'appr-1',
  tenantId: 7,
  kind: 'approval',
  status: 'pending',
  actionType: 'task.execution',
  description: 'Approve execution of task #42',
  metadata: null,
  executionId: null,
  agentHostId: null,
  requestedBy: 'user-abc',
};

/**
 * Approving/rejecting now ALSO resolves the caller's effective permission set
 * (role defaults → role overrides → module grants → per-user grants/revocations),
 * so the stub has to answer three extra reads:
 *
 *   - `role_permission_overrides`   → none, so the role defaults stand;
 *   - `tenant_member_modules` join  → none (this is the `innerJoin` shape);
 *   - `user_permission_overrides`   → none, so nothing is granted or revoked.
 *
 * With all three empty a MANAGER holds `approval:approve` by default, which is
 * what these tests are about — the point is that the gate now READS them at all.
 */
function approvalApp() {
  const updated = vi.fn();
  const db = {
    select: () => ({
      from: () => ({
        where: () => Promise.resolve([PENDING_APPROVAL]),
        // The module-grant lookup joins platform_modules; no grants in these tests.
        innerJoin: () => ({ where: () => Promise.resolve([]) }),
      }),
    }),
    // The decide claims the row with `UPDATE … RETURNING`; one returned row = this decide won.
    update: () => ({ set: (v: unknown) => { updated(v); return { where: () => ({ returning: () => Promise.resolve([{ id: PENDING_APPROVAL.id }]) }) }; } }),
    insert: () => ({ values: () => Promise.resolve(undefined) }),
  };
  const app = createApprovalRoutes(db as never, {} as never);
  app.onError(errorHandler as never);
  return { app, updated };
}

describe('approvalRoutes — resolving an approval is MANAGER-gated', () => {
  it('refuses a VIEWER outright', async () => {
    callerRole = 'viewer';
    const { app, updated } = approvalApp();
    const res = await req(app, '/appr-1', json('PATCH', { status: 'approved' }));
    expect(res.status).toBe(403);
    expect(updated).not.toHaveBeenCalled();
  });

  it('refuses a DEVELOPER member approving (it would start a billable run)', async () => {
    callerRole = 'developer';
    const { app, updated } = approvalApp();
    const res = await req(app, '/appr-1', json('PATCH', { status: 'approved' }));
    expect(res.status).toBe(403);
    expect(updated).not.toHaveBeenCalled();
  });

  it('refuses a DEVELOPER member rejecting', async () => {
    callerRole = 'developer';
    const { app } = approvalApp();
    const res = await req(app, '/appr-1', json('PATCH', { status: 'rejected' }));
    expect(res.status).toBe(403);
  });

  it('allows a MANAGER to approve', async () => {
    callerRole = 'manager';
    const { app, updated } = approvalApp();
    const res = await req(app, '/appr-1', json('PATCH', { status: 'approved' }));
    expect(res.status).toBe(200);
    expect(updated).toHaveBeenCalledWith(expect.objectContaining({ status: 'approved' }));
  });
});

describe('approvalRoutes — creation is authenticated + role-gated', () => {
  it('refuses a VIEWER creating a request', async () => {
    callerRole = 'viewer';
    const { app } = approvalApp();
    const res = await req(app, '/', json('POST', { actionType: 'deploy', description: 'ship it' }));
    expect(res.status).toBe(403);
  });

  it('refuses a client-forged task.execution gate even from a MANAGER', async () => {
    callerRole = 'manager';
    const { app } = approvalApp();
    const res = await req(app, '/', json('POST', { actionType: 'task.execution', description: 'run #42' }));
    expect(res.status).toBe(400);
  });

  /**
   * The bulk-mutate escalate ENDPOINT is gone — expiry now runs as the
   * runApprovalExpirySweep operation. Pin its absence: re-adding a public route that expires
   * every tenant's approvals would reintroduce the unauthenticated hole that the
   * unset-CRON_SECRET bug created. It must not resolve as a route at all.
   */
  it('no longer exposes /escalate as a public bulk-mutate endpoint', async () => {
    const { app } = approvalApp();
    const res = await req(app, '/escalate');
    // The path now falls through to GET /:id and is read as an approval id — a
    // harmless tenant-scoped lookup. What must never come back is the old
    // handler's `{ escalated }` shape: that endpoint expired EVERY tenant's
    // pending approvals and was unauthenticated whenever CRON_SECRET was unset.
    // Expiry lives in the runApprovalExpirySweep operation now.
    const body = await res.json().catch(() => ({}));
    expect(body).not.toHaveProperty('escalated');
  });
});

describe('approvalRoutes — role refusals carry the role code', () => {
  it('regression: a VIEWER raising a request gets code role_required naming developer', async () => {
    callerRole = 'viewer';
    const { app } = approvalApp();
    const res = await req(app, '/', json('POST', { actionType: 'deploy', description: 'ship it' }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      error: "Requires at least 'developer' role to raise an approval request",
      code: 'role_required',
      details: { requiredRole: 'developer' },
    });
  });

  it('regression: a DEVELOPER approving gets code role_required naming manager', async () => {
    callerRole = 'developer';
    const { app } = approvalApp();
    const res = await req(app, '/appr-1', json('PATCH', { status: 'approved' }));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({
      error: "Requires at least 'manager' role to approve or reject a request",
      code: 'role_required',
      details: { requiredRole: 'manager' },
    });
  });
});
