// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ isAuthenticated: false, pathname: '/dashboard' }));

vi.mock('next/navigation', () => ({ usePathname: () => state.pathname }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: state.isAuthenticated }) }));
// What the menu holds is drawn in it: the real one draws it once opened.
vi.mock('@/lib/destinations/useDestinations', () => ({ useNavGroups: () => [] }));
vi.mock('@/components/account/AccountMenu', () => ({ AccountMenu: ({ extras }: { extras?: ReactNode }) => <div data-testid="account-menu">{extras}</div> }));
vi.mock('@/components/account/AccountPlaces', () => ({ AccountPlaces: () => null, PlanName: () => null }));
vi.mock('@/components/legal/LegalStrip', () => ({ LegalStrip: () => <div data-testid="legal-strip" /> }));
vi.mock('@/components/legal/useLegalDocs', () => ({ useLegalDocs: () => ({ appVersion: null, apiVersion: null, legal: null }) }));
vi.mock('@/lib/betaPrograms', () => ({ useProductUpdatesUnread: () => 0 }));
vi.mock('@/lib/CartContext', () => ({ useCart: () => ({ count: 0, openCart: () => {} }) }));
vi.mock('@/lib/useKeepWorkOffer', () => ({ useKeepWorkOffer: () => ({ keeping: false, labelKey: 'getStarted', href: '/register' }) }));
vi.mock('@/components/account/AccountAppearance', () => ({ AccountAppearance: () => null }));
vi.mock('@/components/UsageMeter', () => ({ default: () => <div data-testid="usage-meter" /> }));

const { RailBottom } = await import('./RailBottom');

/** The way to sign in, in the guest's account menu; opened first if it is there and closed. */
const signIn = () => {
  const account = screen.queryByRole('button', { name: 'accountMenu.menuLabel', expanded: false });
  if (account) fireEvent.click(account);
  return screen.queryByRole('link', { name: 'nav.bottom.signIn' });
};

beforeEach(() => {
  state.isAuthenticated = false;
  state.pathname = '/dashboard';
});

describe('the rail bottom cluster', () => {
  it('Help links to the docs, and choosing them closes the open menu', () => {
    const onNavigate = vi.fn();
    render(<RailBottom collapsed={false} onNavigate={onNavigate} />);
    fireEvent.click(screen.getByRole('button', { name: 'nav.help.open' }));
    expect(onNavigate).not.toHaveBeenCalled();
    const docs = within(screen.getByRole('dialog', { name: 'nav.help.open' })).getByRole('link', { name: 'nav.help.docs' });
    expect(docs).toHaveAttribute('href', '/docs');
    docs.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(docs);
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });

  it('seats the one account menu in both widths', () => {
    state.isAuthenticated = true;
    const { rerender } = render(<RailBottom collapsed={false} />);
    expect(screen.getByTestId('account-menu')).toBeInTheDocument();
    rerender(<RailBottom collapsed />);
    expect(screen.getByTestId('account-menu')).toBeInTheDocument();
  });

  it.each([true, false])('offers sign-in to a signed-out visitor, and says what for (narrow: %s)', (collapsed) => {
    render(<RailBottom collapsed={collapsed} />);
    expect(signIn()!.getAttribute('href')).toContain('/login');
    expect(signIn()).toHaveAttribute('title', 'sessions.signInToKeep');
  });

  it('regression: the sign-in row leads back to the board it was followed from, and is gone once signed in', () => {
    state.pathname = '/create/abc';
    const { rerender } = render(<RailBottom collapsed={false} />);
    expect(decodeURIComponent(signIn()!.getAttribute('href')!)).toContain('/create/abc');
    state.isAuthenticated = true;
    rerender(<RailBottom collapsed={false} />);
    expect(signIn()).toBeNull();
    state.pathname = '/dashboard';
    rerender(<RailBottom collapsed={false} />);
    expect(signIn()).toBeNull();
  });

  it('keeps the legal strip to the open menu, and usage to the account menu in both widths', () => {
    state.isAuthenticated = true;
    const { rerender } = render(<RailBottom collapsed={false} />);
    const usage = () => within(screen.getByTestId('account-menu')).getByTestId('usage-meter');
    expect(usage()).toBeInTheDocument();
    expect(screen.getByTestId('legal-strip')).toBeInTheDocument();
    rerender(<RailBottom collapsed />);
    expect(usage()).toBeInTheDocument();
    expect(screen.queryByTestId('legal-strip')).toBeNull();
  });
});
