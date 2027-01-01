/** What the run routes add to the use cases: the board role each needs, the run id parse, and the status of a refusal. */
import { Hono } from 'hono';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../middleware/authMiddleware', () => ({
  authMiddleware: async (c: { set: (k: string, v: unknown) => void }, next: () => Promise<void>) => { c.set('tenantId', 7); c.set('userId', 'u1'); await next(); },
}));
const { access, runs } = vi.hoisted(() => ({
  access: vi.fn(),
  runs: { start: vi.fn(), list: vi.fn(), detail: vi.fn(), report: vi.fn(), finish: vi.fn(), cancel: vi.fn(), steer: vi.fn(), review: vi.fn() },
}));
vi.mock('../../application/creation/sessionAccess', async (original) => ({ ...(await original<Record<string, unknown>>()), requireSessionRole: access }));
const REF = { tenantId: 7, sessionId: 's', objectId: 'o' };
vi.mock('../../application/canvas/agents/runs/sessionAgentRunsFor', () => ({
  sessionAgentRunsFor: () => runs, sessionRefOf: async () => ({ tenantId: 7, sessionId: 's', objectId: 'o' }),
}));

import { errorHandler } from '../middleware/errorHandler';
import { createSessionAgentRunRoutes } from './sessionAgentRunRoutes';

const SESSION = '3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e';
const app = new Hono().route('/', createSessionAgentRunRoutes({} as never) as never);
app.onError(errorHandler as never);
const send = (method: string, path: string, body?: unknown) =>
  app.request(`/${SESSION}/agent-runs${path}`, { method, headers: { 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }, {} as never);

beforeEach(() => {
  access.mockReset().mockResolvedValue({ role: 'runner', session: { id: SESSION, tenantId: 7, status: 'active' } });
  for (const fn of Object.values(runs)) fn.mockReset();
});

const ROUTES: Array<[string, string, unknown, string]> = [
  ['GET', '', undefined, 'viewer'],
  ['GET', '/9', undefined, 'viewer'],
  ['POST', '', { agentRef: 'agent-1' }, 'runner'],
  ['POST', '/9/events', { events: [] }, 'runner'],
  ['POST', '/9/finish', { outcome: 'succeeded', models: [] }, 'runner'],
  ['POST', '/9/control', { action: 'cancel' }, 'runner'],
  ['POST', '/9/review', {}, 'runner'],
];

describe('the board role each route needs', () => {
  it.each(ROUTES)('%s %s', async (method, path, body, minimum) => {
    access.mockResolvedValue(null);
    expect((await send(method, path, body)).status).toBe(404);
    expect(access.mock.calls[0]![4]).toBe(minimum);
    for (const fn of Object.values(runs)) expect(fn).not.toHaveBeenCalled();
  });

  it('a deleted session has no runs', async () => {
    access.mockResolvedValue({ role: 'owner', session: { id: SESSION, tenantId: 7, status: 'deleted' } });
    expect((await send('GET', '')).status).toBe(404);
  });
});

describe('the answers', () => {
  it.each([['not_found', 404], ['not_assigned', 404], ['not_yours', 403], ['runtime_unavailable', 409], ['already_running', 409]])('%s is a %i with its code', async (code, status) => {
    runs.start.mockResolvedValue({ ok: false, code, error: 'why' });
    const res = await send('POST', '', { agentRef: 'agent-1' });
    expect(res.status).toBe(status);
    expect(await res.json()).toEqual({ error: 'why', code });
  });

  it('passes the caller and the runtime on, never an id from the body', async () => {
    runs.start.mockResolvedValue({ ok: true, run: { id: 9 }, brief: { runId: 9 } });
    expect((await send('POST', '', { agentRef: 'agent-1', runtime: { id: 'rt' }, userId: 'someone' })).status).toBe(201);
    expect(runs.start).toHaveBeenCalledWith(REF, { agentRef: 'agent-1', userId: 'u1', runtimeId: 'rt' });
  });

  it('a steer is accepted, not done', async () => {
    runs.steer.mockResolvedValue({ ok: true, control: { id: 3, message: 'Use euros' } });
    expect((await send('POST', '/9/control', { action: 'steer', message: 'Use euros' })).status).toBe(202);
    expect(runs.steer).toHaveBeenCalledWith(REF, 9, 'u1', 'Use euros');
  });

  it('a path that is not a run id names no run, and an unknown control is refused', async () => {
    runs.detail.mockResolvedValue({ ok: false, code: 'not_found', error: 'Run not found' });
    expect((await send('GET', '/1e3')).status).toBe(404);
    expect(runs.detail).toHaveBeenCalledWith(REF, 0);
    expect((await send('POST', '/9/control', { action: 'pause' })).status).toBe(400);
  });
});
