import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ guard: vi.fn(), reported: vi.fn(), broadcast: vi.fn(async () => undefined) }));
vi.mock('../creation/storedRoomGuard', async (original) => ({ ...(await original<Record<string, unknown>>()), guardStoredRooms: h.guard }));
vi.mock('../observability/caughtErrorReporter', async (original) => ({ ...(await original<Record<string, unknown>>()), reportCaughtError: h.reported }));
vi.mock('../storage/tenantStorageCap', () => ({ assertTenantStorageAvailable: async () => undefined }));
vi.mock('../../infrastructure/relay/broadcastRoom', () => ({ broadcastRoom: h.broadcast, creationSessionRoomName: () => 'room' }));

import { fakeDb } from '../../../test/fakeDb';
import { rewriteBoardGraph } from './rewriteBoardGraph';

const SESSION = '22222222-2222-4222-8222-222222222222';
const ROOM = '33333333-3333-4333-8333-333333333333';

beforeEach(() => { vi.clearAllMocks(); });

describe('rewriteBoardGraph: the room history', () => {
  it.each([false, true])('regression: a history read that fails is reported and answers "conflict", and nothing is written (allOrNothing: %s)', async (allOrNothing) => {
    const failure = new Error('history unavailable');
    h.guard.mockRejectedValue(failure);
    const batch = vi.fn(async () => []);
    const db = Object.assign(fakeDb([[{ id: SESSION, revision: 3, viewport: null }], [], []]), { batch });

    const outcome = await rewriteBoardGraph(db as never, { SESSION_ROOM: undefined } as never, {
      sessionId: SESSION, tenantId: 7, actor: { type: 'agent', ref: 'agent-1', userId: null }, eventType: 'canvas.agent_tool', operation: 'test', allOrNothing,
      edit: () => ({ graph: { objects: [{ id: ROOM, kind: 'room', content: { title: 'HQ' } }], connections: [] }, result: 1 }),
    });

    expect(outcome).toEqual({ status: 'conflict', revision: 3, result: 1 });
    expect(h.guard).toHaveBeenCalledTimes(1);
    expect(h.reported).toHaveBeenCalledWith(failure, expect.objectContaining({ operation: 'test' }));
    expect(batch).not.toHaveBeenCalled();
    expect(h.broadcast).not.toHaveBeenCalled();
  });
});
