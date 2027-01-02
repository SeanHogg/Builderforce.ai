/** Following an address from the canvas: the host is told whether the session it names is this device's own. */
import { beforeEach, expect, it, vi } from 'vitest';
import type { CanvasHost } from '@/lib/canvasHost';

const h = vi.hoisted(() => ({ token: null as string | null, post: vi.fn(), drafts: vi.fn(), failed: vi.fn(), host: undefined as unknown }));
vi.mock('../bridge/vscodeBridge', () => ({ post: h.post, request: vi.fn(), getToken: () => h.token }));
vi.mock('@/lib/pendingWork', () => ({ listPendingDrafts: h.drafts, reportStudioFailure: h.failed }));
vi.mock('@/lib/canvasHost', () => ({ registerCanvasHost: (host: unknown) => { h.host = host; } }));

import { askForSessionChat, forgetSessionChat } from '@/lib/canvas/sessionChatAsked';
import { installCanvasHost } from './hostActions';

const follow = async (path: string) => {
  (h.host as CanvasHost).navigate(path);
  await new Promise((done) => setTimeout(done, 0));
};

beforeEach(() => {
  vi.clearAllMocks();
  h.token = null;
  h.drafts.mockResolvedValue([{ sessionId: 'd1' }]);
  installCanvasHost({}, 'https://web.test', null);
});

it.each([['/create/d1', true], ['/create/local?board=d1', true], ['/create/s9', false]])('regression: signed out, %s names a session of this device: %s', async (path, onDevice) => {
  await follow(path);
  expect(h.post).toHaveBeenCalledExactlyOnceWith('canvas.navigate', { path, onDevice });
});

it('regression: signed in, and for a page that is no session, the address goes at once', async () => {
  await follow('/marketplace');
  h.token = 't';
  await follow('/create/s9');
  expect(h.post.mock.calls).toEqual([['canvas.navigate', { path: '/marketplace' }], ['canvas.navigate', { path: '/create/s9' }]]);
  expect(h.drafts).not.toHaveBeenCalled();
});

it("regression: a session gone to for its chat says so, for the tab it opens in cannot see that it was asked for here", async () => {
  h.token = 't';
  askForSessionChat('s2');
  await follow('/create/s2');
  await follow('/create/s9');
  h.token = null;
  askForSessionChat('d1');
  await follow('/create/d1');
  forgetSessionChat();
  await follow('/create/d1');
  expect(h.post.mock.calls.map(([, message]) => message as unknown)).toEqual([
    { path: '/create/s2', chat: true }, { path: '/create/s9' }, { path: '/create/d1', chat: true, onDevice: true }, { path: '/create/d1', onDevice: true },
  ]);
});

it('regression: drafts that cannot be read are reported, and the address is still followed', async () => {
  h.drafts.mockRejectedValue(new Error('blocked'));
  await follow('/create/d1');
  expect(h.failed).toHaveBeenCalledOnce();
  expect(h.post).toHaveBeenCalledExactlyOnceWith('canvas.navigate', { path: '/create/d1', onDevice: false });
});
