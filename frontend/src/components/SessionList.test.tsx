// @vitest-environment jsdom
/** The rail's Recents come from the device's replica as well as the server: a board made a moment ago, or offline, is listed. */
import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const world = vi.hoisted(() => ({
  pathname: '/dashboard',
  server: [] as Array<{ id: string; title: string; lastActivityAt: string }>,
  drafts: [] as Array<{ sessionId: string; title: string; updatedAt: string }>,
  workspace: [] as Array<{ sessionId: string; title: string; updatedAt: string }>,
  push: vi.fn(),
  project: null as null | { currentProjectId: number; currentProject: { id: number; name: string } },
  serverCreate: vi.fn(),
  created: vi.fn(() => 'made-on-device'),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: world.push }), usePathname: () => world.pathname }));
vi.mock('@/components/ToastProvider', () => ({ useToast: () => ({ warning: vi.fn() }) }));
vi.mock('@/lib/AuthContext', () => {
  const session = { hasTenant: true, authReady: true, tenant: null, user: null };
  return { useAuth: () => session, useOptionalAuth: () => session };
});
vi.mock('@/lib/ProjectScopeContext', () => ({ useOptionalProjectScope: () => world.project }));
vi.mock('@/lib/builderforceApi', () => ({ creationSessionsApi: { create: world.serverCreate, update: vi.fn() } }));
vi.mock('@/lib/canvas/ActiveCanvasContext', () => ({ useOptionalActiveCanvas: () => null }));
vi.mock('@/components/canvas/CanvasSyncBadge', () => ({ CanvasSyncBadge: () => null }));
vi.mock('@/lib/guestPromptCapture', () => ({ startGuestCreationSession: vi.fn(() => 'guest') }));
vi.mock('@/lib/pendingWork', () => ({
  fetchRecentCanvases: async () => world.server,
  invalidateRecentCanvases: vi.fn(),
  listPendingDrafts: async () => world.drafts,
  listWorkspaceBoards: async () => world.workspace,
  updateLocalCreationSession: vi.fn(async () => undefined),
  createLocalCreationSession: world.created,
  reportStudioFailure: vi.fn(async () => undefined),
}));

const { SessionList } = await import('./SessionList');

const entry = (id: string, title: string) => ({ sessionId: id, title, updatedAt: '2026-11-25T00:00:00.000Z' });

beforeEach(() => {
  world.pathname = '/dashboard';
  world.server = [];
  world.drafts = [];
  world.workspace = [];
  world.push.mockReset();
  world.project = null;
  world.serverCreate.mockReset();
  world.created.mockClear();
});

describe('SessionList from the replica', () => {
  it('uses the staged board on the offline shell and journals a rename despite a stale server row', async () => {
    const { fireEvent } = await import('@testing-library/react');
    const { updateLocalCreationSession } = await import('@/lib/pendingWork');
    const { creationSessionsApi } = await import('@/lib/builderforceApi');
    const context = await import('@/lib/canvas/ActiveCanvasContext');
    const stage = vi.spyOn(context, 'useOptionalActiveCanvas').mockReturnValue({
      active: { sessionId: 'held' },
    } as ReturnType<typeof context.useOptionalActiveCanvas>);
    try {
      world.pathname = '/create/local';
      world.workspace = [entry('held', 'New local title')];
      world.server = [{ id: 'held', title: 'Old server title', lastActivityAt: '2026-11-24T00:00:00Z' }];
      render(<SessionList />);
      const input = await screen.findByDisplayValue('New local title');
      fireEvent.change(input, { target: { value: 'Later edit' } });
      fireEvent.blur(input);
      expect(updateLocalCreationSession).toHaveBeenCalledWith('held', { title: 'Later edit' });
      expect(creationSessionsApi.update).not.toHaveBeenCalled();
    } finally {
      stage.mockRestore();
    }
  });

  it('recovers a blur interrupted by reload and removes only the acknowledged title', async () => {
    const { updateLocalCreationSession } = await import('@/lib/pendingWork');
    const key = 'builderforce:create:rename:guest:reloaded';
    world.pathname = '/create/reloaded';
    world.drafts = [entry('reloaded', 'Original')];
    sessionStorage.setItem(key, JSON.stringify({ previous: 'Original', title: 'After blur' }));
    render(<SessionList />);
    expect(await screen.findByDisplayValue('After blur')).toBeVisible();
    expect(updateLocalCreationSession).toHaveBeenCalledWith('reloaded', { title: 'After blur' });
    await waitFor(() => expect(sessionStorage.getItem(key)).toBeNull());
  });

  it('shows a newer server rename over an older device copy', async () => {
    const key = 'builderforce:create:rename:guest:held';
    sessionStorage.setItem(key, JSON.stringify({ previous: 'Older', title: 'Interrupted' }));
    world.pathname = '/create/held';
    world.workspace = [entry('held', 'Older')];
    world.server = [{ id: 'held', title: 'Newer', lastActivityAt: '2026-11-26T00:00:00Z' }];
    render(<SessionList />);
    expect(await screen.findByDisplayValue('Newer')).toBeVisible();
    expect(sessionStorage.getItem(key)).toBeNull();
  });

  it('lists a board the server has not heard of yet, from the device', async () => {
    world.workspace = [entry('just-made', 'Just made')];
    render(<SessionList />);
    const link = await screen.findByRole('link', { name: /Just made/ });
    expect(link).toHaveAttribute('href', '/create/just-made');
  });

  it('lists a board once when both the server and the device hold it', async () => {
    world.server = [{ id: 'both', title: 'Both', lastActivityAt: '2026-11-25T00:00:00.000Z' }];
    world.workspace = [entry('both', 'Both'), entry('only-here', 'Only here')];
    render(<SessionList />);
    await screen.findByRole('link', { name: /Only here/ });
    await waitFor(() => expect(screen.getAllByRole('link', { name: /Both/ })).toHaveLength(1));
  });

  it('marks an unbound draft as a draft, and lists it offline with no server list at all', async () => {
    world.drafts = [entry('draft-1', 'Guest draft')];
    render(<SessionList />);
    const link = await screen.findByRole('link', { name: /Guest draft/ });
    expect(link.textContent).toContain('sessions.draft');
  });

  it('regression: no longer owns "new canvas" (it moved to the rail top) and links to the library instead', async () => {
    world.project = { currentProjectId: 12, currentProject: { id: 12, name: 'Apollo' } };
    render(<SessionList />);
    expect(await screen.findByRole('link', { name: /sessions.manage/ })).toHaveAttribute('href', '/create');
    expect(screen.queryByRole('button', { name: /sessions.newCanvas/ })).toBeNull();
    expect(world.created).not.toHaveBeenCalled();
  });

  it('lists a device board tied to the scoped project under "tied", with no server list', async () => {
    world.project = { currentProjectId: 12, currentProject: { id: 12, name: 'Apollo' } };
    world.workspace = [{ ...entry('offline-tied', 'Offline tied'), projectIds: [12] } as ReturnType<typeof entry>, entry('other', 'Other')];
    render(<SessionList />);
    await screen.findByRole('link', { name: /Offline tied/ });
    expect(screen.getByText('sessions.tiedToProject')).toBeInTheDocument();
  });
});
