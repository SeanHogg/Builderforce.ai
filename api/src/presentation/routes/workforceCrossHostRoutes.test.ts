import { beforeEach, describe, expect, it, vi } from 'vitest';

// The real middleware answers 401 without a session; this stand-in keys that on the Authorization header and takes the tenant role from `x-role`.
// `requireRole` stays the real one: the role gates under test are the production ones.
vi.mock('../middleware/authMiddleware', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../middleware/authMiddleware')>()),
  authMiddleware: async (c: { req: { header(name: string): string | undefined }; json(body: unknown, status: number): Response; set(k: string, v: unknown): void }, next: () => Promise<void>) => {
    if (!c.req.header('authorization')) return c.json({ error: 'unauthorized' }, 401);
    c.set('tenantId', 7);
    c.set('role', c.req.header('x-role') ?? 'developer');
    await next();
  },
}));

import { Hono } from 'hono';
import { errorHandler } from '../middleware/errorHandler';
import { createWorkforceCrossHostRoutes } from './workforceCrossHostRoutes';

const state = { loadCheckpoint: vi.fn(), saveCheckpoint: vi.fn(), postInbox: vi.fn(), readInbox: vi.fn(), advanceCursor: vi.fn() };
const app = new Hono().route('/', createWorkforceCrossHostRoutes(() => state as never) as never);
app.onError(errorHandler as never);
const Q = '?applicationId=app&environment=preview';
const call = (path: string, init: RequestInit = {}, headers: Record<string, string> = { authorization: 'Bearer t' }) =>
  app.request(path, { ...init, headers: { 'content-type': 'application/json', ...headers, ...(init.headers as Record<string, string> | undefined) } }, {} as never);
const send = (method: string, path: string, body: unknown, headers?: Record<string, string>) => call(path, { method, body: JSON.stringify(body) }, headers);
const viewer = { authorization: 'Bearer t', 'x-role': 'viewer' };
const save = { expectedGeneration: null, snapshotVersion: 1, snapshot: { a: 1 }, ownerHost: 'dev-a/c1', saveId: 'n-1' };
const post = { applicationId: 'app', environment: 'preview', deliveryId: 'e-1', fromAgent: 'writer', event: 'x', summary: 's', originHost: 'dev-a' };
const cursor = { applicationId: 'app', environment: 'preview', agentId: 'editor', seq: 3, ownerHost: 'dev-a/c1' };
const READ = `/inbox${Q}&agentIds=editor,qa&ownerHost=dev-a/c1`;

beforeEach(() => {
  for (const fn of Object.values(state)) fn.mockReset();
  state.loadCheckpoint.mockResolvedValue({ generation: 2, snapshotVersion: 1, snapshot: {}, savedAt: 't' });
  state.saveCheckpoint.mockResolvedValue({ ok: true, generation: 1 });
  state.postInbox.mockResolvedValue({ seq: 4, duplicate: false });
  state.readInbox.mockResolvedValue({ ok: true, batches: [] });
  state.advanceCursor.mockResolvedValue({ ok: true, seq: 3 });
});

