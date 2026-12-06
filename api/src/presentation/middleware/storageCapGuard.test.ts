import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';
import { PlanLimitError, storageCapReachedError } from '../../domain/tenant/planLimitError';
import { errorResponseBody } from './errorResponse';

const { assertAvailable, resolveCaller } = vi.hoisted(() => ({ assertAvailable: vi.fn(), resolveCaller: vi.fn() }));
vi.mock('../../application/storage/tenantStorageCap', () => ({ assertTenantStorageAvailable: assertAvailable }));
vi.mock('./callerTenant', () => ({ resolveCallerTenant: resolveCaller }));

import { mountStorageCapGuard } from './storageCapGuard';
import { isStorageCapWriter, STORAGE_CAP_WRITERS } from './storageCapWriters';

function app() {
  const instance = new Hono();
  // The global error handler's job, reduced to the part under test: PlanLimitError -> 402 body.
  instance.onError((error, c) => {
    const { status, body } = errorResponseBody(error);
    return c.json(body, status as 402);
  });
  mountStorageCapGuard(instance as never, {} as never);
  instance.all('*', (c) => c.json({ ok: true }));
  return instance;
}

beforeEach(() => {
  assertAvailable.mockReset();
  assertAvailable.mockResolvedValue(undefined);
  resolveCaller.mockReset();
  resolveCaller.mockResolvedValue({ tenantId: 12, agentHostId: null });
});

describe('STORAGE_CAP_WRITERS', () => {
  it('matches the listed writers, with :params and a trailing slash', () => {
    expect(isStorageCapWriter('POST', '/api/assets')).toBe(true);
    expect(isStorageCapWriter('POST', '/api/assets/')).toBe(true);
    expect(isStorageCapWriter('PUT', '/api/creation-sessions/abc-123/graph')).toBe(true);
    expect(isStorageCapWriter('POST', '/api/creation-sessions/abc/templates/t1/apply')).toBe(true);
    expect(isStorageCapWriter('POST', '/api/projects/9/media')).toBe(true);
  });

  it('never lists a read, a delete, billing or auth', () => {
    expect(isStorageCapWriter('GET', '/api/creation-sessions/abc/graph')).toBe(false);
    expect(isStorageCapWriter('DELETE', '/api/creation-sessions/abc')).toBe(false);
    expect(isStorageCapWriter('DELETE', '/api/brain/chats/4')).toBe(false);
    expect(isStorageCapWriter('POST', '/api/billing/checkout')).toBe(false);
    expect(isStorageCapWriter('POST', '/api/auth/web/login')).toBe(false);
    for (const writer of STORAGE_CAP_WRITERS) {
      expect(writer.path).not.toMatch(/billing|auth|members/);
    }
  });
});

describe('storageCapGuard', () => {
  it('regression: storage cap blocks capped writers at 100% (402 storage_cap_reached through the middleware)', async () => {
    assertAvailable.mockRejectedValue(storageCapReachedError({ usedBytes: 50, capBytes: 50, plan: 'free' }));
    const res = await app().request('/api/assets', { method: 'POST' });
    expect(res.status).toBe(402);
    expect(await res.json()).toMatchObject({ code: 'storage_cap_reached', usedBytes: 50, capBytes: 50, plan: 'free' });
    expect(assertAvailable).toHaveBeenCalledWith(expect.anything(), 12, expect.any(Object));
  });

  it('regression: reads and deletes are allowed at the cap (the guard is never consulted)', async () => {
    assertAvailable.mockRejectedValue(storageCapReachedError({ usedBytes: 50, capBytes: 50, plan: 'free' }));
    const instance = app();
    expect((await instance.request('/api/creation-sessions/abc/graph')).status).toBe(200);
    expect((await instance.request('/api/creation-sessions/abc', { method: 'DELETE' })).status).toBe(200);
    expect((await instance.request('/api/brain/chats/3', { method: 'DELETE' })).status).toBe(200);
    expect(assertAvailable).not.toHaveBeenCalled();
    expect(resolveCaller).not.toHaveBeenCalled();
  });

  it('lets an unlisted write through without resolving a tenant', async () => {
    expect((await app().request('/api/billing/checkout', { method: 'POST' })).status).toBe(200);
    expect(resolveCaller).not.toHaveBeenCalled();
  });

  it('passes a request with no resolvable caller to the route, whose own auth answers 401', async () => {
    resolveCaller.mockResolvedValue(null);
    expect((await app().request('/api/assets', { method: 'POST' })).status).toBe(200);
    expect(assertAvailable).not.toHaveBeenCalled();
  });

  it('allows a listed write while under the cap', async () => {
    expect((await app().request('/api/creation-sessions/abc/commands', { method: 'POST' })).status).toBe(200);
    expect(assertAvailable).toHaveBeenCalledTimes(1);
  });

  it('refuses with a typed PlanLimitError', async () => {
    assertAvailable.mockRejectedValue(storageCapReachedError({ usedBytes: 1, capBytes: 1, plan: 'pro' }));
    await expect(assertAvailable()).rejects.toBeInstanceOf(PlanLimitError);
  });
});
