import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useTownVisit, visitTown } from '@/lib/canvas/worldTown';
import { NAV_GROUPS } from '@/lib/navGroups';

const state = vi.hoisted(() => ({ pathname: '/projects', search: '', signedIn: true }));

vi.mock('next/navigation', () => ({
  usePathname: () => state.pathname,
  useSearchParams: () => new URLSearchParams(state.search),
}));
vi.mock('@/lib/AuthContext', () => {
  const auth = () => ({ isAuthenticated: state.signedIn });
  return { useAuth: auth, useOptionalAuth: auth };
});
vi.mock('@/lib/destinations/useDestinations', () => ({ useNavGroups: () => NAV_GROUPS.filter((group) => !group.superadminOnly) }));
// What a guest may open is the routing's to decide (`destinationReachable`): here only the marketplace is open to them.
vi.mock('@/lib/destinations/useNavPlaces', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/destinations/useNavPlaces')>()),
  hrefReachable: (href: string, signedIn: boolean) => signedIn || href.startsWith('/marketplace'),
}));
// Idea's own rows are `SessionRows*.test.tsx`'s.
vi.mock('./SessionRows', () => ({ SessionRows: () => null }));
vi.mock('./InstalledAppsNav', () => ({ InstalledAppsNav: () => null }));

const { NavAreas } = await import('./NavAreas');

const area = (stage: string) => document.querySelector<HTMLElement>(`[data-stage="${stage}"]`)!;
const town = (stage: string) => area(stage).querySelector<HTMLElement>(':scope > .nav-item')!;
const rows = (stage: string) => [...area(stage).querySelectorAll<HTMLElement>('[role="group"] .nav-item')];
const labels = (stage: string) => rows(stage).map((row) => row.getAttribute('data-label'));
const current = () => [...document.querySelectorAll('[aria-current="page"]')].map((row) => row.getAttribute('data-label'));
const LISTED = ['make', 'run', 'measure', 'reach'];

beforeEach(() => {
  localStorage.clear();
  Object.assign(state, { pathname: '/projects', search: '', signedIn: true });
  act(() => visitTown(null, ''));
});

describe('the towns of the menu', () => {
  it('regression: each lists its places, not every destination', () => {
    state.pathname = '/create/abc';
    render(<NavAreas collapsed={false} />);
    const places = LISTED.map((stage) => { fireEvent.click(town(stage)); return labels(stage); });
    expect(places).toEqual([
      // The city and its HQ are Make Town's too, and first: ground to fly to, which opens no page.
      ['nav.place.city', 'nav.group.projects', 'nav.place.team', 'nav.group.quality', 'nav.group.knowledge'],
      ['nav.place.customers', 'nav.place.money', 'nav.group.people', 'nav.group.investor', 'nav.group.governance'],
      ['nav.section.overview', 'nav.tab.delivery', 'nav.tab.ai', 'nav.tab.costs', 'nav.tab.alerts'],
      ['nav.place.campaigns', 'nav.group.marketplace', 'nav.group.developers'],
    ]);
  });

  it('lights the one place on screen, including for a tab that lives in another town', () => {
    const { unmount } = render(<NavAreas collapsed={false} />);
    expect(current()).toEqual(['nav.group.projects']);
    unmount();
    state.search = 'tab=rfp';
    render(<NavAreas collapsed={false} />);
    expect(current()).toEqual(['nav.place.customers']);
  });

  it('lists one town at a time: choosing another puts the first one\'s places away', () => {
    state.pathname = '/create/abc';
    render(<NavAreas collapsed={false} />);
    fireEvent.click(town('run'));
    expect(rows('run')).not.toHaveLength(0);
    fireEvent.click(town('make'));
    expect(rows('run')).toHaveLength(0);
    expect(rows('make')).not.toHaveLength(0);
  });

  it('keeps every town in the icon rail, and no place until one is pointed at', () => {
    render(<NavAreas collapsed />);
    for (const stage of ['idea', ...LISTED]) expect(town(stage)).toBeInTheDocument();
    expect(screen.queryByRole('group')).toBeNull();
  });

  it('locks a row a guest cannot open instead of hiding it', () => {
    Object.assign(state, { pathname: '/create', signedIn: false });
    render(<NavAreas collapsed={false} />);
    const drawn = LISTED.flatMap((stage) => {
      fireEvent.click(town(stage));
      return rows(stage).map((row) => {
        // A place opens its page; the city, over the World, is flown to.
        const open = row.tagName === 'A' || row.tagName === 'BUTTON';
        expect(row.getAttribute('aria-disabled')).toBe(open ? null : 'true');
        expect(row.getAttribute('title')).toBe(open ? row.getAttribute('data-label') : 'nav.stage.lockHint');
        return [row.getAttribute('data-label'), open] as const;
      });
    });
    expect(drawn).toHaveLength(18);
    expect(new Map(drawn).get('nav.place.city')).toBe(true);
    expect(new Map(drawn).get('nav.group.marketplace')).toBe(true);
    expect(new Map(drawn).get('nav.section.overview')).toBe(false);
  });

  it('regression: City & HQ flies there on the World and opens no page; from a page it leads to the World, which then flies', () => {
    const flight = () => renderHook(() => useTownVisit(true)).result.current;
    state.pathname = '/create/abc';
    const { unmount } = render(<NavAreas collapsed={false} />);
    fireEvent.click(town('make'));
    fireEvent.click(screen.getByRole('button', { name: 'nav.place.city' }));
    expect(flight()).toMatchObject({ town: 'city', within: 'make' });
    unmount();
    state.pathname = '/projects';
    act(() => visitTown(null, ''));
    render(<NavAreas collapsed={false} />);
    const row = screen.getByRole('link', { name: 'nav.place.city' });
    expect(row).toHaveAttribute('href', '/create');
    row.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(row);
    expect(flight()).toMatchObject({ town: 'city', within: 'make' });
  });

  it('closes the open menu when a place is followed, and not when a town is chosen', () => {
    state.pathname = '/insights';
    const onNavigate = vi.fn();
    render(<NavAreas collapsed={false} onNavigate={onNavigate} />);
    const row = screen.getByRole('link', { name: 'nav.section.overview' });
    row.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(row);
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });
});
