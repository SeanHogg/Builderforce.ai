// @vitest-environment jsdom
/** The session's board under the editor's World: what the person can do where it is not there, and that one that fails does not take the World with it. */
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emptyReplayLog, initialWorld } from '@builderforce/agent-world';
import type { BoardState, HostWorldPorts } from '@builderforce/knowledge-graph-view';
import type { HostedBoardProps } from '../visualization/useHostedBoard';
import { cleanup, fireEvent, render, screen } from '../visualization/reactHarness.test-util';

const h = vi.hoisted(() => ({ post: vi.fn(), auth: { state: 'ready', retry: vi.fn(async () => undefined) }, broken: false }));
vi.mock('../bridge/vscodeBridge', () => ({ post: h.post }));
vi.mock('./useBoardAuth', () => ({ useBoardAuth: () => h.auth }));
vi.mock('./HostScopeProviders', () => ({ HostScopeProviders: ({ children }: { children: ReactNode }) => children }));
vi.mock('@/components/creation-canvas/hostWorld/hostWorldContext', () => ({ HostWorldProvider: ({ children }: { children: ReactNode }) => children }));
vi.mock('@/components/creation-canvas/CreationCanvas', () => ({
  CreationCanvas: ({ sessionId }: { sessionId: string }) => { if (h.broken) throw new Error('broken board'); return <p data-testid="board">{sessionId}</p>; },
}));

import { HostedWorldBoard } from './HostedWorldBoard';

const world = initialWorld(), log = emptyReplayLog(), ports = {} as HostWorldPorts, session = { id: 's1' };
const init = { signedIn: true, labels: { 'app.retry': 'Erneut versuchen', 'app.signIn': 'Anmelden' } } as unknown as HostedBoardProps['init'];
const show = () => {
  const onState = vi.fn<(state: BoardState) => void>();
  const tree = () => <HostedWorldBoard init={init} session={session} ports={ports} world={world} log={log} onState={onState} />;
  render(tree());
  return { onState, last: () => onState.mock.lastCall![0] };
};

beforeEach(() => { h.auth = { state: 'ready', retry: vi.fn(async () => undefined) }; h.broken = false; h.post.mockClear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('regression: a board that cannot be reached comes with a way to try again', () => {
  h.auth.state = 'failed';
  const { last } = show();
  expect(last()).toMatchObject({ phase: 'failed', action: { label: 'Erneut versuchen' } });
  (last() as Extract<BoardState, { phase: 'failed' | 'signedOut' }>).action.run();
  expect(h.auth.retry).toHaveBeenCalledOnce();
});

it('regression: a token for another workspace is named as what is wrong, with a way to try again', () => {
  h.auth.state = 'otherWorkspace';
  const { last } = show();
  expect(last()).toMatchObject({ phase: 'failed', text: expect.stringContaining('another workspace'), action: { label: 'Erneut versuchen' } });
});

it('regression: signed out, the person is offered to sign in', () => {
  h.auth.state = 'signedOut';
  const { last } = show();
  expect(last()).toMatchObject({ phase: 'signedOut', action: { label: 'Anmelden' } });
  (last() as Extract<BoardState, { phase: 'failed' | 'signedOut' }>).action.run();
  expect(h.post).toHaveBeenCalledWith('signin');
});

it('regression: a board that crashes says so, and is drawn again when asked', () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  h.broken = true;
  const { onState, last } = show();
  expect(last()).toEqual({ phase: 'crashed' });
  expect(h.post).toHaveBeenCalledWith('canvas.error', expect.objectContaining({ message: 'broken board' }));
  h.broken = false;
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(screen.getByTestId('board').textContent).toBe('s1');
  expect(onState).toHaveBeenLastCalledWith({ phase: 'ready' });
});
