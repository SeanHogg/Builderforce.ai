import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { visitTown } from '@/lib/canvas/worldTown';
import { NAV_GROUPS } from '@/lib/navGroups';

const state = vi.hoisted(() => ({ pathname: '/projects', search: '', signedIn: true }));

vi.mock('next/navigation', () => ({
  usePathname: () => state.pathname,
  useSearchParams: () => new URLSearchParams(state.search),
}));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: state.signedIn }) }));
vi.mock('@/lib/destinations/useDestinations', () => ({ useNavGroups: () => NAV_GROUPS.filter((group) => !group.superadminOnly) }));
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
      ['nav.group.projects', 'nav.place.team', 'nav.group.quality', 'nav.group.knowledge'],
      ['nav.place.customers', 'nav.place.money', 'nav.group.people', 'nav.group.investor', 'nav.group.governance'],
      ['nav.group.insights'],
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
    Object.assign(state, { pathname: '/marketplace', signedIn: false });
    render(<NavAreas collapsed={false} drawer />);
    const drawn = LISTED.flatMap((stage) => {
      fireEvent.click(town(stage));
      return rows(stage).map((row) => {
        const open = row.tagName === 'A';
        expect(row.getAttribute('aria-disabled')).toBe(open ? null : 'true');
        expect(row.getAttribute('title')).toBe(open ? row.getAttribute('data-label') : 'nav.stage.lockHint');
        return [row.getAttribute('data-label'), open] as const;
      });
    });
    expect(drawn).toHaveLength(13);
    expect(new Map(drawn).get('nav.group.marketplace')).toBe(true);
    expect(drawn.some(([, open]) => !open)).toBe(true);
  });

  it('closes the phone drawer when a place is followed, and not when a town lists its places there', () => {
    const onNavigate = vi.fn();
    render(<NavAreas collapsed={false} drawer onNavigate={onNavigate} />);
    fireEvent.click(town('measure'));
    expect(onNavigate).not.toHaveBeenCalled();
    const row = screen.getByRole('link', { name: 'nav.group.insights' });
    row.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(row);
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });
});
