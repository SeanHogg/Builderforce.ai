// @vitest-environment jsdom
/** What the editor adds to the session's office: its dialogs, its own agents, and the office the folder once kept. */
import { beforeEach, expect, it, vi } from 'vitest';

const host = vi.hoisted(() => ({
  posts: [] as Array<{ type: string; payload?: Record<string, unknown> }>,
  request: vi.fn(async (_type: string, _payload?: unknown): Promise<unknown> => ({ design: null })),
}));
vi.mock('../bridge/bridgeTransport', () => ({
  post: (type: string, payload?: Record<string, unknown>) => { host.posts.push({ type, ...(payload && { payload }) }); },
  request: host.request,
}));

import { hostOffice } from './hostOffice';

beforeEach(() => { host.posts = []; host.request.mockClear(); });

it('an exported model reaches the host whole, under its name', async () => {
  const bytes = Uint8Array.from({ length: 300 }, (_, at) => at % 256);
  hostOffice.files.saveFile(bytes.buffer, 'upstairs.glb');
  await vi.waitFor(() => expect(host.posts).toHaveLength(1));
  const { type, payload } = host.posts[0]!;
  expect([type, payload!.fileName]).toEqual(['agentWorld.room.export', 'upstairs.glb']);
  expect([...atob(payload!.base64 as string)].map((char) => char.charCodeAt(0))).toEqual([...bytes]);
});

it('regression: a design leaves and enters through the editor\'s dialogs', async () => {
  const design = { layout: 'kitchen' } as never;
  hostOffice.files.download(design, 'hq.room.json');
  expect(host.posts).toEqual([{ type: 'agentWorld.room.download', payload: { design, fileName: 'hq.room.json' } }]);
  host.request.mockResolvedValueOnce({ design });
  expect(await hostOffice.files.openDesign()).toBe(design);
});

it('regression: the folder\'s office is asked for and settled for the folder, and a failure is the board\'s to show', async () => {
  host.request.mockRejectedValueOnce(new Error('the host did not answer'));
  await expect(hostOffice.readFolder()).rejects.toThrow('did not answer');
  const office = { choices: [], unread: [{ file: 'hq.room.json', reason: 'broken' }], settled: false };
  host.request.mockResolvedValueOnce({ office });
  expect(await hostOffice.readFolder()).toBe(office);
  await hostOffice.settleFolder();
  expect(host.request.mock.calls).toEqual([['agentWorld.room.folder'], ['agentWorld.room.folder'], ['agentWorld.room.folderSettled']]);
});

it('a piece is given to a chat\'s agent or another tool\'s, never to a sub-agent, which is gone with its task', () => {
  expect(['chat:7', 'acp:claude-code', 'child:-2'].map(hostOffice.keepsAPlace)).toEqual([true, true, false]);
});
