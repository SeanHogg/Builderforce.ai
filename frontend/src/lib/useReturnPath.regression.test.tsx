// @vitest-environment jsdom
/** regression: signing in or registering leads back to the board a guest had open, whose id is in the query. */
import { fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ usePathname: () => '/create/local' }));
vi.mock('@/lib/pendingWork', () => ({ listLocalCreationSessions: () => [{ id: 'b1' }], reportStudioFailure: vi.fn() }));
vi.mock('@/lib/CartContext', () => ({ useCart: () => ({ count: 0, openCart: () => {} }) }));
vi.mock('@/components/account/AccountPlaces', () => ({ AccountPlaces: () => null }));
vi.mock('@/components/account/AccountAppearance', () => ({ AccountAppearance: () => null }));

import { GuestAccountMenu } from '@/components/account/GuestAccountMenu';
import { useKeepWorkOffer } from './useKeepWorkOffer';
import { useReturnPath } from './useReturnPath';

const BOARD = '/create/local?board=b1';
const next = (href: string | null) => new URL(href ?? '', 'https://app.invalid').searchParams.get('next');

beforeEach(() => window.history.replaceState(null, '', BOARD));
afterEach(() => window.history.replaceState(null, '', '/'));

it('regression: the sign-in link names the board', async () => {
  render(<GuestAccountMenu />);
  fireEvent.click(screen.getByRole('button', { name: 'accountMenu.menuLabel' }));
  await waitFor(() => expect(next(screen.getByRole('link', { name: 'nav.bottom.signIn' }).getAttribute('href'))).toBe(BOARD));
});

it('regression: the register link names the board', async () => {
  const { result } = renderHook(() => useKeepWorkOffer());
  await waitFor(() => expect(result.current.keeping).toBe(true));
  expect(next(result.current.href)).toBe(BOARD);
});

it('regression: the first frame is the path alone, as the server draws it; a query changed on the page is followed', () => {
  const Shown = () => <i>{useReturnPath().path}</i>;
  expect(renderToString(<Shown />)).toBe('<i>/create/local</i>');
  const { result, rerender } = renderHook(() => useReturnPath().path);
  expect(result.current).toBe(BOARD);
  window.history.replaceState(null, '', '/create/local?board=b2');
  rerender();
  expect(result.current).toBe('/create/local?board=b2');
});

it.each([['pointer', fireEvent.pointerDown], ['key', fireEvent.keyDown]])('regression: a link that has not been drawn since the query changed is right once pressed (%s)', (_name, press) => {
  render(<GuestAccountMenu />);
  fireEvent.click(screen.getByRole('button', { name: 'accountMenu.menuLabel' }));
  window.history.replaceState(null, '', '/create/local?board=b2');
  for (const name of ['nav.bottom.signIn', /common\.(getStarted|keepYourWork)/]) {
    const link = screen.getByRole('link', { name });
    press(link);
    expect(next(link.getAttribute('href'))).toBe('/create/local?board=b2');
  }
});
