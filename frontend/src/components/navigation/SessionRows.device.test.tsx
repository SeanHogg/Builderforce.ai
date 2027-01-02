// @vitest-environment jsdom
/** The sessions under Idea come from the device's replica as well as the server: a board made a moment ago, or offline, is listed. */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { autoHue, sessionTone } from '@builderforce/creation-canvas-contract';

const world = vi.hoisted(() => ({
  pathname: '/dashboard',
  server: [] as Array<{ id: string; title: string; lastActivityAt: string; preview?: { objectCount: number } }>,
  drafts: [] as Array<{ sessionId: string; title: string; updatedAt: string }>,
  workspace: [] as Array<{ sessionId: string; title: string; updatedAt: string; projectIds?: number[] }>,
  push: vi.fn(),
  hasTenant: true,
  project: null as null | { currentProjectId: number },
  stage: null as null | { active?: { sessionId: string }; works?: (sessionId?: string) => boolean; closeBoard?: (board: unknown) => void },
  newCanvas: vi.fn(() => true),
  confirm: vi.fn(async (_question: unknown) => true),
}));

vi.mock('./useNewCanvas', () => ({ useNewCanvas: (onNavigate?: () => void) => ({ newCanvas: () => { onNavigate?.(); return world.newCanvas(); } }) }));
vi.mock('@/components/ConfirmProvider', () => ({ useConfirm: () => world.confirm }));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: world.push }), usePathname: () => world.pathname }));
vi.mock('@/lib/AuthContext', () => {
  const session = { get hasTenant() { return world.hasTenant; }, authReady: true, tenant: null, user: null };
  return { useAuth: () => session, useOptionalAuth: () => session };
});
vi.mock('@/lib/ProjectScopeContext', () => ({ useOptionalProjectScope: () => world.project }));
vi.mock('@/lib/builderforceApi', () => ({ creationSessionsApi: { update: vi.fn() } }));
vi.mock('@/lib/canvas/ActiveCanvasContext', () => ({ useOptionalActiveCanvas: () => world.stage }));
vi.mock('@/lib/pendingWork', () => ({
  fetchRecentCanvases: async () => world.server,
  invalidateRecentCanvases: vi.fn(),
  listPendingDrafts: async () => world.drafts,
  listWorkspaceBoards: async () => world.workspace,
  updateLocalCreationSession: vi.fn(async () => undefined),
  reportStudioFailure: vi.fn(async () => undefined),
}));

const { SessionRows } = await import('./SessionRows');
const { noteSessionHues } = await import('@/lib/canvas/sessionHues');
const { clearActiveCanvasSync, setActiveCanvasSync } = await import('@/lib/activeCanvasSyncStatus');

const entry = (id: string, title: string) => ({ sessionId: id, title, updatedAt: '2026-11-25T00:00:00.000Z' });
const onServer = (id: string, title: string) => ({ id, title, lastActivityAt: '2026-11-25T00:00:00.000Z' });

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  Object.assign(world, { pathname: '/dashboard', server: [], drafts: [], workspace: [], hasTenant: true, project: null, stage: null });
});

describe('the sessions of the device and of the server', () => {
  it('uses the staged board on the offline shell and journals a rename despite a stale server row', async () => {
    const { updateLocalCreationSession } = await import('@/lib/pendingWork');
    const { creationSessionsApi } = await import('@/lib/builderforceApi');
    world.stage = { active: { sessionId: 'held' } };
    world.pathname = '/create/local';
    world.workspace = [entry('held', 'New local title')];
    world.server = [{ id: 'held', title: 'Old server title', lastActivityAt: '2026-11-24T00:00:00Z' }];
    render(<SessionRows />);
    const input = await screen.findByDisplayValue('New local title');
    fireEvent.change(input, { target: { value: 'Later edit' } });
    fireEvent.blur(input);
    expect(updateLocalCreationSession).toHaveBeenCalledWith('held', { title: 'Later edit' });
    expect(creationSessionsApi.update).not.toHaveBeenCalled();
  });

  it('recovers a blur interrupted by reload and removes only the acknowledged title', async () => {
    const { updateLocalCreationSession } = await import('@/lib/pendingWork');
    const key = 'builderforce:create:rename:guest:reloaded';
    world.pathname = '/create/reloaded';
    world.drafts = [entry('reloaded', 'Original')];
    sessionStorage.setItem(key, JSON.stringify({ previous: 'Original', title: 'After blur' }));
    render(<SessionRows />);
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
    render(<SessionRows />);
    expect(await screen.findByDisplayValue('Newer')).toBeVisible();
    expect(sessionStorage.getItem(key)).toBeNull();
  });

  it('lists a board the server has not heard of yet, from the device', async () => {
    world.workspace = [entry('just-made', 'Just made')];
    render(<SessionRows />);
    expect(await screen.findByRole('link', { name: /Just made/ })).toHaveAttribute('href', '/create/just-made');
  });

  it('lists a board once when both the server and the device hold it', async () => {
    world.server = [onServer('both', 'Both')];
    world.workspace = [entry('both', 'Both'), entry('only-here', 'Only here')];
    render(<SessionRows />);
    await screen.findByRole('link', { name: /Only here/ });
    await waitFor(() => expect(screen.getAllByRole('link', { name: /Both/ })).toHaveLength(1));
  });

  it('marks an unbound draft as a draft, and lists it offline with no server list at all', async () => {
    world.drafts = [entry('draft-1', 'Guest draft')];
    render(<SessionRows />);
    const link = await screen.findByRole('link', { name: /Guest draft/ });
    expect(link.textContent).toContain('sessions.draft');
    expect(link).toHaveAttribute('title', 'sessions.draftHint');
  });

  it('regression: lists Create first, which is the menu\'s one New, then the library', async () => {
    world.project = { currentProjectId: 12 };
    const onNavigate = vi.fn();
    const { container } = render(<SessionRows onNavigate={onNavigate} />);
    expect(await screen.findByRole('link', { name: 'nav.rail.allSessions' })).toHaveAttribute('href', '/create?filter=all');
    expect([...container.querySelectorAll('.nav-item')].map((row) => row.getAttribute('data-label'))).toEqual(['nav.group.create', 'nav.rail.allSessions']);
    expect(screen.getAllByRole('button')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'nav.group.create' }));
    expect(world.newCanvas).toHaveBeenCalledTimes(1);
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });

  it('regression: All sessions opens without a question while a board works: the stage keeps it, so nothing stops', async () => {
    Object.assign(world, { pathname: '/create/held', stage: { active: { sessionId: 'held' }, works: () => true } });
    const onNavigate = vi.fn();
    render(<SessionRows onNavigate={onNavigate} />);
    fireEvent.click(await screen.findByRole('link', { name: 'nav.rail.allSessions' }));
    expect(world.confirm).not.toHaveBeenCalled();
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });

  it('lists a device board tied to the chosen project before the others, with no server list', async () => {
    world.project = { currentProjectId: 12 };
    world.workspace = [entry('other', 'Other'), { ...entry('offline-tied', 'Offline tied'), projectIds: [12] }];
    render(<SessionRows />);
    await screen.findByRole('link', { name: /Offline tied/ });
    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/create?filter=all', '/create/offline-tied', '/create/other']);
  });
});

