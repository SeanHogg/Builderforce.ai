// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const world = vi.hoisted(() => ({
  hasTenant: true,
  push: vi.fn(),
  pathname: '/create',
  project: null as null | { currentProject: { id: number; name: string } | null; hostProject?: { id: number; name: string } },
  created: vi.fn(() => 'made-on-device'),
  guest: vi.fn(() => 'guest-board'),
  /** The board write still open, when a test holds one. */
  writing: null as Promise<void> | null,
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: world.push }), usePathname: () => world.pathname }));
vi.mock('@/lib/viewerSession', () => ({ useViewerSession: () => ({ hasTenant: world.hasTenant }) }));
vi.mock('@/lib/ProjectScopeContext', () => ({ useOptionalProjectScope: () => world.project }));
vi.mock('@/lib/guestPromptCapture', () => ({ startGuestCreationSession: world.guest }));
vi.mock('@/lib/pendingWork', () => ({
  createLocalCreationSession: world.created,
  isBoardBeingCreated: () => world.writing !== null,
  awaitBoardCreated: async () => { await world.writing; },
  reportStudioFailure: vi.fn(async () => undefined),
}));

const { useNewCanvas } = await import('./useNewCanvas');

beforeEach(() => {
  world.hasTenant = true;
  world.project = null;
  world.push.mockReset();
  moveTo('/create');
  world.created.mockClear();
  world.guest.mockClear();
  world.writing = null;
});

/** The person goes to another page: the live address and Next's pathname move together. */
function moveTo(path: string) {
  world.pathname = path;
  window.history.replaceState(null, '', path);
}

/** Hold the board's write open; the returned function ends it. */
function holdWrite(): () => Promise<void> {
  let end: () => void = () => undefined;
  world.writing = new Promise((resolve) => { end = resolve; });
  return () => act(async () => { end(); await new Promise((resolve) => { setTimeout(resolve, 0); }); });
}

describe('useNewCanvas', () => {
  it('makes a board born in a project scope on the device with the project link', () => {
    world.project = { currentProject: { id: 12, name: 'Apollo' } };
    const onNavigate = vi.fn();
    const { result } = renderHook(() => useNewCanvas(onNavigate));
    act(() => result.current.newCanvas());
    expect(world.created).toHaveBeenCalledWith('', undefined, { id: 12, name: 'Apollo' });
    expect(world.push).toHaveBeenCalledWith('/create/made-on-device');
    expect(onNavigate).toHaveBeenCalled();
  });

  it('regression: a project the host selected ties the board before the list of projects is read', () => {
    world.project = { currentProject: null, hostProject: { id: 12, name: 'Apollo' } };
    const { result } = renderHook(() => useNewCanvas());
    act(() => result.current.newCanvas());
    expect(world.created).toHaveBeenCalledWith('', undefined, { id: 12, name: 'Apollo' });
  });

  it('makes an unbound guest board with no project card when there is no workspace', () => {
    world.hasTenant = false;
    const { result } = renderHook(() => useNewCanvas());
    act(() => result.current.newCanvas());
    expect(world.guest).toHaveBeenCalledWith('', { surface: 'brain' });
    expect(world.created).not.toHaveBeenCalled();
    expect(world.push).toHaveBeenCalledWith('/create/guest-board');
  });

  it('regression: a double call makes ONE board, and the next app is allowed once the route has moved', () => {
    const { result, rerender } = renderHook(() => useNewCanvas());
    act(() => { result.current.newCanvas(); result.current.newCanvas(); });
    expect(world.created).toHaveBeenCalledTimes(1);
    expect(world.push).toHaveBeenCalledTimes(1);
    world.pathname = '/create/made-on-device';
    rerender();
    act(() => result.current.newCanvas());
    expect(world.created).toHaveBeenCalledTimes(2);
  });

  it('regression: a failed attempt reports under the hook name and does not lock out the retry', async () => {
    const { reportStudioFailure } = await import('@/lib/pendingWork');
    world.created.mockImplementationOnce(() => { throw new Error('disk full'); });
    const { result } = renderHook(() => useNewCanvas());
    act(() => result.current.newCanvas());
    expect(reportStudioFailure).toHaveBeenCalledWith('useNewCanvas', expect.any(Error));
    act(() => result.current.newCanvas());
    expect(world.push).toHaveBeenCalledTimes(1);
  });

  it.each([[true, '/create/made-on-device'], [false, '/create/guest-board']])('regression: does not navigate before the board is written, and a second call meanwhile makes no second board (workspace %s)', async (hasTenant, href) => {
    world.hasTenant = hasTenant;
    const endWrite = holdWrite();
    const { result } = renderHook(() => useNewCanvas());
    await act(async () => { void result.current.newCanvas(); });
    await act(async () => { void result.current.newCanvas(); });
    expect(world.push).not.toHaveBeenCalled();
    expect(world.created.mock.calls.length + world.guest.mock.calls.length).toBe(1);
    await endWrite();
    expect(world.push).toHaveBeenCalledTimes(1);
    expect(world.push).toHaveBeenCalledWith(href);
  });

  it('leaves someone who went to another page during the write where they are', async () => {
    const endWrite = holdWrite();
    const { result, rerender } = renderHook(() => useNewCanvas());
    let left: boolean | Promise<boolean> = true;
    await act(async () => { left = result.current.newCanvas(); });
    moveTo('/settings');
    rerender();
    await endWrite();
    expect(world.push).not.toHaveBeenCalled();
    expect(await left).toBe(false);
  });

  it('regression: a menu that unmounts at the press still opens the board once it is written', async () => {
    const endWrite = holdWrite();
    const { result, unmount } = renderHook(() => useNewCanvas());
    await act(async () => { void result.current.newCanvas(); });
    unmount();
    await endWrite();
    expect(world.push).toHaveBeenCalledTimes(1);
    expect(world.push).toHaveBeenCalledWith('/create/made-on-device');
  });

  it('regression: a page left during the write, its hook unmounted, does not pull the person back', async () => {
    const endWrite = holdWrite();
    const { result, unmount } = renderHook(() => useNewCanvas());
    await act(async () => { void result.current.newCanvas(); });
    unmount();
    moveTo('/settings');
    await endWrite();
    expect(world.push).not.toHaveBeenCalled();
  });

  it.each(['/create', '/settings'])('regression: New pressed again from a remounted menu on %s opens the one board, once', async (here) => {
    const endWrite = holdWrite();
    const first = renderHook(() => useNewCanvas());
    await act(async () => { void first.result.current.newCanvas(); });
    first.unmount();
    moveTo(here);
    const again = renderHook(() => useNewCanvas());
    await act(async () => { void again.result.current.newCanvas(); });
    await endWrite();
    expect(world.created).toHaveBeenCalledTimes(1);
    expect(world.push).toHaveBeenCalledTimes(1);

    // Let go of once the wait ends: the next press is a new app.
    world.writing = null;
    const next = renderHook(() => useNewCanvas());
    await act(async () => { void next.result.current.newCanvas(); });
    expect(world.created).toHaveBeenCalledTimes(2);
  });
});
