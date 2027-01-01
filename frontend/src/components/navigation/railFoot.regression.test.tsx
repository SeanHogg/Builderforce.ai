// @vitest-environment jsdom
/** Under the towns: Account (or the way to one), then copyright and version, Help and the toggle. */
import type { ReactNode } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ isAuthenticated: false, pathname: '/insights' }));

vi.mock('next/navigation', () => ({ usePathname: () => state.pathname }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: state.isAuthenticated }) }));
vi.mock('@/lib/destinations/useDestinations', () => ({ useNavGroups: () => [] }));
vi.mock('@/components/account/AccountMenu', () => ({ AccountMenu: ({ plan, extras }: { plan?: ReactNode; extras?: ReactNode }) => <div data-testid="account"><p>{plan}</p>{extras}</div> }));
vi.mock('@/components/account/AccountPlaces', () => ({ AccountPlaces: () => <i>places</i>, PlanName: () => <i>plan</i> }));
vi.mock('@/components/UsageMeter', () => ({ default: () => <i>usage</i> }));
vi.mock('@/components/legal/useLegalDocs', () => ({ useLegalDocs: () => ({ appVersion: '2027.1.1', apiVersion: null, legal: null }) }));
vi.mock('@/lib/CartContext', () => ({ useCart: () => ({ count: 0, openCart: () => {} }) }));
vi.mock('@/lib/useKeepWorkOffer', () => ({ useKeepWorkOffer: () => ({ keeping: false, labelKey: 'getStarted', href: '/register' }) }));
vi.mock('@/components/account/AccountAppearance', () => ({ AccountAppearance: () => null }));
vi.mock('./HelpMenu', () => ({ HelpMenu: () => <button type="button">help</button> }));

const { RailBottom } = await import('./RailBottom');

beforeEach(() => Object.assign(state, { isAuthenticated: false, pathname: '/insights' }));

it.each([true, false])('regression: signed out, the Account row is the way to an account (narrow: %s)', (collapsed) => {
  render(<RailBottom collapsed={collapsed} />);
  fireEvent.click(screen.getByRole('button', { name: 'accountMenu.menuLabel' }));
  expect(screen.getByRole('link', { name: 'nav.bottom.signIn' }).getAttribute('href')).toContain('/login');
});

it('regression: usage and the account\'s places are in the account menu; the plan is said in the open menu', () => {
  state.isAuthenticated = true;
  const { rerender } = render(<RailBottom collapsed={false} />);
  expect(screen.queryByRole('link')).toBeNull();
  expect(screen.getByTestId('account')).toHaveTextContent('planplacesusage');
  rerender(<RailBottom collapsed />);
  expect(screen.getByTestId('account')).toHaveTextContent('placesusage');
  expect(screen.queryByText('plan')).toBeNull();
});

it('regression: the foot is copyright and version in the open menu, and Help and the toggle in both', () => {
  const toggle = <button type="button">toggle</button>;
  const { rerender } = render(<RailBottom collapsed={false} toggle={toggle} />);
  const foot = () => document.querySelector('.nav-foot')!;
  expect(foot()).toHaveTextContent(/© .*nav\.help\.version 2027\.1\.1.*helptoggle/);
  rerender(<RailBottom collapsed toggle={toggle} />);
  expect(foot().textContent).toBe('helptoggle');
});