describe('a session\'s dot', () => {
  const dotOf = async (name: RegExp) => (await screen.findByRole('link', { name })).querySelector<HTMLElement>('.nav-item__dot')!.style.background;
  const asDrawn = (hue: number) => { const el = document.createElement('i'); el.style.background = sessionTone(hue); return el.style.background; };

  it('regression: has the colour of the session\'s area in the World, the one somebody gave it or the one its id gives', async () => {
    world.drafts = [entry('given', 'Given'), entry('own', 'Own')];
    render(<SessionRows />);
    expect(await dotOf(/Given/)).toBe(asDrawn(autoHue('given')));
    act(() => noteSessionHues(new Map([['given', 200]])));
    expect(await dotOf(/Given/)).toBe(asDrawn(200));
    expect(await dotOf(/Own/)).toBe(asDrawn(autoHue('own')));
    expect(asDrawn(200)).not.toBe('');
  });
});

describe('the open session\'s row', () => {
  const open = async () => {
    world.pathname = '/create/held';
    render(<SessionRows />);
    return (await screen.findByTestId('canvas-session-title')).closest<HTMLElement>('.nav-session')!;
  };

  it('is marked, holds its name and its objects, and is no link to itself', async () => {
    world.server = [{ ...onServer('held', 'Held'), preview: { objectCount: 4 } }];
    const row = await open();
    expect(row).toHaveAttribute('aria-current', 'page');
    expect(row.querySelector('.nav-item__dot')).not.toBeNull();
    expect(row.querySelector('.nav-item__end')).toHaveTextContent('4');
    expect(within(row).getByRole('textbox', { name: 'sessions.renameAria' })).toHaveValue('Held');
    expect(screen.queryByRole('link', { name: /Held/ })).toBeNull();
  });

  it.each([['online', 'synced'], ['offline', 'offlineRetry'], ['reconnecting', 'reconnecting'], ['connecting', 'connecting']] as const)('regression: says when it is %s', async (state, label) => {
    world.server = [onServer('held', 'Held')];
    const row = await open();
    expect(within(row).queryByRole('status')).toBeNull();
    act(() => setActiveCanvasSync('another', state));
    expect(within(row).queryByRole('status')).toBeNull();
    act(() => setActiveCanvasSync('held', state));
    expect(within(row).getByRole('status')).toHaveTextContent(`sessions.${label}`);
    act(() => clearActiveCanvasSync('held'));
  });

  it('regression: is still said to be a draft while it is open', async () => {
    world.hasTenant = false;
    world.drafts = [entry('held', 'Held')];
    expect(await open()).toHaveTextContent('sessions.draft');
  });

  it.each([[true, 'server'], [false, 'local']])('regression: is put away, which opens All sessions (workspace: %s)', async (hasTenant, persistence) => {
    world.hasTenant = hasTenant;
    world.workspace = [entry('held', 'Held')];
    const closeBoard = vi.fn();
    world.stage = { closeBoard, works: () => false };
    const row = await open();
    fireEvent.click(within(row).getByRole('button', { name: 'sessions.closeAria' }));
    expect(world.push).toHaveBeenCalledWith('/create?filter=all');
    expect(closeBoard).toHaveBeenCalledWith({ sessionId: 'held', persistence });
    expect(world.confirm).not.toHaveBeenCalled();
  });

  it('regression: putting away a session an agent or Brain works in asks first, and stays when the person declines', async () => {
    world.workspace = [entry('held', 'Held')];
    const closeBoard = vi.fn();
    world.stage = { closeBoard, works: (sessionId) => sessionId === 'held' };
    world.confirm.mockResolvedValueOnce(false);
    const close = within(await open()).getByRole('button', { name: 'sessions.closeAria' });
    await act(async () => { fireEvent.click(close); });
    expect(world.confirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'sessions.stopWork.title' }));
    expect(closeBoard).not.toHaveBeenCalled();
    expect(world.push).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(close); });
    expect(closeBoard).toHaveBeenCalledOnce();
  });

  it('offers no way to put it away where there is no stage', async () => {
    world.server = [onServer('held', 'Held')];
    expect(within(await open()).queryByRole('button')).toBeNull();
  });
});
