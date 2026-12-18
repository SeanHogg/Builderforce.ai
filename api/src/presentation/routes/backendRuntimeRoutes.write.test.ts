import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ write: vi.fn(), writerArgs: [] as unknown[] }));

vi.mock('./llm/access', () => ({
  accessOrRefusal: vi.fn(async (c: { req: { header(n: string): string | undefined }; json(b: unknown, s: number): Response }) =>
    (c.req.header('authorization') === 'Bearer bfk_ok' ? { tenantId: 3 } : c.json({ error: 'unauthorized' }, 401))),
}));
vi.mock('../../application/backend', () => ({
  findProjectForTenant: vi.fn(async (_db: unknown, tenantId: number, id: number) => (tenantId === 3 && id === 7 ? { id: 7, name: 'Shop' } : null)),
}));
vi.mock('../../application/backend/siteCollectionWriter', () => ({
  siteCollectionWriter: vi.fn((...args: unknown[]) => { h.writerArgs = args; return h.write; }),
}));
vi.mock('../../application/ide/siteData', () => ({ listSiteRecordsForHandler: vi.fn(), MAX_PAYLOAD_BYTES: 16 * 1024 }));

import { createBackendRuntimeRoutes } from './backendRuntimeRoutes';

/** The mocked submit cap plus the `{ "record": … }` envelope the route allows for. */
const MAX_WRITE_BODY_BYTES = 16 * 1024 + 1024;

const post = (path: string, body: unknown, key = 'bfk_ok') =>
  createBackendRuntimeRoutes({} as never).request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
  }, {} as never);

beforeEach(() => {
  h.write.mockReset();
  h.writerArgs = [];
});

describe('POST /projects/:projectId/collections/:name (self-hosted dataWrite)', () => {
  it('regression: writes through the platform dataWrite port, scoped to the caller’s project', async () => {
    h.write.mockResolvedValue({ ok: true, id: 12 });
    const res = await post('/projects/7/collections/srv-todos', { record: { title: 'Milk' } });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true, id: 12 });
    expect(h.writerArgs.slice(2)).toEqual([3, 7]);
    expect(h.write).toHaveBeenCalledWith({ collection: 'srv-todos', record: { title: 'Milk' } });
  });

  it('regression: the port’s refusal status is passed through (429 daily cap)', async () => {
    h.write.mockResolvedValue({ ok: false, status: 429, error: 'This form has reached its limit for today.' });
    const res = await post('/projects/7/collections/srv-todos', { record: {} });
    expect(res.status).toBe(429);
  });

  it('refuses another tenant’s project (404), a bad key (401) and a non-object record (400)', async () => {
    expect((await post('/projects/8/collections/srv-todos', { record: {} })).status).toBe(404);
    expect((await post('/projects/7/collections/srv-todos', { record: {} }, 'nope')).status).toBe(401);
    expect((await post('/projects/7/collections/srv-todos', { record: 'text' })).status).toBe(400);
    expect(h.write).not.toHaveBeenCalled();
  });

  it('regression: a body over the submit cap is refused (413) before it is read', async () => {
    const big = await post('/projects/7/collections/srv-todos', { record: { note: 'x'.repeat(MAX_WRITE_BODY_BYTES) } });
    expect(big.status).toBe(413);
    // A declared content-length over the cap is refused on the header alone.
    const declared = await createBackendRuntimeRoutes({} as never).request('/projects/7/collections/srv-todos', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer bfk_ok', 'content-length': String(MAX_WRITE_BODY_BYTES + 1) },
      body: JSON.stringify({ record: {} }),
    }, {} as never);
    expect(declared.status).toBe(413);
    expect(h.write).not.toHaveBeenCalled();
  });
});
