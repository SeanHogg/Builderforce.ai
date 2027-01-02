import { beforeEach, expect, it, vi } from 'vitest';

const told = vi.hoisted(() => ({ room: vi.fn(), lists: vi.fn() }));
vi.mock('./broadcastRoom', async (original) => ({ ...(await original<object>()), broadcastRoom: told.room }));
vi.mock('../cache/readThroughCache', async (original) => ({ ...(await original<object>()), bumpPublicCanvasVersion: told.lists }));

import { createSessionNews } from './sessionNews';

beforeEach(() => { vi.clearAllMocks(); });

it("regression: a session that was merged, deleted or brought back is told in its own workspace's room, with its revision", async () => {
  const env = { SESSION_ROOM: {} } as never;
  await createSessionNews(env).changed({ id: 's', tenantId: 9, title: 'Budget', revision: 4 });
  expect(told.room).toHaveBeenCalledExactlyOnceWith((env as { SESSION_ROOM: unknown }).SESSION_ROOM, expect.stringMatching(/9:s$/), JSON.stringify({ type: 'canvas.changed', revision: 4 }));
  expect(told.lists).not.toHaveBeenCalled();
  await createSessionNews(env).listsChanged(9);
  expect(told.lists).toHaveBeenCalledExactlyOnceWith(env, 9);
});
