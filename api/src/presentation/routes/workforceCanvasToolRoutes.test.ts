import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../middleware/authMiddleware', () => ({
  authMiddleware: async (c: { set: (k: string, v: unknown) => void }, next: () => Promise<void>) => {
    c.set('tenantId', 7);
    c.set('userId', 'u-1');
    await next();
  },
}));
const runAgentCanvasTool = vi.hoisted(() => vi.fn());
vi.mock('../../application/canvas/runAgentCanvasTool', () => ({ runAgentCanvasTool }));

import { Hono } from 'hono';
import { errorHandler } from '../middleware/errorHandler';
import { createLegacyCanvasToolRoutes, createWorkforceCanvasToolRoutes } from './workforceCanvasToolRoutes';

const SESSION = '3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e';
const app = new Hono().route('/', createWorkforceCanvasToolRoutes({} as never) as never);
app.onError(errorHandler as never);
const post = (body: unknown) => app.request('/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }, {} as never);

beforeEach(() => runAgentCanvasTool.mockReset());

describe('POST /api/workforce/canvas-tool', () => {
  it('runs the tool for the authenticated tenant on the board named in the body', async () => {
    runAgentCanvasTool.mockResolvedValue({ status: 'ok', result: { ok: true }, revision: 4, written: true });
    const res = await post({ sessionId: SESSION, tool: 'canvas.objects.add', arguments: { kind: 'note' }, agent: { id: 'content' } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, result: { ok: true }, revision: 4, written: true });
    expect(runAgentCanvasTool).toHaveBeenCalledWith({}, expect.anything(), {
      tenantId: 7, sessionId: SESSION, userId: 'u-1', tool: 'canvas.objects.add', args: { kind: 'note' }, agent: { id: 'content' },
    });
  });

  it('answers a refusal as data in a 200 and an unreadable board as 404', async () => {
    runAgentCanvasTool.mockResolvedValueOnce({ status: 'refused', code: 'not_granted', reason: 'no grant' });
    const refused = await post({ sessionId: SESSION, tool: 'canvas.objects.add', agent: { id: 'content' } });
    expect(refused.status).toBe(200);
    expect(await refused.json()).toEqual({ ok: false, code: 'not_granted', reason: 'no grant' });
    runAgentCanvasTool.mockResolvedValueOnce({ status: 'refused', code: 'not_found', reason: 'gone' });
    expect((await post({ sessionId: SESSION, tool: 'canvas.objects.add', agent: { id: 'content' } })).status).toBe(404);
  });

  it('refuses a body without a board uuid or a tool (400) without running anything', async () => {
    expect((await post({ sessionId: 'nope', tool: 'canvas.objects.add', agent: { id: 'content' } })).status).toBe(400);
    expect((await post({ sessionId: SESSION, agent: { id: 'content' } })).status).toBe(400);
    expect(runAgentCanvasTool).not.toHaveBeenCalled();
  });

  it('regression: a call that names no agent is refused (400) — it would skip the manifest grant and the delete-needs-a-person rule', async () => {
    expect((await post({ sessionId: SESSION, tool: 'canvas.objects.delete' })).status).toBe(400);
    expect(runAgentCanvasTool).not.toHaveBeenCalled();
  });
});

describe('compat alias POST /api/creation-sessions/:id/agent-canvas-tool', () => {
  const legacy = new Hono().route('/', createLegacyCanvasToolRoutes({} as never) as never);
  legacy.onError(errorHandler as never);
  const postLegacy = (id: string, body: unknown) => legacy.request(`/${id}/agent-canvas-tool`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }, {} as never);

  it('regression: both paths reach the same handler, the alias taking the board from :id', async () => {
    runAgentCanvasTool.mockResolvedValue({ status: 'ok', result: { ok: true }, revision: 1, written: true });
    const body = { tool: 'canvas.objects.add', arguments: { kind: 'note' }, agent: { id: 'content' } };
    const viaAlias = await postLegacy(SESSION, body);
    const viaNew = await post({ sessionId: SESSION, ...body });
    expect(await viaAlias.json()).toEqual(await viaNew.json());
    expect(runAgentCanvasTool).toHaveBeenCalledTimes(2);
    expect(runAgentCanvasTool.mock.calls[0]![2]).toEqual(runAgentCanvasTool.mock.calls[1]![2]);
  });

  it('keeps requiring the agent, and a non-uuid board is a 404', async () => {
    expect((await postLegacy(SESSION, { tool: 'canvas.objects.delete' })).status).toBe(400);
    expect((await postLegacy('nope', { tool: 'canvas.objects.add', agent: { id: 'a' } })).status).toBe(404);
    expect(runAgentCanvasTool).not.toHaveBeenCalled();
  });
});
