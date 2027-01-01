// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The top bar is brand | project | place | right actions — nothing else. The account
 * menu moved to the rail's bottom, the search trigger to the rail's top, and the
 * Marketplace link is a REACH row in the menu.
 */

const state = vi.hoisted(() => ({ authed: true, phone: false, pathname: '/dashboard' }));

vi.mock('next/navigation', () => ({ usePathname: () => state.pathname, useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', isSuperadmin: false }, isAuthenticated: state.authed, hasTenant: true }),
}));
vi.mock('@/lib/RolePreviewContext', () => ({ useRolePreview: () => ({ previewRole: null, startPreview: vi.fn(), exitPreview: vi.fn() }) }));
vi.mock('@/lib/EmulationContext', () => ({ useEmulation: () => ({ emulation: null }) }));
vi.mock('@/lib/onboarding', () => ({ useOnboardingPrompt: () => ({ show: false }) }));
vi.mock('@/components/ThemeToggleButton', () => ({ ThemeToggleButton: () => <button type="button">theme</button> }));
vi.mock('./ShoppingCart', () => ({ default: () => null }));
vi.mock('./messages/MessageHub', () => ({ MessageHubPanel: () => null }));
vi.mock('./account/NotificationsPanel', () => ({ NotificationsPanel: () => null }));
vi.mock('./account/AccountMenu', () => ({ AccountMenu: () => <div data-testid="account-menu" /> }));
vi.mock('./workspace/CommandPalette', () => ({ CommandPalette: () => <div data-testid="palette" /> }));
vi.mock('./ManagerStatusIndicator', () => ({ ManagerStatusIndicator: () => <div data-testid="manager" /> }));
vi.mock('./OnboardingProgressPill', () => ({ OnboardingProgressPill: () => null }));
vi.mock('./TenantProjectSwitcher', () => ({ TenantProjectSwitcher: () => <div data-testid="crumb" /> }));
vi.mock('./navigation/PlaceCrumbs', () => ({ PlaceCrumbs: () => <nav data-testid="place" /> }));
vi.mock('@/components/creation-canvas/chrome/CanvasTopBarActions', () => ({ CanvasTopBarActions: () => <div data-testid="canvas-actions" /> }));

const { default: TopBar } = await import('./TopBar');

beforeEach(() => {
  state.authed = true;
  state.pathname = '/dashboard';
  vi.stubGlobal('matchMedia', () => ({ matches: state.phone, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});

describe('the top bar', () => {
  it('regression: carries no account menu, no search trigger, no Marketplace link and no hamburger', () => {
    render(<TopBar onMenuClick={() => {}} />);
    expect(screen.queryByTestId('account-menu')).toBeNull();
    expect(screen.queryByTestId('palette')).toBeNull();
    expect(document.querySelector('a[href="/marketplace"]')).toBeNull();
    expect(document.querySelector('.topbar-hamburger')).toBeNull();
  });

  it('draws the project, the place once, the board actions and the manager status', () => {
    render(<TopBar />);
    expect(screen.getAllByTestId('crumb')).toHaveLength(1);
    expect(screen.getAllByTestId('place')).toHaveLength(1);
    expect(screen.getByTestId('canvas-actions')).toBeInTheDocument();
    expect(screen.getByTestId('manager')).toBeInTheDocument();
  });

  it.each(['/create/board', '/media/board'])('leaves the workspace and the place to the board header on %s', (pathname) => {
    state.pathname = pathname;
    render(<TopBar />);
    expect(screen.queryByTestId('crumb')).toBeNull();
    expect(screen.queryByTestId('place')).toBeNull();
    expect(screen.queryByTestId('canvas-actions')).toBeNull();
    expect(screen.getByTestId('manager')).toBeInTheDocument();
  });

  it('moves workspace controls into the mounted desktop toolbar and restores them when it closes', () => {
    state.pathname = '/create/board';
    const slot = document.createElement('div');
    const view = render(<TopBar boardSlot={slot} />);
    expect(slot.querySelector('[data-testid="manager"]')).toBeTruthy();
    expect(screen.queryByTestId('manager')).toBeNull();
    expect(screen.getByRole('link', { name: 'topbar.brandAlt' })).toBeInTheDocument();
    view.rerender(<TopBar />);
    expect(screen.getByTestId('manager')).toBeInTheDocument();
    expect(slot.childElementCount).toBe(0);
  });

  it('regression: on a phone the brand opens the drawer instead of navigating', () => {
    state.phone = true;
    const onMenuClick = vi.fn();
    render(<TopBar onMenuClick={onMenuClick} />);
    const brand = screen.getByRole('link', { name: 'topbar.brandAlt' });
    const notPrevented = fireEvent.click(brand);
    expect(onMenuClick).toHaveBeenCalledTimes(1);
    expect(notPrevented).toBe(false);
  });

  it('keeps the brand a plain home link on a desktop width', () => {
    state.phone = false;
    const onMenuClick = vi.fn();
    render(<TopBar onMenuClick={onMenuClick} />);
    const brand = screen.getByRole('link', { name: 'topbar.brandAlt' });
    expect(brand).toHaveAttribute('href', '/dashboard');
    fireEvent.click(brand);
    expect(onMenuClick).not.toHaveBeenCalled();
  });
});
