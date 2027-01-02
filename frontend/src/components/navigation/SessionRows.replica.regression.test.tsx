// @vitest-environment jsdom
/**
 * The menu and the library both follow the replica.
 *  - A rename cut off by leaving the page was finished only when that same board was opened again; the
 *    library kept the old name until then.
 *  - A board first written once it was on screen (`/create/local`) never became the menu's open session.
 */
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

interface Row { sessionId: string; title: string; updatedAt: string }

const world = vi.hoisted(() => ({
  pathname: '/create',
  stage: null as null | { active: { sessionId: string } },
  session: { hasTenant: false, authReady: true, tenant: null as null | { id: string }, user: null as null | { id: string } },
  drafts: [] as Row[],
  workspace: [] as Row[],
  server: [] as Array<{ id: string; title: string; lastActivityAt: string }>,
  listeners: new Set<() => void>(),
  reads: 0,
  update: vi.fn<(boardId: string, patch: { title?: string }) => Promise<void>>(),
  report: vi.fn(async () => undefined),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => world.pathname }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => world.session, useOptionalAuth: () => world.session }));
vi.mock('@/lib/ProjectScopeContext', () => ({ useOptionalProjectScope: () => null }));
vi.mock('@/lib/builderforceApi', () => ({ creationSessionsApi: { update: vi.fn() } }));
vi.mock('@/lib/canvas/ActiveCanvasContext', () => ({ useOptionalActiveCanvas: () => world.stage }));
vi.mock('@/lib/localFirst/studioBoot', () => ({
  studioBootStarted: () => true,
  whenStudioRuntimeBooted: async () => ({
    store: { subscribe: (listener: () => void) => { world.listeners.add(listener); return () => { world.listeners.delete(listener); }; } },
  }),
}));
// The default name as a person reads it in English.
vi.mock('@/lib/useSessionName', async () => {
  const { givenBoardName } = await import('@builderforce/creation-canvas-contract');
  const nameOf = (title: unknown) => givenBoardName(title) ?? 'Untitled session';
  return { useSessionName: () => nameOf };
});
vi.mock('./useNewCanvas', () => ({ useNewCanvas: () => ({ newCanvas: () => true }) }));
vi.mock('@/lib/pendingWork', () => ({
  fetchRecentCanvases: async () => world.server,
  invalidateRecentCanvases: vi.fn(),
  listPendingDrafts: async () => { world.reads += 1; return world.drafts.map((board) => ({ ...board })); },
  listWorkspaceBoards: async () => [...world.workspace],
  readHeldBoardNodes: async () => ({ nodes: new Map(), failed: [] }),
  subscribeDraftBound: () => () => undefined,
  updateLocalCreationSession: world.update,
  reportStudioFailure: world.report,
}));

const { SessionRows } = await import('./SessionRows');
const { PendingRenames } = await import('./PendingRenames');
const { useDeviceBoards } = await import('../creation-canvas/library/useDeviceBoardCards');
const { useRecentBoards } = await import('./useRecentBoards');
const { useHeldWorkspaceBoards } = await import('./heldBoardTitles');
const { adoptRename } = await import('@/lib/canvas/boardRenames');

/** What the library lists, by its own read of the replica. */
function Library() {
  return <ul>{useDeviceBoards().cards.map((card) => <li key={card.key}>{card.title}</li>)}</ul>;
}

const row = (sessionId: string, title: string): Row => ({ sessionId, title, updatedAt: '2026-12-30T10:00:00.000Z' });
const committed = () => { for (const listener of [...world.listeners]) listener(); };
const keyOf = (owner: string, boardId: string) => `builderforce:create:rename:${owner}:${boardId}`;
const leave = (owner: string, boardId: string, previous: string, title: string) => sessionStorage.setItem(keyOf(owner, boardId), JSON.stringify({ previous, title }));

beforeEach(() => {
  sessionStorage.clear();
  world.pathname = '/create';
  world.stage = null;
  world.session = { hasTenant: false, authReady: true, tenant: null, user: null };
  world.drafts = [];
  world.workspace = [];
  world.server = [];
  world.listeners.clear();
  world.report.mockClear();
  world.update.mockReset().mockImplementation(async (boardId, { title }) => {
    const rename = (rows: Row[]) => rows.map((board) => (board.sessionId === boardId && title ? { ...board, title } : board));
    world.drafts = rename(world.drafts);
    world.workspace = rename(world.workspace);
    committed();
  });
});

