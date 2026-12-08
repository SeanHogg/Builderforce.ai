import { describe, expect, it, vi } from 'vitest';
import { createBrainRestPersistence, type BrainRestRequest } from './brainRestPersistence';

describe('REST persistence with a string run key', () => {
  it('regression: a canvas-session key makes no request and returns/does nothing', async () => {
    const request = vi.fn(async () => ({ messages: [] })) as unknown as BrainRestRequest;
    const api = createBrainRestPersistence({ baseUrl: 'http://x', request, getToken: () => null });

    expect(await api.getMessages('canvas-session-1')).toEqual([]);
    expect(await api.markChatRead('canvas-session-1')).toEqual({ lastReadSeq: 0 });
    api.subscribeMessages('canvas-session-1', () => undefined)();
    await expect(api.sendMessages('canvas-session-1', [{ role: 'user', content: 'hi' }])).rejects.toThrow(/No such server chat/);
    expect(request).not.toHaveBeenCalled();
  });

  it('still fetches a numeric chat', async () => {
    const request = vi.fn(async () => ({ messages: [{ id: 1 }] })) as unknown as BrainRestRequest;
    const api = createBrainRestPersistence({ baseUrl: 'http://x', request, getToken: () => null });
    expect(await api.getMessages(7)).toEqual([{ id: 1 }]);
    expect(request).toHaveBeenCalledTimes(1);
  });
});
