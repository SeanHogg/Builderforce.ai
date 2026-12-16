// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import type { MouseEvent } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const world = vi.hoisted(() => ({
  busy: false,
  pathname: '/create/abc',
  push: vi.fn(),
  confirm: vi.fn(async (_options: unknown) => true),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: world.push }), usePathname: () => world.pathname }));
vi.mock('@/components/ConfirmProvider', () => ({ useConfirm: () => world.confirm }));
vi.mock('@/lib/canvas/ActiveCanvasContext', () => ({ useOptionalActiveCanvas: () => ({ busy: world.busy }) }));

const { useLeaveBoardGuard } = await import('./useLeaveBoardGuard');

const click = () => ({ preventDefault: vi.fn() }) as unknown as MouseEvent<HTMLElement>;

beforeEach(() => {
  world.busy = false;
  world.pathname = '/create/abc';
  world.push.mockReset();
  world.confirm.mockReset();
  world.confirm.mockResolvedValue(true);
});

describe('useLeaveBoardGuard', () => {
  it('lets the link through untouched when no build is running', () => {
    const onLeave = vi.fn();
    const event = click();
    const { result } = renderHook(() => useLeaveBoardGuard(onLeave));
    act(() => result.current(event));
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(world.confirm).not.toHaveBeenCalled();
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it('regression: asks before leaving for the canvas library while a build is running, then leaves on confirm', async () => {
    world.busy = true;
    const onLeave = vi.fn();
    const event = click();
    const { result } = renderHook(() => useLeaveBoardGuard(onLeave));
    await act(async () => { result.current(event); });
    expect(event.preventDefault).toHaveBeenCalled();
    expect(world.confirm).toHaveBeenCalledWith(expect.objectContaining({
      title: 'nav.rail.leaveTitle', message: 'nav.rail.leaveMessage', confirmLabel: 'nav.rail.leaveConfirm',
    }));
    expect(world.push).toHaveBeenCalledWith('/create');
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it('regression: stays on the board when the person declines', async () => {
    world.busy = true;
    world.confirm.mockResolvedValue(false);
    const onLeave = vi.fn();
    const { result } = renderHook(() => useLeaveBoardGuard(onLeave));
    await act(async () => { result.current(click()); });
    expect(world.push).not.toHaveBeenCalled();
    expect(onLeave).not.toHaveBeenCalled();
  });

  it('does not ask when already on the canvas library', () => {
    world.busy = true;
    world.pathname = '/create';
    const event = click();
    const { result } = renderHook(() => useLeaveBoardGuard());
    act(() => result.current(event));
    expect(world.confirm).not.toHaveBeenCalled();
    expect(event.preventDefault).not.toHaveBeenCalled();
  });
});
