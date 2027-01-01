// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, render, renderHook } from '../visualization/reactHarness.test-util';

/* regression: a token for another workspace than the one selected drew the board all the same, and nothing said why it did not fit. */

const bridge = vi.hoisted(() => ({ token: null as string | null, next: null as string | null, changed: new Set<() => void>(), refresh: vi.fn(async () => undefined as void), post: vi.fn() }));
vi.mock('../bridge/vscodeBridge', () => ({
  getToken: () => bridge.token, refreshToken: bridge.refresh, post: bridge.post,
  onTokenChange: (run: () => void) => { bridge.changed.add(run); return () => { bridge.changed.delete(run); }; },
}));

import { BoardAuthNotice } from './BoardAuthNotice';
import { useBoardAuth } from './useBoardAuth';

const token = (tid: number) => `h.${btoa(JSON.stringify({ tid }))}.s`;
const issue = (next: string | null) => { bridge.token = next; for (const run of bridge.changed) run(); };
const session = { id: 's1', title: 'Session', webOrigin: '' };

const answer = () => new Promise<void>((done) => setTimeout(done, 0));
const settle = () => act(async () => { await answer(); await answer(); });

beforeEach(() => { bridge.refresh.mockClear().mockImplementation(async () => { await answer(); issue(bridge.next); }); });
afterEach(cleanup);

it('regression: a board waits while the token is another workspace\'s, asks for a new one once and is drawn with it', async () => {
  bridge.token = token(8);
  bridge.next = token(7);
  const { result } = renderHook(() => useBoardAuth(session, true, 7));
  expect(result.current.state).toBe('connecting');
  await settle();
  expect(bridge.refresh).toHaveBeenCalledTimes(1);
  expect(result.current.state).toBe('ready');
});

it('regression: where the new token is another workspace\'s too, the person is told so and can try again', async () => {
  bridge.token = token(8);
  bridge.next = token(8);
  const { result } = renderHook(() => useBoardAuth(session, true, 7));
  await settle();
  expect(result.current.state).toBe('otherWorkspace');
  const { container } = render(<BoardAuthNotice auth={result.current} labels={{ 'app.otherWorkspace': 'Anderer Arbeitsbereich.' }} />);
  expect(container.textContent).toContain('Anderer Arbeitsbereich.');
  bridge.next = token(7);
  act(() => container.querySelector('button')!.click());
  await settle();
  expect(result.current.state).toBe('ready');
});

it('a draft of this device is drawn whatever the token says', () => {
  bridge.token = token(8);
  expect(renderHook(() => useBoardAuth({ ...session, durable: false }, true, 7)).result.current.state).toBe('ready');
  expect(bridge.refresh).not.toHaveBeenCalled();
});
