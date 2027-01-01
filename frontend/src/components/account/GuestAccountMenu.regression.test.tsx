// @vitest-environment jsdom
/** regression: what the marketing bar held over a guest's board (Keep your work, the cart, the theme) is in the guest's account menu. */
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ held: [] as unknown[], read: vi.fn(), count: 0, openCart: vi.fn() }));

vi.mock('next/navigation', () => ({ usePathname: () => '/create/abc' }));
vi.mock('@/lib/pendingWork', () => ({ listLocalCreationSessions: () => { state.read(); return state.held; }, reportStudioFailure: vi.fn() }));
vi.mock('@/lib/CartContext', () => ({ useCart: () => ({ count: state.count, openCart: state.openCart }) }));
vi.mock('./AccountPlaces', () => ({ AccountPlaces: () => null }));

import { GuestAccountMenu } from './GuestAccountMenu';

const open = () => {
  render(<GuestAccountMenu />);
  fireEvent.click(screen.getByRole('button', { name: 'accountMenu.menuLabel' }));
};

beforeEach(() => {
  Object.assign(state, { held: [], count: 0 });
  state.read.mockClear();
  state.openCart.mockClear();
});

it('regression: with a board in this browser it offers to keep it, and registering leads back to the board', async () => {
  state.held = [{ id: 'local-1' }];
  open();
  const offer = await screen.findByRole('link', { name: 'common.keepYourWork' });
  expect(offer.getAttribute('href')).toContain('/register');
  expect(decodeURIComponent(offer.getAttribute('href')!)).toContain('/create/abc');
});

it('regression: with nothing to keep it offers to get started, and nothing is read before the menu is open', async () => {
  const { unmount } = render(<GuestAccountMenu />);
  expect(state.read).not.toHaveBeenCalled();
  unmount();
  open();
  expect(await screen.findByRole('link', { name: 'common.getStarted' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'common.keepYourWork' })).toBeNull();
});

it('regression: the cart is there only while it holds something, and opens from there', () => {
  open();
  expect(screen.queryByRole('button', { name: /accountMenu\.cart/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'accountMenu.menuLabel' }));
  state.count = 2;
  fireEvent.click(screen.getByRole('button', { name: 'accountMenu.menuLabel' }));
  fireEvent.click(screen.getByRole('button', { name: /accountMenu\.cart/ }));
  expect(state.openCart).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('regression: the theme is chosen there', () => {
  open();
  expect(screen.getByText('accountMenu.theme')).toBeInTheDocument();
});
