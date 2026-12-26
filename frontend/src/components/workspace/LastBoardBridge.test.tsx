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
}));

vi.mock('next/navigation', () => ({ usePathname: () => world.pathname, useRouter: () => ({ replace: world.replace }) }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: true, hasTenant: true }) }));
vi.mock('@/lib/pendingWork', () => ({
  createLocalCreationSession: () => 'fresh-board',
  listLocalCreationSessions: async () => [],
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
const mount = () => render(<ActiveCanvasProvider stageHosted><Stage /><LastBoardBridge /></ActiveCanvasProvider>);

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

  it.each([`/create/${OPENED}`, '/create/new', '/create/local'])('regression: restores nothing on %s, which brings its own board', async (pathname) => {
    world.pathname = pathname;
    world.remembered = { sessionId: RECENT, title: 'Older' };
    await act(async () => { mount(); });
    expect(stage.current?.active).toBeNull();
    expect(world.replace).not.toHaveBeenCalled();
  });
});
