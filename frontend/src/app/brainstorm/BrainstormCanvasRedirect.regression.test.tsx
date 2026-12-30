import { render, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { BrainstormCanvasRedirect } from './BrainstormCanvasRedirect';

const world = vi.hoisted(() => ({
  auth: { authReady: true, isAuthenticated: true, hasTenant: false },
  router: { replace: vi.fn() },
  create: vi.fn(() => 'board-1'),
  writing: null as Promise<void> | null,
}));

vi.mock('next/navigation', () => ({ useRouter: () => world.router, useSearchParams: () => new URLSearchParams(window.location.search) }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => world.auth }));
vi.mock('@/lib/builderforceApi', () => ({ creationSessionsApi: {} }));
vi.mock('@/lib/guestPromptCapture', () => ({ startGuestCreationSession: vi.fn() }));
vi.mock('@/lib/pendingWork', () => ({
  createLocalCreationSession: world.create,
  isBoardBeingCreated: () => world.writing !== null,
  awaitBoardCreated: async () => { await world.writing; },
  reportStudioFailure: vi.fn(async () => undefined),
}));

let written: () => void;
beforeEach(() => {
  world.auth = { authReady: true, isAuthenticated: true, hasTenant: false };
  world.router.replace.mockReset();
  world.create.mockClear();
  world.writing = new Promise((resolve) => { written = resolve; });
  window.history.replaceState(null, '', '/brainstorm?prompt=A+todo+app');
});

it('regression: an effect re-run while the board is being written makes no second board, and still opens the first', async () => {
  const { rerender } = render(<BrainstormCanvasRedirect />);
  world.auth = { ...world.auth, hasTenant: true };
  rerender(<BrainstormCanvasRedirect />);
  expect(world.create).toHaveBeenCalledTimes(1);
  expect(world.router.replace).not.toHaveBeenCalled();
  written();
  await waitFor(() => expect(world.router.replace).toHaveBeenCalledTimes(1));
  expect(world.router.replace).toHaveBeenCalledWith(expect.stringContaining('/create/board-1'));
});

it('regression: someone who went to another page meanwhile stays there', async () => {
  const { unmount } = render(<BrainstormCanvasRedirect />);
  unmount();
  window.history.replaceState(null, '', '/settings');
  written();
  await new Promise((resolve) => { setTimeout(resolve, 0); });
  expect(world.router.replace).not.toHaveBeenCalled();
});
