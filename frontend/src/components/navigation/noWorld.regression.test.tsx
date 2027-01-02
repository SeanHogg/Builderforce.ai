// @vitest-environment jsdom
/** regression: an account whose route guard refuses the canvas is never shown a control that leads there; its towns open their lists. */
import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useTownVisit, visitTown } from '@/lib/canvas/worldTown';
import { NAV_GROUPS, navGroupsForAccountType, type NavGroup } from '@/lib/navGroups';

const state = vi.hoisted(() => ({ pathname: '/freelancer/dashboard', accountType: 'freelancer', groups: [] as unknown[], push: vi.fn() }));

vi.mock('next/navigation', () => ({
  usePathname: () => state.pathname,
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: state.push, replace: state.push }),
}));
vi.mock('@/lib/AuthContext', () => {
  const auth = () => ({ isAuthenticated: true, hasTenant: false, user: { accountType: state.accountType } });
  return { useAuth: auth, useOptionalAuth: auth };
});
vi.mock('@/lib/destinations/useDestinations', () => ({ useNavGroups: () => state.groups as NavGroup[] }));
vi.mock('./SessionRows', () => ({ SessionRows: () => <span data-testid="sessions" /> }));
vi.mock('./InstalledAppsNav', () => ({ InstalledAppsNav: () => null }));
vi.mock('./AccountSeat', () => ({ AccountSeat: () => <span data-testid="account" /> }));
vi.mock('./useNewCanvas', () => ({ useNewCanvas: () => ({ newCanvas: () => {} }) }));

const { NavAreas } = await import('./NavAreas');
const { RailTop } = await import('./RailTop');
const { PlaceCrumbs } = await import('./PlaceCrumbs');
const { useBrandDoor } = await import('./useBrandDoor');
const { useFlyToArea } = await import('./flyToArea');
const { default: MobileBottomNav } = await import('../MobileBottomNav');

const MENUS = [
  ['the rail', () => <NavAreas collapsed />],
  ['the full menu', () => <NavAreas collapsed={false} />],
  ['the phone\'s bar', () => <MobileBottomNav />],
] as const;
const town = (stage: string) => document.querySelector<HTMLElement>(`[data-stage="${stage}"] > .nav-item`)!;
const list = (stage: string) => screen.queryByRole('group', { name: `nav.stage.${stage}` });
const flight = () => renderHook(() => useTownVisit(true)).result.current;

beforeEach(() => {
  localStorage.clear();
  act(() => visitTown(null, ''));
  Object.assign(state, { pathname: '/freelancer/dashboard', accountType: 'freelancer', groups: navGroupsForAccountType(true) });
  state.push.mockClear();
});

describe.each(MENUS)('%s without a World', (_name, menu) => {
  it('regression: has no World, and nothing that leads to the canvas', () => {
    render(menu());
    expect(screen.queryByText('nav.rail.world')).toBeNull();
    expect(document.querySelector('a[href^="/create"]')).toBeNull();
  });

  it('regression: a town opens its list where the person stands, and is flown to by nobody', () => {
    // No account of this kind has a town today; the rule is the guard's, not the list's.
    state.groups = NAV_GROUPS.filter((group) => ['projects', 'insights'].includes(group.id));
    const before = flight();
    render(menu());
    expect(town('make').tagName).toBe('BUTTON');
    fireEvent.click(town('make'));
    expect(town('make')).toHaveAttribute('aria-expanded', 'true');
    expect(within(list('make')!).getAllByRole('link')[0]).toHaveAttribute('href', '/projects');
    fireEvent.click(town('measure'));
    expect(list('measure')).not.toBeNull();
    expect(flight()).toBe(before);
    expect(state.push).not.toHaveBeenCalled();
  });
});

it('regression: on the rail a press keeps the list the pointer opened, and the next press puts it away', () => {
  state.groups = NAV_GROUPS.filter((group) => group.id === 'projects');
  vi.useFakeTimers();
  try {
    render(<NavAreas collapsed />);
    fireEvent.pointerEnter(town('make').parentElement!, { pointerType: 'mouse' });
    act(() => { vi.advanceTimersByTime(200); });
    expect(list('make')).not.toBeNull();
    fireEvent.click(town('make'));
    fireEvent.pointerLeave(town('make').parentElement!);
    act(() => { vi.advanceTimersByTime(1_000); });
    expect(list('make')).not.toBeNull();
    fireEvent.click(town('make'));
    expect(list('make')).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});

it('regression: a second tap in the bar puts the list away', () => {
  state.groups = NAV_GROUPS.filter((group) => group.id === 'projects');
  render(<MobileBottomNav />);
  fireEvent.click(town('make'));
  fireEvent.click(town('make'));
  expect(list('make')).toBeNull();
});

it('regression: the logo leads to the account\'s own home, New is not offered and the crumbs start at the town', () => {
  expect(renderHook(useBrandDoor).result.current).toEqual({ href: '/freelancer/dashboard', label: 'nav.tab.home', title: 'nav.tab.home' });
  const { container } = render(<RailTop />);
  expect(container).toBeEmptyDOMElement();
  render(<PlaceCrumbs />);
  const crumbs = screen.getByTestId('place-crumbs');
  expect(crumbs.textContent).toMatch(/^nav\.stage\.admin./);
  expect(crumbs.querySelectorAll('span[aria-hidden] svg')).toHaveLength(1);
});

it('regression: nothing else asks for a flight either', () => {
  const before = flight();
  const { result } = renderHook(useFlyToArea);
  act(() => result.current('make'));
  expect(flight()).toBe(before);
  expect(state.push).not.toHaveBeenCalled();
});

describe('a sales account, which may open the canvas', () => {
  beforeEach(() => Object.assign(state, { pathname: '/media', accountType: 'sales', groups: navGroupsForAccountType(false, false, true) }));

  it.each(MENUS)('regression: %s has the World and Idea Town', (_name, menu) => {
    render(menu());
    expect(screen.getByText('nav.rail.world').closest('a')).toHaveAttribute('href', '/create');
    expect(town('idea')).toHaveAttribute('href', '/create');
  });

  it.each(MENUS.slice(1))('regression: in %s Idea Town lists the sessions and the media kit', (_name, menu) => {
    state.pathname = '/create';
    act(() => visitTown('idea', '/create'));
    render(menu());
    if (!list('idea')) fireEvent.click(town('idea'));
    expect(within(list('idea')!).getByTestId('sessions')).toBeInTheDocument();
    expect(within(list('idea')!).getByRole('link', { name: 'nav.group.library' })).toHaveAttribute('href', '/media');
  });
});
