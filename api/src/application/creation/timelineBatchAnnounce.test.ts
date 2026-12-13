import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  appendTimelineBatch: vi.fn(),
  broadcastRoom: vi.fn(async () => undefined),
}));

vi.mock('./timelineWriter', () => ({ appendTimelineBatch: mocks.appendTimelineBatch }));
vi.mock('../../infrastructure/relay/broadcastRoom', () => ({
  broadcastRoom: mocks.broadcastRoom,
  creationSessionRoomName: (tenantId: number, sessionId: string) => `${tenantId}:${sessionId}`,
}));

import { appendTimelineBatchAndAnnounce } from './timelineBatchAnnounce';

const db = {} as never;
const room = {} as never;
const rows = [{ clientMessageId: 'a' }] as never;

describe('appendTimelineBatchAndAnnounce', () => {
  beforeEach(() => {
    mocks.appendTimelineBatch.mockReset().mockResolvedValue({ lastId: 42, inserted: 1, messages: 1 });
    mocks.broadcastRoom.mockClear();
  });

  it('regression: appends once and hands ONE timeline.changed broadcast for the whole batch to the after-response hook', async () => {
    const deferred: Promise<unknown>[] = [];
    const result = await appendTimelineBatchAndAnnounce(db, { tenantId: 3, sessionId: 's1', room }, rows, (work) => deferred.push(work));
    expect(result).toEqual({ lastId: 42, inserted: 1, messages: 1 });
    expect(mocks.appendTimelineBatch).toHaveBeenCalledWith(db, rows);
    expect(deferred).toHaveLength(1);
    expect(mocks.broadcastRoom).toHaveBeenCalledTimes(1);
    expect(mocks.broadcastRoom).toHaveBeenCalledWith(room, '3:s1', JSON.stringify({ type: 'timeline.changed', lastId: 42 }));
  });

  it('announces nothing when the append throws', async () => {
    mocks.appendTimelineBatch.mockRejectedValue(new Error('db down'));
    await expect(appendTimelineBatchAndAnnounce(db, { tenantId: 3, sessionId: 's1', room }, rows, () => {})).rejects.toThrow('db down');
    expect(mocks.broadcastRoom).not.toHaveBeenCalled();
  });
});
