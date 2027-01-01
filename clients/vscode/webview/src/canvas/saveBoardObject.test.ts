import { beforeEach, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  apply: vi.fn(), get: vi.fn(async () => ({ session: { canvasRevision: 9 } })), read: vi.fn(), write: vi.fn(async () => undefined),
  Refused: class extends Error { constructor(readonly status: number) { super('refused'); } },
}));
vi.mock('@/lib/apiClient', () => ({ ApiRequestError: api.Refused }));
vi.mock('@/lib/builderforceApi', () => ({ creationSessionsApi: { applyCommands: api.apply, get: api.get } }));
vi.mock('@/lib/pendingWork', () => ({ readLocalCreationSession: api.read, writeLocalCreationSession: api.write }));
vi.mock('../bridge/workspaceToken', () => ({ requireToken: async () => undefined }));

import { boardObjectWriter } from './saveBoardObject';

const server = { sessionId: 's1', local: false, editable: true, revision: 4 };
beforeEach(() => vi.clearAllMocks());

it('regression: only the changed object is sent, and a board that moved on is saved to as it is now', async () => {
  api.apply.mockRejectedValueOnce(new api.Refused(409)).mockResolvedValueOnce({ revision: 10 }).mockResolvedValueOnce({ revision: 11 });
  const save = boardObjectWriter(server);
  await save('mail', { title: 'Hi' });
  const command = [{ type: 'object.update', objectId: 'mail', content: { title: 'Hi' } }];
  expect(api.apply.mock.calls.map(([id, revision, , commands]) => [id, revision, commands])).toEqual([['s1', 4, command], ['s1', 9, command]]);
  expect(api.apply.mock.calls[0]![2]).toBe(api.apply.mock.calls[1]![2]);
  await save('mail', { title: 'Hi' });
  expect(api.apply.mock.lastCall![1]).toBe(10);
});

it('any other refusal is the caller\'s to show', async () => {
  api.apply.mockRejectedValueOnce(new api.Refused(400));
  await expect(boardObjectWriter(server)('mail', {})).rejects.toThrow('refused');
  expect(api.get).not.toHaveBeenCalled();
});

it('a board on this device keeps its other objects', async () => {
  const other = { id: 'b', data: { title: 'B' } };
  api.read.mockResolvedValueOnce({ nodes: [{ id: 'a', data: { title: 'A', kind: 'note' } }, other], edges: [] });
  await boardObjectWriter({ ...server, local: true })('a', { title: 'New' });
  expect(api.write).toHaveBeenCalledWith('s1', { nodes: [{ id: 'a', data: { title: 'New', kind: 'note' } }, other], edges: [] });
});
