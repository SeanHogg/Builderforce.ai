// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const world = vi.hoisted(() => ({
  hasTenant: true,
  push: vi.fn(),
  pathname: '/studio',
  project: null as null | { currentProject: { id: number; name: string } },
  created: vi.fn(() => 'made-on-device'),
  guest: vi.fn(() => 'guest-board'),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: world.push }), usePathname: () => world.pathname }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ hasTenant: world.hasTenant }) }));
vi.mock('@/lib/ProjectScopeContext', () => ({ useOptionalProjectScope: () => world.project }));
vi.mock('@/lib/guestPromptCapture', () => ({ startGuestCreationSession: world.guest }));
vi.mock('@/lib/pendingWork', () => ({
  createLocalCreationSession: world.created,
  reportStudioFailure: vi.fn(async () => undefined),
}));

const { useNewCanvas } = await import('./useNewCanvas');

beforeEach(() => {
  world.hasTenant = true;
  world.project = null;
  world.push.mockReset();
  world.pathname = '/studio';
  world.created.mockClear();
  world.guest.mockClear();
});

describe('useNewCanvas', () => {
  it('makes a board born in a project scope on the device with the project link', async () => {
    world.project = { currentProject: { id: 12, name: 'Apollo' } };
    const onNavigate = vi.fn();
    const { result } = renderHook(() => useNewCanvas(onNavigate));
    await act(async () => result.current.newCanvas());
    expect(world.created).toHaveBeenCalledWith('', undefined, { id: 12, name: 'Apollo' });
    expect(world.push).toHaveBeenCalledWith('/create/made-on-device');
    expect(onNavigate).toHaveBeenCalled();
  });

  it('makes an unbound guest board with no project card when there is no workspace', async () => {
    world.hasTenant = false;
    const { result } = renderHook(() => useNewCanvas());
    await act(async () => result.current.newCanvas());
    expect(world.guest).toHaveBeenCalledWith('', { surface: 'brain' });
    expect(world.created).not.toHaveBeenCalled();
    expect(world.push).toHaveBeenCalledWith('/create/guest-board');
  });

  it('regression: a double call makes ONE board, and the next app is allowed once the route has moved', async () => {
    const { result, rerender } = renderHook(() => useNewCanvas());
    await act(async () => { result.current.newCanvas(); result.current.newCanvas(); });
    expect(world.created).toHaveBeenCalledTimes(1);
    expect(world.push).toHaveBeenCalledTimes(1);
    world.pathname = '/create/made-on-device';
    rerender();
    await act(async () => result.current.newCanvas());
    expect(world.created).toHaveBeenCalledTimes(2);
  });

  it('regression: a failed attempt reports under the hook name and does not lock out the retry', async () => {
    const { reportStudioFailure } = await import('@/lib/pendingWork');
    world.created.mockImplementationOnce(() => { throw new Error('disk full'); });
    const { result } = renderHook(() => useNewCanvas());
    await act(async () => result.current.newCanvas());
    expect(reportStudioFailure).toHaveBeenCalledWith('useNewCanvas', expect.any(Error));
    await act(async () => result.current.newCanvas());
    expect(world.push).toHaveBeenCalledTimes(1);
  });
});
