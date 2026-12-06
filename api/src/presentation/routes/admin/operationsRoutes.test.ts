/**
 * /api/admin/operations — auth, the `confirm_required` guard, the switch and the margin read.
 * The superadmin gate and the application port are stubbed: this file proves the HTTP translation,
 * and that nothing is reachable without the gate.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const port = vi.hoisted(() => ({
  buildOperationsOverview: vi.fn(),
  setOperationEnabled: vi.fn(),
  runOperationAsAdmin: vi.fn(),
  loadMarginOverview: vi.fn(),
  writeAdminAudit: vi.fn(),
}));

vi.mock('../../middleware/superAdminMiddleware', () => ({
  superAdminMiddleware: async (c: any, next: any) => {
    if (!c.req.header('Authorization')) return c.json({ error: 'unauthorized' }, 401);
    c.set('userId', 'sa-1');
    c.set('db', {});
    await next();
  },
}));
vi.mock('../../../application/operations/operationsAdmin', () => ({
  buildOperationsOverview: port.buildOperationsOverview,
  setOperationEnabled: port.setOperationEnabled,
  runOperationAsAdmin: port.runOperationAsAdmin,
}));
vi.mock('../../../application/operations/marginOverview', () => ({ loadMarginOverview: port.loadMarginOverview }));
vi.mock('../../../infrastructure/audit/adminAudit', () => ({ writeAdminAudit: port.writeAdminAudit }));

import { createOperationsRoutes } from './operationsRoutes';

const AUTH = { Authorization: 'Bearer token' };

function send(path: string, method = 'GET', body?: unknown, headers: Record<string, string> = AUTH) {
  return createOperationsRoutes().request(
    path,
    { method, headers: { 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) },
    {} as never,
    { waitUntil: () => {}, passThroughOnException: () => {} } as never,
  );
}

const RAN = { key: 'retention', ok: true, summary: null, startedAt: 'a', finishedAt: 'b', durationMs: 1 };

beforeEach(() => {
  Object.values(port).forEach((fn) => fn.mockReset());
  port.writeAdminAudit.mockResolvedValue(undefined);
});

describe('auth', () => {
  it.each([
    ['GET', '/'],
    ['GET', '/margin'],
    ['PATCH', '/retention'],
    ['POST', '/retention/run'],
  ])('%s %s is refused without the superadmin gate', async (method, path) => {
    const res = await send(path, method, {}, {});
    expect(res.status).toBe(401);
    expect(port.buildOperationsOverview).not.toHaveBeenCalled();
    expect(port.setOperationEnabled).not.toHaveBeenCalled();
    expect(port.runOperationAsAdmin).not.toHaveBeenCalled();
    expect(port.loadMarginOverview).not.toHaveBeenCalled();
  });
});

describe('GET /', () => {
  it('returns the overview', async () => {
    port.buildOperationsOverview.mockResolvedValue({ indicators: {}, groups: [] });
    const res = await send('/');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ indicators: {}, groups: [] });
  });
});

describe('GET /margin', () => {
  it('returns the margin overview (not captured by /:key)', async () => {
    port.loadMarginOverview.mockResolvedValue({ month: '2026-12', plans: [] });
    const res = await send('/margin');
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ month: '2026-12' });
  });
});

describe('POST /:key/run', () => {
  it('regression: a dispatching operation answers 409 confirm_required and runs nothing', async () => {
    port.runOperationAsAdmin.mockResolvedValue({ kind: 'confirm_required' });
    const res = await send('/auto-exec/run', 'POST', {});
    expect(res.status).toBe(409);
    expect((await res.json() as { error: string }).error).toBe('confirm_required');
    expect(port.writeAdminAudit).not.toHaveBeenCalled();
  });

  it('forwards confirm and trigger, audits, and returns the result', async () => {
    port.runOperationAsAdmin.mockResolvedValue({ kind: 'ran', result: RAN });
    const res = await send('/auto-exec/run', 'POST', { confirm: true, trigger: 'group' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(RAN);
    expect(port.runOperationAsAdmin.mock.calls[0]![2]).toBe('auto-exec');
    expect(port.runOperationAsAdmin.mock.calls[0]![3]).toMatchObject({ confirm: true, trigger: 'group', actorUserId: 'sa-1' });
    expect(port.writeAdminAudit).toHaveBeenCalledTimes(1);
    expect(port.writeAdminAudit.mock.calls[0]![1]).toBe('OPERATION_RUN');
  });

  it('404s an unknown key', async () => {
    port.runOperationAsAdmin.mockResolvedValue({ kind: 'unknown' });
    expect((await send('/nope/run', 'POST', {})).status).toBe(404);
  });
});

describe('PATCH /:key', () => {
  it('rejects a non-boolean enabled', async () => {
    const res = await send('/retention', 'PATCH', { enabled: 'yes' });
    expect(res.status).toBe(400);
    expect(port.setOperationEnabled).not.toHaveBeenCalled();
  });

  it('flips the switch, audits and returns the view', async () => {
    port.setOperationEnabled.mockResolvedValue({ key: 'retention', enabled: false });
    const res = await send('/retention', 'PATCH', { enabled: false });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ key: 'retention', enabled: false });
    expect(port.writeAdminAudit.mock.calls[0]![1]).toBe('OPERATION_CONTROL_CHANGED');
  });

  it('404s an unknown key and 503s when the switch cannot be persisted', async () => {
    port.setOperationEnabled.mockResolvedValueOnce(null);
    expect((await send('/nope', 'PATCH', { enabled: true })).status).toBe(404);
    port.setOperationEnabled.mockRejectedValueOnce(new Error('AUTH_CACHE_KV is not bound'));
    expect((await send('/retention', 'PATCH', { enabled: true })).status).toBe(503);
  });
});
