// @vitest-environment jsdom
/**
 * Renaming the open session while the menu's own read of the device lags the server's list: the board was
 * taken for one the device does not hold, so its name went to the server alone and the replica kept the old one.
 */
import { fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { useToast } from '@/components/ToastProvider';
import { ApiRequestError } from '@/lib/apiClient';
import { ApiTransportError } from '@/lib/errors/transportFailure';

const world = vi.hoisted(() => ({
  session: { hasTenant: true, authReady: true, tenant: { id: 't1' }, user: { id: 'me' } },
  update: vi.fn<(boardId: string, patch: { title?: string }) => Promise<{ title?: string } | undefined>>(),
  rest: vi.fn<(boardId: string, patch: { title?: string }) => Promise<unknown>>(),
  report: vi.fn(async () => undefined),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/create/fresh' }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => world.session, useOptionalAuth: () => world.session }));
vi.mock('@/lib/ProjectScopeContext', () => ({ useOptionalProjectScope: () => null }));
vi.mock('@/lib/builderforceApi', () => ({ creationSessionsApi: { update: (boardId: string, patch: { title?: string }) => world.rest(boardId, patch) } }));
vi.mock('@/lib/canvas/ActiveCanvasContext', () => ({ useOptionalActiveCanvas: () => null }));
// The default name as a person reads it in English.
vi.mock('@/lib/useSessionName', async () => {
  const { givenBoardName } = await import('@builderforce/creation-canvas-contract');
  const nameOf = (title: unknown) => givenBoardName(title) ?? 'Untitled session';
  return { useSessionName: () => nameOf };
});
vi.mock('./useNewCanvas', () => ({ useNewCanvas: () => ({ newCanvas: () => true }) }));
vi.mock('@/lib/pendingWork', () => ({
  fetchRecentCanvases: async () => [{ id: 'fresh', title: 'Untitled session', lastActivityAt: '2026-12-31T00:00:00.000Z' }],
  invalidateRecentCanvases: vi.fn(),
  listPendingDrafts: async () => [],
  // The device's list has not caught up: only the server names the board.
  listWorkspaceBoards: async () => [],
  updateLocalCreationSession: world.update,
  recordServerTitle: vi.fn(async () => undefined),
  reportStudioFailure: world.report,
}));

const { SessionRows } = await import('./SessionRows');

const NOTE = 'builderforce:create:rename:t1:me:fresh';

async function renameTo(title: string) {
  render(<SessionRows />);
  const input = await screen.findByTestId('canvas-session-title');
  fireEvent.change(input, { target: { value: title } });
  fireEvent.blur(input);
  return input;
}

beforeEach(() => {
  sessionStorage.clear();
  world.update.mockReset().mockResolvedValue(undefined);
  world.rest.mockReset().mockImplementation(async (_boardId, { title }) => ({ title }));
  world.report.mockClear();
});

it('regression: a board only the server\'s list names is renamed on the device when the store holds it', async () => {
  const input = await renameTo('Named');
  await waitFor(() => expect(sessionStorage.getItem(NOTE)).toBeNull());
  expect(world.update.mock.calls).toEqual([['fresh', { title: 'Named' }]]);
  expect(world.rest).not.toHaveBeenCalled();
  expect(input).toHaveValue('Named');
});

it('regression: a board the device does not hold is renamed on the server', async () => {
  world.update.mockResolvedValue({});
  const input = await renameTo('Named');
  await waitFor(() => expect(world.rest.mock.calls).toEqual([['fresh', { title: 'Named' }]]));
  await waitFor(() => expect(sessionStorage.getItem(NOTE)).toBeNull());
  expect(input).toHaveValue('Named');
  expect(world.report).not.toHaveBeenCalled();
});

it('regression: a name the server refuses is reported, and the board shows the one it kept', async () => {
  const refusal = new ApiRequestError('Session not found or not editable', 404);
  world.update.mockResolvedValue({});
  world.rest.mockRejectedValue(refusal);
  const input = await renameTo('Named');
  await waitFor(() => expect(world.report).toHaveBeenCalledWith('useBoardRenames.rename', refusal));
  await waitFor(() => expect(input).toHaveValue('Untitled session'));
  expect(sessionStorage.getItem(NOTE)).toBeNull();
  // Kept nowhere, so typing it again is a new rename.
  fireEvent.change(input, { target: { value: 'Named' } });
  fireEvent.blur(input);
  await waitFor(() => expect(world.rest).toHaveBeenCalledTimes(2));
});

it('regression: typed back to the name of a session nobody named, the board shows the name it kept, and nothing is asked or reported', async () => {
  const input = await renameTo('Unbenannte Sitzung');
  await waitFor(() => expect(input).toHaveValue('Untitled session'));
  expect(sessionStorage.getItem(NOTE)).toBeNull();
  expect(world.update).not.toHaveBeenCalled();
  expect(world.rest).not.toHaveBeenCalled();
  expect(world.report).not.toHaveBeenCalled();
});

it('regression: a board that keeps its name says why, and one that takes the new name says nothing', async () => {
  const { info } = renderHook(useToast).result.current;
  vi.mocked(info).mockClear();
  const input = await renameTo('Unbenannte Sitzung');
  await waitFor(() => expect(info).toHaveBeenCalledWith('sessions.nameKept Unbenannte Sitzung'));
  fireEvent.change(input, { target: { value: 'Named' } });
  fireEvent.blur(input);
  await waitFor(() => expect(world.update).toHaveBeenCalledTimes(1));
  expect(info).toHaveBeenCalledTimes(1);
});

it('regression: a rename cut off before the server answered is finished by the next page', async () => {
  world.update.mockResolvedValue({});
  sessionStorage.setItem(NOTE, JSON.stringify({ previous: 'Untitled session', title: 'Named' }));
  render(<SessionRows />);
  await waitFor(() => expect(world.rest.mock.calls).toEqual([['fresh', { title: 'Named' }]]));
  await waitFor(() => expect(sessionStorage.getItem(NOTE)).toBeNull());
  expect(screen.getByTestId('canvas-session-title')).toHaveValue('Named');
});

it('regression: a name the server never answered for stays shown, and is left to the next page', async () => {
  const unanswered = new ApiTransportError('offline', '/api/creation-sessions/fresh', 'PATCH');
  world.update.mockResolvedValue({});
  world.rest.mockRejectedValue(unanswered);
  const input = await renameTo('Named');
  await waitFor(() => expect(world.report).toHaveBeenCalledWith('useBoardRenames.rename', unanswered));
  expect(input).toHaveValue('Named');

  vi.resetModules();
  const nextPage = await import('@/lib/canvas/boardRenames');
  expect(nextPage.titleWithRename('t1:me', 'fresh', 'Untitled session')).toBe('Named');
  expect(nextPage.renameToReplay('t1:me', 'fresh', 'Untitled session')).toMatchObject({ title: 'Named' });
});
