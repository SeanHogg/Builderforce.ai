// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ isAuthenticated: false, pathname: '/dashboard' }));

vi.mock('next/navigation', () => ({ usePathname: () => state.pathname }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: state.isAuthenticated }) }));
vi.mock('@/components/account/AccountMenu', () => ({ AccountMenu: () => <div data-testid="account-menu" /> }));
vi.mock('@/components/legal/LegalStrip', () => ({ LegalStrip: () => <div data-testid="legal-strip" /> }));
vi.mock('@/components/UsageMeter', () => ({ default: () => <div data-testid="usage-meter" /> }));

const { RailBottom } = await import('./RailBottom');

beforeEach(() => {
  state.isAuthenticated = false;
  state.pathname = '/dashboard';
});

describe('the rail bottom cluster', () => {
  it('links Help to the docs and folds the drawer on click', () => {
    const onNavigate = vi.fn();
    render(<RailBottom collapsed={false} onNavigate={onNavigate} />);
    const help = screen.getByRole('link', { name: 'nav.rail.help' });
    expect(help).toHaveAttribute('href', '/docs');
    fireEvent.click(help);
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });

  it('seats the one account menu in both widths', () => {
    const { rerender } = render(<RailBottom collapsed={false} />);
    expect(screen.getByTestId('account-menu')).toBeInTheDocument();
    rerender(<RailBottom collapsed />);
    expect(screen.getByTestId('account-menu')).toBeInTheDocument();
  });

  it('offers sign-in to a signed-out visitor on the wide rail, off a stage route', () => {
    render(<RailBottom collapsed={false} />);
    const signIn = screen.getByRole('link', { name: 'sessions.signInToKeep' });
    expect(signIn.getAttribute('href')).toContain('/login');
  });

  it('regression: no sign-in offer on a stage route (the canvas already makes it), nor when signed in', () => {
    state.pathname = '/create/abc';
    const { rerender } = render(<RailBottom collapsed={false} />);
    expect(screen.queryByRole('link', { name: 'sessions.signInToKeep' })).toBeNull();
    state.pathname = '/dashboard';
    state.isAuthenticated = true;
    rerender(<RailBottom collapsed={false} />);
    expect(screen.queryByRole('link', { name: 'sessions.signInToKeep' })).toBeNull();
  });

  it('keeps the usage meter and legal strip to the wide rail', () => {
    const { rerender } = render(<RailBottom collapsed={false} />);
    expect(screen.getByTestId('usage-meter')).toBeInTheDocument();
    expect(screen.getByTestId('legal-strip')).toBeInTheDocument();
    rerender(<RailBottom collapsed />);
    expect(screen.queryByTestId('usage-meter')).toBeNull();
    expect(screen.queryByTestId('legal-strip')).toBeNull();
    expect(screen.queryByRole('link', { name: 'sessions.signInToKeep' })).toBeNull();
  });
});
