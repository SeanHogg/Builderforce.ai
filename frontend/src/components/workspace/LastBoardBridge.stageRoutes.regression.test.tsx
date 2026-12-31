import { useEffect } from 'react';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActiveCanvasProvider, useOptionalActiveCanvas } from '@/lib/canvas/ActiveCanvasContext';
import { LastBoardBridge } from './LastBoardBridge';

/*
 * regression: `/brainstorm?prompt=…` opens a board of its own, but the last board was restored over it while that board was
 * being opened. The shell then moved the page into its stage layout, which mounted the page again, so one link made two boards
 * with the same name.
 */

const world = vi.hoisted(() => ({ pathname: '/brainstorm', replace: vi.fn() }));
const LAST = '22222222-2222-4222-8222-222222222222';

vi.mock('next/navigation', () => ({ usePathname: () => world.pathname, useRouter: () => ({ replace: world.replace }) }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: true, hasTenant: true }) }));
vi.mock('@/lib/pendingWork', () => ({
  createLocalCreationSession: () => 'fresh-board',
  listLocalCreationSessions: () => Promise.resolve([]),
  reportStudioFailure: vi.fn(),
  fetchRecentCanvases: () => Promise.resolve([{ id: '22222222-2222-4222-8222-222222222222' }]),
  readLastCanvas: () => null,
}));

const stage: { current: ReturnType<typeof useOptionalActiveCanvas> } = { current: null };
function Stage() {
  const canvas = useOptionalActiveCanvas();
  useEffect(() => { stage.current = canvas; }, [canvas]);
  return null;
}
const page = () => <ActiveCanvasProvider stageHosted><Stage /><LastBoardBridge /></ActiveCanvasProvider>;

beforeEach(() => {
  world.replace.mockReset();
  sessionStorage.clear();
});
afterEach(cleanup);

describe('LastBoardBridge on a route that brings its own board', () => {
  it.each(['/brainstorm', '/media/11111111-1111-4111-8111-111111111111'])('regression: restores nothing on %s', async (pathname) => {
    world.pathname = pathname;
    await act(async () => { render(page()); });
    expect(stage.current?.active).toBeNull();
    expect(world.replace).not.toHaveBeenCalled();
  });

  it('regression: the page after it that needs a board still gets the last one', async () => {
    world.pathname = '/brainstorm';
    const { rerender } = render(page());
    await act(async () => undefined);
    world.pathname = '/settings';
    rerender(page());
    await waitFor(() => expect(stage.current?.active?.sessionId).toBe(LAST));
  });
});
