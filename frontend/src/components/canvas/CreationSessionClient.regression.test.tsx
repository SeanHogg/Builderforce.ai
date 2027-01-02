/** regression: what an address of a session opens, whoever the person is, and what stays of it on the way to other sessions and back. */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CanvasObject } from '@/domains/canvas/domain/canvasObject';
import { ActiveCanvasProvider, useOptionalActiveCanvas, type ActiveCanvasValue } from '@/lib/canvas/ActiveCanvasContext';
import { useBoardOnScreen } from '@/lib/canvas/BoardOnScreenContext';
import { CanvasTestValues } from '../creation-canvas/testing/CanvasTestValues';
import { useBoardAutosave } from '../creation-canvas/hooks/useBoardAutosave';
import { BoardProblemsProvider } from '../creation-canvas/worldBoard/boardProblems';

const state = vi.hoisted(() => ({
  pathname: '/create', signedIn: true, authReady: true, query: new URLSearchParams(),
  router: { push: vi.fn(), replace: vi.fn() }, bind: vi.fn(async (_id: string) => undefined), saved: [] as [string, number][],
}));

vi.mock('next/navigation', () => ({ usePathname: () => state.pathname, useRouter: () => state.router, useSearchParams: () => state.query }));
vi.mock('@/lib/AuthContext', () => {
  const auth = () => ({ isAuthenticated: state.signedIn, hasTenant: state.signedIn, authReady: state.authReady, tenant: state.signedIn ? { id: 'workspace' } : null });
  return { useAuth: auth, useOptionalAuth: auth };
});
vi.mock('@/lib/pendingWork', async (importOriginal) => ({ ...(await importOriginal<object>()), bindLocalBoard: state.bind, rememberLastCanvas: () => undefined }));
/** The other sessions of the ground are read from the workspace: not asked about here. */
vi.mock('@/lib/canvas/WorldSessionsContext', () => ({ WorldSessionsProvider: ({ children }: { children: ReactNode }) => children }));
vi.mock('@/components/TenantProjectSwitcher', () => ({ TenantProjectSwitcher: () => null }));
vi.mock('@/components/usePlanLimitWall', () => { const wall = { show: () => undefined }; return { usePlanLimitWall: () => wall }; });
vi.mock('./BoardMediaIssues', () => ({ BoardMediaIssues: () => null }));
vi.mock('./useBoardMediaIssues', () => ({ useBoardMediaIssues: () => ({ issues: [], retry: () => undefined }) }));
vi.mock('./useBoardSyncOutcome', () => ({ useBoardSyncOutcome: () => ({ planLimited: false }) }));
/** A board of one card, with the real autosave behind it. */
vi.mock('@/components/creation-canvas/CreationCanvas', () => ({
  CreationCanvas: (props: { sessionId: string; persistence: string }) => <Board {...props} />,
}));

import { CanvasStage } from './CanvasStage';
import CreationSessionClient from './CreationSessionClient';

const NO_EDGES: never[] = [];
const card = (x: number): CanvasObject => ({ id: 'note', type: 'creation', position: { x, y: 0 }, data: { kind: 'file', title: 'Note' } });

function Autosave({ ensureBoardSession }: { ensureBoardSession: unknown }) {
  useBoardAutosave({ ensureBoardSession } as never);
  return null;
}

function Board({ sessionId, persistence }: { sessionId: string; persistence: string }) {
  const [x, setX] = useState(0);
  const nodes = useMemo(() => [card(x)], [x]);
  const [own] = useState(() => ({
    boardState: { hydratedRef: { current: true }, lastSavedGraphRef: { current: '' }, viewportRef: { current: undefined }, t: (key: string) => key } as never,
    session: { canEdit: true, sessionId },
    sessionState: { timeline: [] } as never,
    ensureBoardSession: async () => ({
      commit: async (next: { board: { nodes: readonly CanvasObject[] } }) => {
        state.saved.push([sessionId, next.board.nodes[0]!.position.x]);
        return { written: 1, deleted: 0, conflicts: [], versions: {}, merged: {} };
      },
    }),
  }));
  const name = `${persistence}:${sessionId}`;
  return (
    <CanvasTestValues board={{ nodes, edges: NO_EDGES } as never} boardState={own.boardState} session={own.session} sessionState={own.sessionState}>
      <BoardProblemsProvider><Autosave ensureBoardSession={own.ensureBoardSession} /></BoardProblemsProvider>
      <button type="button" data-testid={name} data-board={name} data-on-screen={String(useBoardOnScreen())} onClick={() => setX(40)}>{x}</button>
    </CanvasTestValues>
  );
}