describe('/api/workforce/checkpoint and /inbox', () => {
  it('regression: every route is 401 without a session, and the port is never touched', async () => {
    const anon = {};
    expect((await call(`/checkpoint${Q}`, {}, anon)).status).toBe(401);
    expect((await send('PUT', `/checkpoint${Q}`, save, anon)).status).toBe(401);
    expect((await send('POST', '/inbox', post, anon)).status).toBe(401);
    expect((await call(READ, {}, anon)).status).toBe(401);
    expect((await send('PUT', '/inbox/cursor', cursor, anon)).status).toBe(401);
    for (const fn of Object.values(state)) expect(fn).not.toHaveBeenCalled();
  });

  it('regression: a viewer may read but gets 403 on every write, and the port is never written', async () => {
    expect((await call(`/checkpoint${Q}`, {}, viewer)).status).toBe(200);
    expect((await call(READ, {}, viewer)).status).toBe(200);
    expect((await send('PUT', `/checkpoint${Q}`, save, viewer)).status).toBe(403);
    expect((await send('POST', '/inbox', post, viewer)).status).toBe(403);
    expect((await send('PUT', '/inbox/cursor', cursor, viewer)).status).toBe(403);
    for (const fn of [state.saveCheckpoint, state.postInbox, state.advanceCursor]) expect(fn).not.toHaveBeenCalled();
  });

  it('loads the checkpoint for the authenticated tenant, 404 when there is none', async () => {
    const res = await call(`/checkpoint${Q}`);
    expect(res.status).toBe(200);
    expect(state.loadCheckpoint).toHaveBeenCalledWith({ tenantId: 7, applicationId: 'app', environment: 'preview' });
    state.loadCheckpoint.mockResolvedValue(null);
    expect((await call(`/checkpoint${Q}`)).status).toBe(404);
  });

  it('saves a checkpoint and answers the new generation', async () => {
    const res = await send('PUT', `/checkpoint${Q}`, save);
    expect(await res.json()).toEqual({ generation: 1 });
    expect(state.saveCheckpoint).toHaveBeenCalledWith({ tenantId: 7, applicationId: 'app', environment: 'preview' }, save);
  });

  it('regression: a lost generation race is 409 carrying the current generation, owner and last save nonce', async () => {
    state.saveCheckpoint.mockResolvedValue({ ok: false, conflict: { generation: 5, ownerHost: 'dev-b/c2', lastSaveId: 'theirs' } });
    const res = await send('PUT', `/checkpoint${Q}`, { ...save, expectedGeneration: 2 });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ generation: 5, ownerHost: 'dev-b/c2', lastSaveId: 'theirs' });
  });

  it('regression: a bad body is 400 and nothing is saved', async () => {
    expect((await send('PUT', `/checkpoint${Q}`, { ...save, snapshot: 'nope' })).status).toBe(400);
    expect((await send('PUT', `/checkpoint${Q}`, { ...save, saveId: undefined })).status).toBe(400);
    expect((await send('PUT', '/checkpoint', save)).status).toBe(400);
    expect(state.saveCheckpoint).not.toHaveBeenCalled();
  });

  it('regression: a body over the limit is 413 before it is read (checkpoint and inbox post)', async () => {
    const big = { 'content-length': String(3 * 1024 * 1024), authorization: 'Bearer t' };
    expect((await send('PUT', `/checkpoint${Q}`, save, big)).status).toBe(413);
    expect((await send('POST', '/inbox', post, { ...big, 'content-length': String(1024 * 1024) })).status).toBe(413);
    expect(state.saveCheckpoint).not.toHaveBeenCalled();
    expect(state.postInbox).not.toHaveBeenCalled();
  });

  it('posts a message (201), and a duplicate delivery is 200', async () => {
    expect((await send('POST', '/inbox', post)).status).toBe(201);
    state.postInbox.mockResolvedValue({ seq: 4, duplicate: true });
    expect((await send('POST', '/inbox', post)).status).toBe(200);
    expect((await send('POST', '/inbox', { ...post, deliveryId: '' })).status).toBe(400);
  });

  it('reads every listener in one call for the named owner, and advances a cursor', async () => {
    await call(`${READ}&limit=9`);
    expect(state.readInbox).toHaveBeenCalledWith({ tenantId: 7, applicationId: 'app', environment: 'preview' }, { agentIds: ['editor', 'qa'], limit: 9, ownerHost: 'dev-a/c1' });
    expect((await call(`/inbox${Q}&agentIds=editor`)).status).toBe(400);
    const res = await send('PUT', '/inbox/cursor', cursor);
    expect(await res.json()).toEqual({ seq: 3 });
    expect(state.advanceCursor).toHaveBeenCalledWith({ tenantId: 7, applicationId: 'app', environment: 'preview' }, 'editor', 3, 'dev-a/c1');
    expect((await send('PUT', '/inbox/cursor', { ...cursor, seq: -1 })).status).toBe(400);
  });

  it('regression: a read or cursor advance by a host that does not own the checkpoint is 409 naming the owner', async () => {
    state.readInbox.mockResolvedValue({ ok: false, ownerHost: 'dev-b/c2' });
    state.advanceCursor.mockResolvedValue({ ok: false, ownerHost: null });
    const read = await call(READ);
    expect(read.status).toBe(409);
    expect(await read.json()).toEqual({ error: 'not_owner', ownerHost: 'dev-b/c2' });
    const advanced = await send('PUT', '/inbox/cursor', cursor);
    expect(advanced.status).toBe(409);
    expect(await advanced.json()).toEqual({ error: 'not_owner', ownerHost: null });
  });
});
