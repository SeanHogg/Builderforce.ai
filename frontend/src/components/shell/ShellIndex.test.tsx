import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NAV_GROUPS, type NavGroup } from '@/lib/navGroups';

const state = vi.hoisted(() => ({ pathname: '/projects', search: '', groups: [] as unknown[] }));

vi.mock('next/navigation', () => ({
  usePathname: () => state.pathname,
  useSearchParams: () => new URLSearchParams(state.search),
}));
vi.mock('@/lib/destinations/useDestinations', () => ({ useNavGroups: () => state.groups }));

const { ShellIndex } = await import('./ShellIndex');
const { ActivePlaceName } = await import('./ActivePlace');

const open = (pathname: string, search = '', groups: NavGroup[] = NAV_GROUPS) => {
  Object.assign(state, { pathname, search, groups });
  return render(<><h1><ActivePlaceName fallback="nowhere" /></h1><ShellIndex /></>);
};
const row = (name: string) => screen.getByRole('navigation', { name });
const names = (name: string) => within(row(name)).getAllByRole('link').map((link) => link.textContent);
const current = (name: string) => within(row(name)).getAllByRole('link').filter((link) => link.getAttribute('aria-current') === 'page').map((link) => link.textContent);

beforeEach(() => Object.assign(state, { pathname: '/projects', search: '', groups: NAV_GROUPS }));

describe('the header of a place', () => {
  it('regression: shows the sections, and only the open section\'s views, instead of one long tab bar', () => {
    open('/projects', 'tab=portfolio');
    expect(screen.getByRole('heading').textContent).toBe('nav.group.projects');
    expect(names('nav.group.projects')).toEqual(['nav.section.work', 'nav.section.plan', 'nav.tab.manager']);
    expect(current('nav.group.projects')).toEqual(['nav.section.plan']);
    expect(names('nav.section.plan')).toEqual(['nav.tab.planning', 'nav.tab.portfolio', 'nav.tab.ceremonies', 'nav.tab.templates']);
    expect(current('nav.section.plan')).toEqual(['nav.tab.portfolio']);
  });

  it('shows the text of the selected item only, and keeps every address', () => {
    open('/projects');
    const links = within(row('nav.group.projects')).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('data-shown'))).toEqual(['true', null, null]);
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/projects', '/projects?tab=pm', '/projects?tab=manager']);
  });

  it('draws one row for a place with one section, and none for a place with one view', () => {
    const { unmount } = open('/finance');
    expect(screen.getAllByRole('navigation')).toHaveLength(1);
    unmount();
    open('/create/abc');
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.getByRole('heading').textContent).toBe('nav.place.sessions');
  });

  it('loses the sections of a module the workspace switched off', () => {
    open('/quality', '', NAV_GROUPS.filter((group) => group.id !== 'reliability'));
    expect(names('nav.group.quality')).toEqual(['nav.tab.errors', 'nav.tab.collectors']);
  });

  it('draws nothing on a page no place holds', () => {
    open('/nowhere');
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.getByRole('heading').textContent).toBe('nowhere');
  });
});
