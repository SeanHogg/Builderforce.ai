import { useEffect } from 'react';
import { act, render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ActiveCanvasProvider, useOptionalActiveCanvas, type ActiveCanvas } from '@/lib/canvas/ActiveCanvasContext';
import { LastBoardBridge } from './LastBoardBridge';

const world = vi.hoisted(() => ({
  pathname: '/settings',
  replace: vi.fn(),
  recent: vi.fn(),
  remembered: null as { sessionId: string; title: string } | null,
  signedIn: true,
  localBoards: vi.fn(),
}));

vi.mock('next/navigation', () => ({ usePathname: () => world.pathname, useRouter: () => ({ replace: world.replace }) }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: world.signedIn, hasTenant: world.signedIn }) }));
vi.mock('@/lib/pendingWork', () => ({
  createLocalCreationSession: () => 'fresh-board',
  listLocalCreationSessions: world.localBoards,
  reportStudioFailure: vi.fn(),
  fetchRecentCanvases: world.recent,
  readLastCanvas: () => world.remembered,
}));

const OPENED = '11111111-1111-4111-8111-111111111111';
const RECENT = '22222222-2222-4222-8222-222222222222';

const stage: { current: ReturnType<typeof useOptionalActiveCanvas> } = { current: null };
function Stage() {
  const canvas = useOptionalActiveCanvas();
  useEffect(() => { stage.current = canvas; }, [canvas]);
  return null;
}
const board = (sessionId: string): ActiveCanvas => ({
  sessionId, persistence: 'server', focusId: null, shareOpen: false, lens: 'canvas', surface: null, prompt: null, present: false, modelComparisonIds: [],
});
const page = () => <ActiveCanvasProvider stageHosted><Stage /><LastBoardBridge /></ActiveCanvasProvider>;
const mount = () => render(page());

/** The guest's boards on this device, answered when the test says so. */
function heldLocalRead(): (rows: Array<{ sessionId: string }>) => void {
  let answer: (rows: Array<{ sessionId: string }>) => void = () => undefined;
  world.localBoards.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
  return (rows) => answer(rows);
}

/** The recent-boards read, answered when the test says so. */
function heldRead(): (rows: Array<{ id: string }>) => void {
  let answer: (rows: Array<{ id: string }>) => void = () => undefined;
  world.recent.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
  return (rows) => answer(rows);
}

beforeEach(() => {
  world.pathname = '/settings';
  world.replace.mockReset();
  world.recent.mockReset();
  world.remembered = null;
  world.signedIn = true;
  world.localBoards.mockReset().mockResolvedValue([]);
  sessionStorage.clear();
});

describe('LastBoardBridge', () => {
  it('puts the most recent board under a page that has none', async () => {
    world.recent.mockResolvedValue([{ id: RECENT }]);
    mount();
    await waitFor(() => expect(stage.current?.active?.sessionId).toBe(RECENT));
  });

  it('regression: a board opened while the recent list loads is not replaced by an older one', async () => {
    const answer = heldRead();
    mount();
    act(() => stage.current?.open(board(OPENED)));
    await act(async () => answer([{ id: RECENT }]));
    expect(stage.current?.active?.sessionId).toBe(OPENED);
  });

  it('lands on the last board from the dashboard, once', async () => {
    world.pathname = '/dashboard';
    world.recent.mockResolvedValue([{ id: RECENT }]);
    const first = mount();
    await waitFor(() => expect(world.replace).toHaveBeenCalledWith(`/create/${RECENT}`));
    first.unmount();
    // The same tab opens the dashboard again: it stays the dashboard, with the board under it.
    stage.current = null;
    mount();
    await waitFor(() => expect(stage.current?.active?.sessionId).toBe(RECENT));
    expect(world.replace).toHaveBeenCalledTimes(1);
  });

  it('regression: a person who left the dashboard while the recent list loads is not pulled to a board', async () => {
    world.pathname = '/dashboard';
    const answer = heldRead();
    const { rerender } = mount();
    world.pathname = '/settings';
    rerender(page());
    await act(async () => answer([{ id: RECENT }]));
    expect(world.replace).not.toHaveBeenCalled();
    expect(stage.current?.active?.sessionId).toBe(RECENT);
  });

  describe.each([
    ['a signed-in person', true],
    ['a guest', false],
  ])('%s', (_who, signedIn) => {
    /** The read of whoever is here: held once, and answering the last board from then on. */
    const held = () => {
      const answer = signedIn ? heldRead() : heldLocalRead();
      return () => act(async () => {
        answer([{ id: RECENT, sessionId: RECENT }]);
        world.recent.mockResolvedValue([{ id: RECENT }]);
        world.localBoards.mockResolvedValue([{ sessionId: RECENT }]);
      });
    };
    beforeEach(() => { world.signedIn = signedIn; });

    it('regression: a read that was not used is asked again on the next page that needs a board', async () => {
      const answer = held();
      const { rerender } = mount();
      world.pathname = '/create/new';
      rerender(page());
      await answer();
      expect(stage.current?.active).toBeNull();
      world.pathname = '/settings';
      rerender(page());
      await waitFor(() => expect(stage.current?.active?.sessionId).toBe(RECENT));
    });

    it('regression: a board closed on purpose stays closed, also after a read that was not used', async () => {
      const answer = held();
      const { rerender } = mount();
      act(() => stage.current?.open(board(OPENED)));
      await answer();
      await act(async () => stage.current?.close());
      world.pathname = '/insights';
      await act(async () => rerender(page()));
      expect(stage.current?.active).toBeNull();
    });
  });

  it('regression: a guest who has gone to a page that is not a panel gets no board there', async () => {
    world.signedIn = false;
    const answer = heldLocalRead();
    const { rerender } = mount();
    world.pathname = '/blog';
    rerender(page());
    await act(async () => answer([{ sessionId: RECENT }]));
    expect(stage.current?.active).toBeNull();
  });

  it('regression: a signed-in read that answers after sign-out opens no server board; the guest\'s own is restored', async () => {
    const answer = heldRead();
    const guestAnswer = heldLocalRead();
    const { rerender } = mount();
    world.signedIn = false;
    await act(async () => rerender(page()));
    await act(async () => answer([{ id: RECENT }]));
    expect(stage.current?.active).toBeNull();
    await act(async () => guestAnswer([{ sessionId: OPENED }]));
    expect(stage.current?.active).toMatchObject({ sessionId: OPENED, persistence: 'local' });
  });

  it('regression: a guest read that answers after sign-in opens no local board; the account\'s last one is restored', async () => {
    world.signedIn = false;
    const answer = heldLocalRead();
    const accountAnswer = heldRead();
    const { rerender } = mount();
    world.signedIn = true;
    await act(async () => rerender(page()));
    await act(async () => answer([{ sessionId: OPENED }]));
    expect(stage.current?.active).toBeNull();
    await act(async () => accountAnswer([{ id: RECENT }]));
    expect(stage.current?.active).toMatchObject({ sessionId: RECENT, persistence: 'server' });
  });

  it.each([`/create/${OPENED}`, '/create/new', '/create/local'])('regression: restores nothing on %s, which brings its own board', async (pathname) => {
    world.pathname = pathname;
    world.remembered = { sessionId: RECENT, title: 'Older' };
    await act(async () => { mount(); });
    expect(stage.current?.active).toBeNull();
    expect(world.replace).not.toHaveBeenCalled();
  });
});
