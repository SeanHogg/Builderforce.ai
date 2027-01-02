// @vitest-environment jsdom
/** The session's board under the editor's World: what the person can do where it is not there, and that one that fails does not take the World with it. */
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { emptyReplayLog, initialWorld } from '@builderforce/agent-world';
import type { BoardState, HostWorldPorts } from '@builderforce/knowledge-graph-view';
import type { HostedBoardProps } from '../visualization/useHostedBoard';
import { cleanup, fireEvent, render, screen } from '../visualization/reactHarness.test-util';

const h = vi.hoisted(() => ({ post: vi.fn(), auth: { state: 'ready', retry: vi.fn(async () => undefined) }, broken: false, props: vi.fn() }));
vi.mock('../bridge/vscodeBridge', () => ({ post: h.post }));
vi.mock('./useBoardAuth', () => ({ useBoardAuth: () => h.auth }));
vi.mock('./HostScopeProviders', () => ({
  HostProjectScope: ({ project, children }: { project?: { id: number; name: string }; children: ReactNode }) => <div data-testid="scope" data-project={project?.name}>{children}</div>,
  HostRoomProviders: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('@/components/creation-canvas/hostWorld/hostWorldContext', () => ({ HostWorldProvider: ({ children }: { children: ReactNode }) => children }));
vi.mock('@/components/creation-canvas/hostWorld/HostedWorldGround', () => ({
  HostedWorldGround: ({ sessionId, readable, children }: { sessionId?: string; readable: boolean; children: ReactNode }) =>
    <div data-testid="ground" data-session={sessionId} data-readable={readable}>{children}</div>,
}));
vi.mock('@/components/creation-canvas/CreationCanvas', () => ({
  CreationCanvas: (props: { sessionId: string }) => { const { sessionId } = props; h.props(props); if (h.broken) throw new Error('broken board'); return <p data-testid="board">{sessionId}</p>; },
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

it('regression: the board opens as its address asks; what that says to Brain, and the chat, are the host\'s', () => {
  const opened = (query: string) => {
    render(<HostedWorldBoard init={init} session={{ id: 's1', query, focusId: 'mail', focusRequest: 3 }} ports={ports} world={world} log={log} onState={vi.fn()} />);
    cleanup();
    return h.props.mock.lastCall![0] as object;
  };
  expect(opened('focus=mail&share=1&surface=app&prompt=Go')).toMatchObject({ initialFocusId: 'mail', focusRequest: 3, initialShareOpen: true, initialSurface: 'app' });
  expect(h.props.mock.lastCall![0]).not.toHaveProperty('initialPrompt');
  expect(opened('surface=chat')).not.toHaveProperty('initialSurface');
});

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

it.each([['ready', 's1', 'true'], ['connecting', undefined, 'false'], ['failed', undefined, 'false'], ['signedOut', undefined, 'true'], ['none', undefined, 'true']])(
  'regression: the ground stands whether or not the board is up (%s)', (state, sessionId, readable) => {
    h.auth.state = state;
    show();
    const { dataset } = screen.getByTestId('ground');
    expect([dataset.session, dataset.readable]).toEqual([sessionId, readable]);
  });

it('regression: the ground is in the selected project with no board up, so a session started there belongs to it', () => {
  h.auth.state = 'none';
  render(<HostedWorldBoard init={{ ...init, project: { id: 4, name: 'Apollo' } }} session={undefined} ports={ports} world={world} log={log} onState={vi.fn()} />);
  expect(screen.getByTestId('scope').dataset.project).toBe('Apollo');
  expect(screen.getByTestId('scope').contains(screen.getByTestId('ground'))).toBe(true);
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
