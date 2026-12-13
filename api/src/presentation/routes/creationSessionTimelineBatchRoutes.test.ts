import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Hono } from 'hono';

const SESSION = '11111111-1111-4111-8111-111111111111';

const mocks = vi.hoisted(() => ({
  requireSessionRole: vi.fn(),
  appendTimelineBatch: vi.fn(),
  broadcastRoom: vi.fn(async () => undefined),
}));

vi.mock('../middleware/authMiddleware', () => ({
  authMiddleware: async (c: { set: (k: string, v: unknown) => void }, next: () => Promise<void>) => { c.set('userId', 'u1'); c.set('tenantId', 3); await next(); },
}));
vi.mock('../../application/creation/sessionAccess', () => ({ requireSessionRole: mocks.requireSessionRole }));
vi.mock('../../application/creation/timelineWriter', async (importOriginal) => ({ ...(await importOriginal<object>()), appendTimelineBatch: mocks.appendTimelineBatch }));
vi.mock('../../infrastructure/relay/broadcastRoom', () => ({ broadcastRoom: mocks.broadcastRoom, creationSessionRoomName: (t: number, s: string) => `${t}:${s}` }));

import { createCreationSessionTimelineBatchRoutes } from './creationSessionTimelineBatchRoutes';

function app() {
  const root = new Hono();
  root.route('/api/creation-sessions', createCreationSessionTimelineBatchRoutes({ select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ name: 'U' }] }) }) }) } as never));
  return root;
}

const post = (body: unknown, id = SESSION) => app().request(`/api/creation-sessions/${id}/timeline/batch`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
}, { SESSION_ROOM: {} }, { waitUntil: () => {}, passThroughOnException: () => {} } as never);

const agentMessage = (i: number) => ({
  clientMessageId: `workforce:w:${i}:1`, role: 'assistant', body: 'creationCanvas.workforceChat.assigned',
  metadata: { i18n: { key: 'creationCanvas.workforceChat.assigned', params: { task: `t${i}` } }, authoredBy: { kind: 'agent', ref: 'manifest:a', name: 'a' } },
});

beforeEach(() => {
  mocks.requireSessionRole.mockReset().mockResolvedValue({ session: { id: SESSION, tenantId: 3 }, role: 'editor' });
  mocks.appendTimelineBatch.mockReset().mockResolvedValue({ lastId: 42, inserted: 30, messages: 30 });
  mocks.broadcastRoom.mockClear();
});

describe('POST /:id/timeline/batch', () => {
  it('regression: a flush of many workforce messages is one request — one append, one room broadcast', async () => {
    const res = await post({ messages: Array.from({ length: 30 }, (_, i) => agentMessage(i)) });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ lastId: 42, appended: 30, messages: 30 });
    expect(mocks.appendTimelineBatch).toHaveBeenCalledTimes(1);
    const rows = mocks.appendTimelineBatch.mock.calls[0]![1] as Array<{ clientMessageId: string; metadata: Record<string, unknown>; sessionId: string }>;
    expect(rows).toHaveLength(30);
    expect(rows[0]).toMatchObject({ sessionId: SESSION, metadata: { i18n: { key: 'creationCanvas.workforceChat.assigned', params: { task: 't0' } }, authoredBy: { ref: 'manifest:a' } } });
    expect(mocks.broadcastRoom).toHaveBeenCalledTimes(1);
  });

  it('needs an editor of the board (the same gate as the single append) and answers 404 otherwise', async () => {
    mocks.requireSessionRole.mockResolvedValue(null);
    expect((await post({ messages: [agentMessage(1)] })).status).toBe(404);
    expect(mocks.requireSessionRole.mock.calls[0]![4]).toBe('editor');
    expect(mocks.appendTimelineBatch).not.toHaveBeenCalled();
    expect((await post({ messages: [agentMessage(1)] }, 'not-a-uuid')).status).toBe(404);
  });

  it('is idempotent on a retried batch: nothing new is a 200, not a 201', async () => {
    mocks.appendTimelineBatch.mockResolvedValue({ lastId: 42, inserted: 0, messages: 1 });
    expect((await post({ messages: [agentMessage(1)] })).status).toBe(200);
  });

  it('refuses a batch with a message that has no id or body, and one over the cap, whole', async () => {
    expect((await post({ messages: [agentMessage(1), { clientMessageId: 'x', body: '' }] })).status).toBe(400);
    expect((await post({ messages: Array.from({ length: 51 }, (_, i) => agentMessage(i)) })).status).toBe(400);
    expect((await post({ messages: [] })).status).toBe(400);
    expect(mocks.appendTimelineBatch).not.toHaveBeenCalled();
  });
});