describe('regression: a rename the page was left before saving', () => {
  it('regression: is finished on a page where the board is not open, and the library shows the new name', async () => {
    world.drafts = [row('held', 'Old name'), row('other', 'Other')];
    leave('guest', 'held', 'Old name', 'New name');
    render(<><Library /><SessionRows /></>);
    expect(await screen.findByRole('link', { name: /New name/ })).toHaveAttribute('href', '/create/held');
    await waitFor(() => expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['New name', 'Other']));
    expect(world.update.mock.calls).toEqual([['held', { title: 'New name' }]]);
    expect(sessionStorage.getItem(keyOf('guest', 'held'))).toBeNull();
  });

  it('regression: is finished while no session is listed in the menu too', async () => {
    world.drafts = [row('held', 'Old name')];
    leave('guest', 'held', 'Old name', 'New name');
    render(<><Library /><PendingRenames /></>);
    expect(await screen.findByText('New name')).toBeInTheDocument();
  });

  it('regression: is noticed by the narrow rail when a bind hands it over, without a render of the sidebar', async () => {
    world.session = { hasTenant: true, authReady: true, tenant: { id: 't1' }, user: { id: 'me' } };
    world.workspace = [row('bound', 'Old name')];
    leave('guest', 'bound', 'Old name', 'New name');
    render(<PendingRenames />);
    expect(world.update).not.toHaveBeenCalled();
    act(() => adoptRename({ id: 'me' }, { id: 't1' }, 'bound'));
    await waitFor(() => expect(world.update.mock.calls).toEqual([['bound', { title: 'New name' }]]));
  });

  it('regression: gives way to a newer title, and is dropped', async () => {
    world.drafts = [row('held', 'Renamed in another tab')];
    leave('guest', 'held', 'Old name', 'New name');
    render(<SessionRows />);
    await screen.findByRole('link', { name: /Renamed in another tab/ });
    await waitFor(() => expect(sessionStorage.getItem(keyOf('guest', 'held'))).toBeNull());
    expect(world.update).not.toHaveBeenCalled();
  });

  it('regression: another account\'s is neither replayed nor touched', async () => {
    world.session = { hasTenant: true, authReady: true, tenant: { id: 't1' }, user: { id: 'me' } };
    world.workspace = [row('mine', 'Mine'), row('shared', 'Old name')];
    leave('t1:me', 'mine', 'Mine', 'Mine, renamed');
    leave('t1:them', 'shared', 'Old name', 'Theirs');
    leave('guest', 'shared', 'Old name', 'A guest\'s');
    render(<SessionRows />);
    await screen.findByRole('link', { name: /Mine, renamed/ });
    expect(world.update.mock.calls).toEqual([['mine', { title: 'Mine, renamed' }]]);
    expect(sessionStorage.getItem(keyOf('t1:them', 'shared'))).not.toBeNull();
    expect(sessionStorage.getItem(keyOf('guest', 'shared'))).not.toBeNull();
  });

  it('regression: nothing is replayed as a guest\'s before the session has been read', async () => {
    world.session = { ...world.session, authReady: false };
    world.drafts = [row('held', 'Old name')];
    leave('guest', 'held', 'Old name', 'New name');
    render(<SessionRows />);
    await screen.findByRole('link', { name: /Old name/ });
    expect(world.update).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(keyOf('guest', 'held'))).not.toBeNull();
  });

  it('a save that failed is reported and keeps its intent', async () => {
    const failure = new Error('disk full');
    world.update.mockRejectedValue(failure);
    world.drafts = [row('held', 'Old name')];
    leave('guest', 'held', 'Old name', 'New name');
    render(<SessionRows />);
    await waitFor(() => expect(world.report).toHaveBeenCalledWith('useBoardRenames.rename', failure));
    expect(sessionStorage.getItem(keyOf('guest', 'held'))).not.toBeNull();
  });
});

