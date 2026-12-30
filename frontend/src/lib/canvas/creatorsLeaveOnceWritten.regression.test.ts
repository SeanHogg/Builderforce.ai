// @vitest-environment jsdom
/** Every creator that answers with a promise, handed to `leaveForBoard`: none is left for before its board is written. */
import { beforeEach, expect, it, vi } from 'vitest';

const world = vi.hoisted(() => ({ writing: null as Promise<void> | null, seed: vi.fn(async () => undefined) }));

vi.mock('@/lib/api', () => ({ fetchProject: vi.fn() }));
vi.mock('@/lib/builderforceApi', async (original) => ({ ...await original<typeof import('@/lib/builderforceApi')>(), creationSessionsApi: {} }));
vi.mock('@/lib/workspace/localFileStore', () => ({ seedLocalWorkspace: world.seed }));
vi.mock('@/lib/guestPromptCapture', () => ({ startGuestCreationSession: () => 'guest-board' }));
vi.mock('@/lib/pendingWork', () => ({
  createLocalCreationSession: () => 'workspace-board',
  createLocalStarterBoard: () => 'starter-board',
  isBoardBeingCreated: () => world.writing !== null,
  awaitBoardCreated: async () => { await world.writing; },
  reportStudioFailure: vi.fn(async () => undefined),
}));

const { leaveForBoard } = await import('./leaveForBoard');
const { startCreationSession } = await import('./startCreationSession');
const { canvasKitById, startAppKit } = await import('./startAppKit');
const { startMovieStarter } = await import('./startMovieStarter');

const creators: { door: string; make: () => Promise<{ sessionId: string }>; boardId: string }[] = [
  { door: 'a workspace member\'s prompt', make: () => startCreationSession({ prompt: 'A habit tracker', isAuthenticated: true, hasTenant: true, surface: 'landing' }), boardId: 'workspace-board' },
  { door: 'a guest\'s prompt', make: () => startCreationSession({ prompt: 'A habit tracker', isAuthenticated: false, hasTenant: false, surface: 'landing' }), boardId: 'guest-board' },
  { door: 'an app kit', make: () => startAppKit(canvasKitById('react-node')!), boardId: 'starter-board' },
  { door: 'the movie starter', make: () => startMovieStarter('Movie'), boardId: 'starter-board' },
];

let written: () => void;
beforeEach(() => {
  window.history.replaceState(null, '', '/create/new?prompt=x');
  world.writing = new Promise((resolve) => { written = resolve; });
});

it.each(creators)('regression: $door does not navigate before the board is written', async ({ make, boardId }) => {
  const go = vi.fn();
  const left = leaveForBoard(make(), ({ sessionId }) => go(sessionId));
  await new Promise((resolve) => { setTimeout(resolve, 0); });
  expect(go).not.toHaveBeenCalled();
  written();
  await expect(left).resolves.toBe(true);
  expect(go).toHaveBeenCalledWith(boardId);
});

it.each(creators)('regression: $door leaves someone who went to another page meanwhile where they are', async ({ make }) => {
  const go = vi.fn();
  const left = leaveForBoard(make(), go);
  window.history.pushState(null, '', '/settings');
  written();
  await expect(left).resolves.toBe(false);
  expect(go).not.toHaveBeenCalled();
});
