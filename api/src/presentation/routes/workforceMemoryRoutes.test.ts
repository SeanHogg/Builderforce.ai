import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../middleware/authMiddleware', () => ({
  authMiddleware: async (c: { set: (k: string, v: unknown) => void }, next: () => Promise<void>) => {
    c.set('tenantId', 7);
    c.set('userId', 'u-1');
    c.set('role', 'viewer');
    await next();
  },
}));

import { Hono } from 'hono';
import { errorHandler } from '../middleware/errorHandler';
import { createWorkforceMemoryRoutes } from './workforceMemoryRoutes';

const port = { recall: vi.fn(), list: vi.fn(), remember: vi.fn(), forget: vi.fn() };
const memoryFor = vi.fn(() => port);
const canUseScope = vi.fn(async (_env: unknown, caller: { tenantId: number; userId: string; role: string }, scope: string, _intent: string) => caller.tenantId === 7 && caller.userId === 'u-1' && scope === 'p1');
const app = new Hono().route('/', createWorkforceMemoryRoutes(memoryFor as never, canUseScope as never) as never);
app.onError(errorHandler as never);
const call = (path: string, init: RequestInit = {}) => app.request(path, init, {} as never);
const json = (body: unknown) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

beforeEach(() => {
  memoryFor.mockClear();
  port.recall.mockReset().mockResolvedValue([{ id: 'k', title: 'k', body: 'b' }]);
  port.list.mockReset().mockResolvedValue([]);
  port.remember.mockReset().mockResolvedValue({ id: 'Tone' });
  port.forget.mockReset().mockResolvedValue(true);
});

describe('/api/workforce/memory', () => {
  it('recalls for the authenticated tenant when a query is given', async () => {
    const res = await call('/?scope=p1&agent=writer&q=tone&limit=3');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ entries: [{ id: 'k', title: 'k', body: 'b' }] });
    expect(memoryFor).toHaveBeenCalledWith(expect.anything(), 7);
    expect(port.recall).toHaveBeenCalledWith({ scope: 'p1', agentId: 'writer' }, 'tone', 3);
  });

  it('lists the agent\'s facts when there is no query', async () => {
    await call('/?scope=p1&agent=writer');
    expect(port.list).toHaveBeenCalledWith({ scope: 'p1', agentId: 'writer' }, 5);
    expect(port.recall).not.toHaveBeenCalled();
  });

  it('remembers a fact (201) and refuses an incomplete one (400)', async () => {
    const ok = await call('/', json({ scope: 'p1', agent: 'writer', title: 'Tone', body: 'warm' }));
    expect(ok.status).toBe(201);
    expect(await ok.json()).toEqual({ id: 'Tone' });
    expect(port.remember).toHaveBeenCalledWith({ scope: 'p1', agentId: 'writer' }, { title: 'Tone', body: 'warm' });
    const bad = await call('/', json({ scope: 'p1', agent: 'writer', title: 'Tone' }));
    expect(bad.status).toBe(400);
  });

  it('forgets by id and requires the agent and scope', async () => {
    const res = await call('/?scope=p1&agent=writer&id=Tone', { method: 'DELETE' });
    expect(await res.json()).toEqual({ deleted: true });
    expect((await call('/?id=Tone', { method: 'DELETE' })).status).toBe(400);
  });

  it('regression: a scope the caller cannot access is 403 on every verb, and the port is never touched', async () => {
    expect((await call('/?scope=p2&agent=writer&q=tone')).status).toBe(403);
    expect((await call('/', json({ scope: 'p2', agent: 'writer', title: 'T', body: 'b' }))).status).toBe(403);
    expect((await call('/?scope=p2&agent=writer&id=T', { method: 'DELETE' })).status).toBe(403);
    expect(memoryFor).not.toHaveBeenCalled();
  });

  it('regression: reads ask for the read intent, remember and forget for the write intent, with the caller\'s tenant role', async () => {
    await call('/?scope=p1&agent=writer&q=tone');
    await call('/', json({ scope: 'p1', agent: 'writer', title: 'T', body: 'b' }));
    await call('/?scope=p1&agent=writer&id=T', { method: 'DELETE' });
    expect(canUseScope.mock.calls.map((args) => args[3])).toEqual(expect.arrayContaining(['read', 'write']));
    const intents = canUseScope.mock.calls.slice(-3).map((args) => args[3]);
    expect(intents).toEqual(['read', 'write', 'write']);
    expect(canUseScope.mock.calls.at(-1)![1]).toEqual({ tenantId: 7, userId: 'u-1', role: 'viewer' });
  });

  it('reports a failing port as an error, not an empty answer', async () => {
    port.recall.mockRejectedValue(new Error('db down'));
    const res = await call('/?scope=p1&agent=writer&q=tone');
    expect(res.status).toBeGreaterThanOrEqual(500);
  });
});