it('regression: a commit that changed no row leaves the lists the objects they were', async () => {
  world.drafts = [row('held', 'A board')];
  world.workspace = [row('mine', 'Mine')];
  const { result } = renderHook(() => ({ rail: useRecentBoards(null), library: useDeviceBoards() }));
  await waitFor(() => expect(world.listeners.size).toBe(2));
  await waitFor(() => expect(result.current.library.cards).toHaveLength(2));
  await waitFor(() => expect(result.current.rail.drafts).toHaveLength(1));
  const { rail, library } = result.current;

  const reads = world.reads;
  act(committed);
  await waitFor(() => expect(world.reads).toBeGreaterThanOrEqual(reads + 2));
  await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 0); }); });
  expect(result.current.rail.drafts).toBe(rail.drafts);
  expect(result.current.rail.deviceBoards).toBe(rail.deviceBoards);
  expect(result.current.library.cards).toBe(library.cards);
});

it('regression: a workspace switch lists the new workspace\'s boards without a navigation', async () => {
  world.session = { hasTenant: true, authReady: true, tenant: { id: 't1' }, user: { id: 'me' } };
  world.workspace = [row('first', 'First workspace board')];
  const { result, rerender } = renderHook(() => useRecentBoards(null));
  await waitFor(() => expect(result.current.entries.map((entry) => entry.title)).toEqual(['First workspace board']));

  world.session = { ...world.session, tenant: { id: 't2' } };
  world.workspace = [row('second', 'Second workspace board')];
  rerender();
  await waitFor(() => expect(result.current.entries.map((entry) => entry.title)).toEqual(['Second workspace board']));
});

describe('regression: the board on the device shell', () => {
  it('regression: becomes the open session when it is written after the list was read', async () => {
    world.pathname = '/create/local';
    world.stage = { active: { sessionId: 'just-made' } };
    world.drafts = [row('earlier', 'Earlier board')];
    render(<SessionRows />);
    await screen.findByRole('link', { name: /Earlier board/ });
    await waitFor(() => expect(world.listeners.size).toBe(1));
    expect(screen.queryByTestId('canvas-session-title')).toBeNull();

    world.drafts = [row('just-made', 'Untitled session'), ...world.drafts];
    act(committed);
    expect(await screen.findByTestId('canvas-session-title')).toHaveValue('Untitled session');
    expect(screen.queryByRole('link', { name: /Untitled session/ })).toBeNull();
  });
});

describe('the name of the board on stage', () => {
  const onStage = async (title: string) => {
    world.pathname = '/create/held';
    world.drafts = [row('held', title)];
    render(<SessionRows />);
    const input = await screen.findByTestId('canvas-session-title');
    await waitFor(() => expect(input).toHaveValue(title));
    await waitFor(() => expect(world.listeners.size).toBe(1));
    return input;
  };
  const type = (input: HTMLElement, value: string) => fireEvent.change(input, { target: { value } });

  it('regression: a list read again does not replace a name being typed', async () => {
    const input = await onStage('First');
    type(input, 'Half a na');
    const reads = world.reads;
    world.drafts = [row('held', 'From another tab'), row('new', 'A new board')];
    act(committed);
    await waitFor(() => expect(world.reads).toBeGreaterThan(reads));
    await screen.findByRole('link', { name: /A new board/ });
    expect(input).toHaveValue('Half a na');
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(input).toHaveValue('From another tab');
  });

  it('regression: renamed and back again before the list was read, it ends as it began', async () => {
    // Saved, but no list has been told yet.
    world.update.mockReset().mockResolvedValue(undefined);
    const input = await onStage('First');
    type(input, 'Second');
    fireEvent.blur(input);
    type(input, 'First');
    fireEvent.blur(input);
    expect(world.update.mock.calls).toEqual([['held', { title: 'Second' }], ['held', { title: 'First' }]]);
    fireEvent.blur(input);
    expect(world.update).toHaveBeenCalledTimes(2);
  });
});

it('regression: the held boards are read again when the workspace changes', async () => {
  world.session = { hasTenant: true, authReady: true, tenant: { id: 't1' }, user: { id: 'me' } };
  world.workspace = [row('one', 'In the first')];
  const { result, rerender } = renderHook(() => useHeldWorkspaceBoards());
  await waitFor(() => expect([...result.current.keys()]).toEqual(['one']));
  world.workspace = [row('two', 'In the second')];
  world.session = { ...world.session, tenant: { id: 't2' } };
  rerender();
  await waitFor(() => expect([...result.current.keys()]).toEqual(['two']));
});
