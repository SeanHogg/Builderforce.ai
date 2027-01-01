// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OPEN_COMMAND_PALETTE_EVENT } from '@/lib/commandPalette';

const state = vi.hoisted(() => ({ hasTenant: true, pathname: '/dashboard', newCanvas: vi.fn(), leave: vi.fn() }));

vi.mock('next/navigation', () => ({ usePathname: () => state.pathname }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ hasTenant: state.hasTenant }) }));
vi.mock('./useNewCanvas', () => ({ useNewCanvas: () => ({ newCanvas: state.newCanvas }) }));
vi.mock('./useLeaveBoardGuard', () => ({ useLeaveBoardGuard: (onLeave?: () => void) => (event: { preventDefault: () => void }) => { state.leave(); event.preventDefault(); onLeave?.(); } }));

const { RailTop } = await import('./RailTop');

beforeEach(() => {
  state.hasTenant = true;
  state.pathname = '/dashboard';
  state.newCanvas.mockClear();
  state.leave.mockClear();
});

describe('the rail top cluster', () => {
  it('starts a new app from the New app row', () => {
    render(<RailTop />);
    fireEvent.click(screen.getByRole('button', { name: 'nav.rail.newApp' }));
    expect(state.newCanvas).toHaveBeenCalledTimes(1);
  });

  it('opens the one mounted palette from Search through the window event', () => {
    const opened = vi.fn();
    window.addEventListener(OPEN_COMMAND_PALETTE_EVENT, opened);
    render(<RailTop />);
    fireEvent.click(screen.getByRole('button', { name: 'commandPalette.openAria' }));
    expect(opened).toHaveBeenCalledTimes(1);
    window.removeEventListener(OPEN_COMMAND_PALETTE_EVENT, opened);
  });

  it('regression: the row that opens the canvas is called World, at the same address, and is current there', () => {
    state.pathname = '/create';
    render(<RailTop />);
    const world = screen.getByRole('link', { name: 'nav.rail.world' });
    expect(world).toHaveAttribute('href', '/create');
    expect(world).toHaveAttribute('aria-current', 'page');
  });

  it('routes the World click through the leave-board guard, and still folds the drawer', () => {
    const onNavigate = vi.fn();
    render(<RailTop onNavigate={onNavigate} />);
    fireEvent.click(screen.getByRole('link', { name: 'nav.rail.world' }));
    expect(state.leave).toHaveBeenCalledTimes(1);
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });

  it('regression: the New app row is never disabled (a double click is absorbed by the hook, not the button)', () => {
    render(<RailTop />);
    expect(screen.getByRole('button', { name: 'nav.rail.newApp' })).not.toBeDisabled();
  });

  it('shows the Search shortcut hint with the device modifier', () => {
    render(<RailTop />);
    expect(screen.getByRole('button', { name: 'commandPalette.openAria' }).textContent).toMatch(/(Ctrl|⌘) K/);
  });

  it('offers no Search to a visitor without a workspace (the palette would not open)', () => {
    state.hasTenant = false;
    render(<RailTop />);
    expect(screen.queryByRole('button', { name: 'commandPalette.openAria' })).toBeNull();
  });
});