let canvas: ActiveCanvasValue;
function Probe() {
  const value = useOptionalActiveCanvas()!;
  useEffect(() => { canvas = value; });
  return null;
}

/** The shell, with the page of the address: a session's own page under `/create/<id>`, none of it on `/create`. */
function Shell() {
  const sessionId = /^\/create\/(.+)$/.exec(state.pathname)?.[1];
  return <ActiveCanvasProvider stageHosted>{sessionId && <CreationSessionClient key={sessionId} sessionId={sessionId} />}<CanvasStage /><Probe /></ActiveCanvasProvider>;
}

const settle = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
async function visit(pathname: string) {
  state.pathname = pathname;
  const page = render(<Shell />);
  await settle(400);
  return {
    again: async () => { page.rerender(<Shell />); await settle(); },
    go: async (to: string) => { state.pathname = to; page.rerender(<Shell />); await settle(); },
  };
}
const onScreen = () => [...document.querySelectorAll<HTMLElement>('[data-board][data-on-screen="true"]')].map((board) => board.dataset.board);
const edit = (board: string) => fireEvent.click(screen.getByTestId(board));
/** Saves of the edit; a board's first look is saved as it opened. */
const edits = () => state.saved.filter(([, x]) => x !== 0);

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(state, { pathname: '/create', signedIn: true, authReady: true, saved: [] });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks(); });

describe('a session opened by its own address', () => {
  it('regression: a direct visit enters it, and nothing else is opened', async () => {
    await visit('/create/a');
    expect(onScreen()).toEqual(['server:a']);
    expect(canvas.opened).toHaveLength(1);
    expect(state.router.replace).not.toHaveBeenCalled();
  });

  it('regression: it waits until it is known who the person is, and is then opened once', async () => {
    Object.assign(state, { authReady: false, signedIn: false });
    const { again } = await visit('/create/a');
    expect(canvas.opened).toHaveLength(0);
    Object.assign(state, { authReady: true, signedIn: true });
    await again();
    expect(canvas.opened.map(({ persistence }) => persistence)).toEqual(['server']);
  });

  it('regression: a guest\'s draft opens from this device, and no workspace is asked for it', async () => {
    state.signedIn = false;
    await visit('/create/a');
    expect(onScreen()).toEqual(['local:a']);
    expect(state.bind).not.toHaveBeenCalled();
  });

  it('regression: a draft claimed at sign-in stays at its address, with its last edit saved once and one board on screen', async () => {
    state.signedIn = false;
    const { again } = await visit('/create/a');
    edit('local:a');
    state.signedIn = true;
    await again();
    await settle(600);
    expect(onScreen()).toEqual(['server:a']);
    expect(edits()).toEqual([['a', 40]]);
    expect(state.bind.mock.calls).toEqual([['a']]);
    expect(state.router.replace).not.toHaveBeenCalled();
  });
});

describe('from session to session', () => {
  it('regression: an edit not yet saved is saved to its own session, once, whichever way the person goes', async () => {
    const { go } = await visit('/create');
    expect(onScreen()).toEqual([]);
    await go('/create/a');
    await settle(400);
    edit('server:a');
    await go('/create/b');
    expect(onScreen()).toEqual(['server:b']);
    expect(edits()).toEqual([['a', 40]]);
    await settle(400);
    // Back, and forward.
    await go('/create/a');
    expect(onScreen()).toEqual(['server:a']);
    expect(screen.getByTestId('server:a')).toHaveTextContent('40');
    await settle(400);
    await go('/create/b');
    await settle(400);
    expect(onScreen()).toEqual(['server:b']);
    expect(screen.getByTestId('server:b')).toHaveTextContent('0');
    expect(edits()).toEqual([['a', 40]]);
  });
});

describe('a board closed while its address is open', () => {
  const close = (sessionId: string) => act(() => canvas.closeBoard({ sessionId, persistence: 'server' }));

  it('regression: leaves the whole World, at its own address', async () => {
    await visit('/create/a');
    close('a');
    expect(state.router.replace.mock.calls).toEqual([['/create']]);
  });

  it('regression: and opens again when the person comes back to it', async () => {
    const { go } = await visit('/create/a');
    close('a');
    await go('/create');
    await go('/create/a');
    expect(onScreen()).toEqual(['server:a']);
    expect(state.router.replace).toHaveBeenCalledTimes(1);
  });

  it('a closed board that is not the one on show, and a switch of workspace, change no address', async () => {
    const { go } = await visit('/create/a');
    await go('/create/b');
    close('a');
    act(() => canvas.close());
    expect(state.router.replace).not.toHaveBeenCalled();
  });
});
