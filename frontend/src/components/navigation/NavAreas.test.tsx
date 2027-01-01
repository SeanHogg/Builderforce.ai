import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FREELANCER_NAV_GROUPS, NAV_GROUPS } from '@/lib/navGroups';

const state = vi.hoisted(() => ({ pathname: '/projects', search: '', signedIn: true, groups: [] as unknown[] }));

vi.mock('next/navigation', () => ({
  usePathname: () => state.pathname,
  useSearchParams: () => new URLSearchParams(state.search),
}));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: state.signedIn }) }));
vi.mock('@/lib/destinations/useDestinations', () => ({ useNavGroups: () => state.groups }));

const { NavAreas } = await import('./NavAreas');

const area = (stage: string) => document.querySelector(`[data-stage="${stage}"]`);
const labels = (stage: string) => [...(area(stage)?.querySelectorAll('.nav-item') ?? [])].map((row) => row.getAttribute('data-label'));
const current = () => [...document.querySelectorAll('[aria-current="page"]')].map((row) => row.getAttribute('data-label'));

beforeEach(() => {
  localStorage.clear();
  Object.assign(state, { pathname: '/projects', search: '', signedIn: true, groups: NAV_GROUPS.filter((group) => !group.superadminOnly) });
});

describe('the areas of the left rail', () => {
  it('regression: lists places, not every destination', () => {
    render(<NavAreas collapsed={false} />);
    expect(labels('idea')).toEqual(['nav.place.sessions']);
    expect(labels('make')).toEqual(['nav.group.projects', 'nav.place.team', 'nav.group.quality', 'nav.group.knowledge']);
    expect(labels('run')).toEqual(['nav.place.customers', 'nav.place.money', 'nav.group.people', 'nav.group.investor', 'nav.group.governance']);
    expect(labels('measure')).toEqual(['nav.group.insights']);
    expect(labels('reach')).toEqual(['nav.place.campaigns', 'nav.group.marketplace', 'nav.group.developers']);
  });

  it('lights the one place on screen, including for a tab that lives in another area', () => {
    const { unmount } = render(<NavAreas collapsed={false} />);
    expect(current()).toEqual(['nav.group.projects']);
    unmount();
    state.search = 'tab=rfp';
    render(<NavAreas collapsed={false} />);
    expect(current()).toEqual(['nav.place.customers']);
  });

  it('folds an area on click and remembers it', () => {
    const { unmount } = render(<NavAreas collapsed={false} />);
    fireEvent.click(screen.getByRole('button', { name: /nav\.stage\.run/ }));
    expect(screen.getByRole('button', { name: /nav\.stage\.run/ })).toHaveAttribute('aria-expanded', 'false');
    unmount();
    render(<NavAreas collapsed={false} />);
    expect(screen.getByRole('button', { name: /nav\.stage\.run/ })).toHaveAttribute('aria-expanded', 'false');
    expect(document.getElementById('nav-stage-run')).toHaveAttribute('hidden');
    expect(document.getElementById('nav-stage-make')).not.toHaveAttribute('hidden');
  });

  it('shows every row in the icon rail, even of a folded area', () => {
    localStorage.setItem('bf-nav-stage-collapsed', JSON.stringify({ run: true }));
    render(<NavAreas collapsed />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(document.getElementById('nav-stage-run')).not.toHaveAttribute('hidden');
  });

  it('locks a row a guest cannot open instead of hiding it', () => {
    Object.assign(state, { pathname: '/marketplace', signedIn: false, groups: FREELANCER_NAV_GROUPS });
    render(<NavAreas collapsed={false} />);
    // A gig account has no résumé page, so the Profile section goes by the one view it has left.
    expect(labels('admin')).toEqual(['nav.section.myWork', 'nav.group.myProfile']);
    for (const row of area('admin')!.querySelectorAll('.nav-item')) {
      const open = row.tagName === 'A';
      expect(row.getAttribute('aria-disabled')).toBe(open ? null : 'true');
      expect(row.getAttribute('title')).toBe(open ? null : 'nav.stage.lockHint');
    }
  });

  it('closes the phone drawer when a row is followed', () => {
    const onNavigate = vi.fn();
    render(<NavAreas collapsed={false} onNavigate={onNavigate} />);
    const row = screen.getByRole('link', { name: 'nav.group.insights' });
    row.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(row);
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });
});
