import { render, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import NewCreationSessionPage from './page';

const world = vi.hoisted(() => ({ router: { replace: vi.fn() }, writing: null as Promise<void> | null }));

vi.mock('next/navigation', () => ({ useRouter: () => world.router }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ authReady: true, isAuthenticated: true, hasTenant: true }) }));
vi.mock('@/lib/api', () => ({ fetchProject: vi.fn() }));
vi.mock('@/lib/guestRoomApi', () => ({ getActiveGuestRoom: () => null }));
vi.mock('@/lib/guestPromptCapture', () => ({ startGuestCreationSession: vi.fn() }));
vi.mock('@/lib/canvas/startModelStudioStarter', () => ({ modelStudioStarterHref: vi.fn(), modelStudioStarterProject: vi.fn() }));
vi.mock('@/components/model-studio/WebModelStudio', () => ({ WebModelStudio: () => null }));
vi.mock('@/components/guest/GuestRoomJoinCard', () => ({ GuestRoomJoinCard: () => null }));
vi.mock('@/lib/pendingWork', () => ({
  createLocalCreationSession: () => 'board-1',
  createLocalStarterBoard: vi.fn(),
  isBoardBeingCreated: () => world.writing !== null,
  awaitBoardCreated: async () => { await world.writing; },
  reportStudioFailure: vi.fn(async () => undefined),
}));

let written: () => void;
beforeEach(() => {
  world.router.replace.mockReset();
  world.writing = new Promise((resolve) => { written = resolve; });
  window.history.replaceState(null, '', '/create/new?compare=1&model=a&model=b');
});

it('regression: a model comparison link opens its board, both models kept', async () => {
  render(<NewCreationSessionPage />);
  written();
  await waitFor(() => expect(world.router.replace).toHaveBeenCalledTimes(1));
  expect(world.router.replace).toHaveBeenCalledWith('/create/board-1?compare=1&model=a&model=b');
});

it('regression: a page still showing whose address moved on goes to the library, never blank', async () => {
  render(<NewCreationSessionPage />);
  window.history.replaceState(null, '', '/create/new?prompt=another');
  written();
  await waitFor(() => expect(world.router.replace).toHaveBeenCalledWith('/create?filter=all'));
  expect(world.router.replace).toHaveBeenCalledTimes(1);
});

it('regression: someone who left the page meanwhile is not taken to the library', async () => {
  const { unmount } = render(<NewCreationSessionPage />);
  unmount();
  window.history.replaceState(null, '', '/settings');
  written();
  await new Promise((resolve) => { setTimeout(resolve, 0); });
  expect(world.router.replace).not.toHaveBeenCalled();
});
