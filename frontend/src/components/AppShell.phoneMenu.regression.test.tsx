// @vitest-environment jsdom
/** regression: on a phone the bar at the foot is the whole menu on every page, signed in or not, and no drawer is opened beside it. */
import { render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ signedIn: true, pathname: '/create' }));

vi.mock('next/navigation', () => ({ usePathname: () => state.pathname }));
vi.mock('next/dynamic', () => ({ default: () => () => null }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: state.signedIn, user: null }) }));
vi.mock('@/lib/rbac', () => ({ useIsFreelancer: () => false, useIsSalesAssociate: () => false }));
vi.mock('@/lib/NavigationFeaturesContext', () => ({ useNavigationFeatures: () => ({ enabled: new Set() }) }));
vi.mock('@/lib/EmulationContext', () => ({ useEmulation: () => ({ emulation: null }) }));
vi.mock('@/lib/useSidebarCollapse', () => ({ useSidebarCollapse: () => ({ collapsed: true, toggle: () => {}, collapse: () => {} }) }));
vi.mock('@/lib/navCounts', () => ({ NavCountsProvider: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/lib/canvas/ActiveCanvasContext', () => ({ useOptionalActiveCanvas: () => ({ active: null, stageHosted: true }) }));
vi.mock('./TopBar', () => ({ default: () => null }));
vi.mock('./MarketingHeader', () => ({ default: () => null }));
vi.mock('./Sidebar', () => ({ default: (props: object) => <nav data-testid="rail" data-props={Object.keys(props).sort().join()} /> }));
vi.mock('./MobileBottomNav', () => ({ default: (props: object) => <nav data-testid="phone-bar" data-props={Object.keys(props).join()} /> }));
vi.mock('./EmulationBar', () => ({ default: () => null }));
vi.mock('./beta/BetaBanner', () => ({ default: () => null }));
vi.mock('./PermissionDebuggerPanel', () => ({ default: () => null }));
vi.mock('./QaTelemetry', () => ({ default: () => null }));
vi.mock('./shell/ShellIndex', () => ({ ShellIndex: () => null }));
vi.mock('./shell/PlaceInWorld', () => ({ PlaceInWorld: () => null }));

const { default: AppShell } = await import('./AppShell');

beforeEach(() => Object.assign(state, { signedIn: true, pathname: '/create' }));

it.each([['/create', true], ['/create', false], ['/create/c_8fa2', true], ['/create/c_8fa2', false], ['/insights', true], ['/insights', false]])(
  'regression: %s has the one bar (signed in: %s)', (pathname, signedIn) => {
    Object.assign(state, { pathname, signedIn });
    render(<AppShell><p>page</p></AppShell>);
    expect(screen.getByTestId('phone-bar')).toHaveAttribute('data-props', '');
    expect(screen.getByTestId('rail')).toHaveAttribute('data-props', 'collapsed,onCollapse,onToggleCollapsed');
    expect(document.querySelector('.nav-backdrop, .mobile-open')).toBeNull();
  },
);
