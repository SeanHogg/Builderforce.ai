// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OPEN_COMMAND_PALETTE_EVENT } from '@/lib/commandPalette';

const state = vi.hoisted(() => ({ hasTenant: true, newCanvas: vi.fn(), push: vi.fn() }));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: state.push }) }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ hasTenant: state.hasTenant }) }));
vi.mock('./useNewCanvas', () => ({ useNewCanvas: () => ({ newCanvas: state.newCanvas }) }));

const { RailTop } = await import('./RailTop');
const { offerWorldSearch } = await import('@/lib/canvas/worldAsked');

beforeEach(() => {
  state.hasTenant = true;
  state.newCanvas.mockClear();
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

  it('regression: is New and Search only: the World stands with its towns below', () => {
    render(<RailTop />);
    expect(screen.getAllByRole('button').map((row) => row.querySelector('.nav-item-label')?.textContent)).toEqual(['nav.rail.newApp', 'commandPalette.trigger']);
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('says something was chosen, so the open menu closes behind the palette', () => {
    const onNavigate = vi.fn();
    render(<RailTop onNavigate={onNavigate} />);
    fireEvent.click(screen.getByRole('button', { name: 'commandPalette.openAria' }));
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

  it('regression: with no workspace Search opens the World\'s own search, and goes to the World where none is on show', () => {
    state.hasTenant = false;
    const open = vi.fn(), search = () => fireEvent.click(screen.getByRole('button', { name: 'agentWorldShell.search' }));
    render(<RailTop />);
    offerWorldSearch(open);
    search();
    expect(open).toHaveBeenCalledTimes(1);
    expect(state.push).not.toHaveBeenCalled();
    offerWorldSearch(null);
    search();
    expect(state.push).toHaveBeenCalledWith('/create');
    offerWorldSearch(open);
    expect(open).toHaveBeenCalledTimes(2);
    offerWorldSearch(null);
  });

  it('has no command palette button for a visitor without a workspace', () => {
    state.hasTenant = false;
    render(<RailTop />);
    expect(screen.queryByRole('button', { name: 'commandPalette.openAria' })).toBeNull();
  });
});
