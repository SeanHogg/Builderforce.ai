import { describe, expect, it, vi } from 'vitest';
import { createBrainRestPersistence, type BrainRestRequest } from './brainRestPersistence';

function build(chats: unknown[] = []) {
  const request = vi.fn(async (_path: string) => ({ chats }));
  const api = createBrainRestPersistence({ baseUrl: 'http://x', request: request as unknown as BrainRestRequest, getToken: () => null });
  return { api, request };
}

describe('listing archived chats', () => {
  it('regression: with no other filter the option is a query, not part of the path', async () => {
    const { api, request } = build();
    await api.listArchivedChats();
    expect(request).toHaveBeenCalledWith('/api/brain/chats?archived=only');
  });

  it('joins the other filters', async () => {
    const { api, request } = build();
    await api.listArchivedChats({ projectId: '7', limit: 20 });
    expect(request).toHaveBeenCalledWith('/api/brain/chats?projectId=7&limit=20&archived=only');
  });

  it('keeps only archived rows, and leaves the live list alone', async () => {
    const { api, request } = build([{ id: 1, isArchived: true }, { id: 2, isArchived: false }]);
    expect(await api.listArchivedChats()).toEqual([{ id: 1, isArchived: true }]);
    await api.listChats();
    expect(request).toHaveBeenLastCalledWith('/api/brain/chats');
  });
});
