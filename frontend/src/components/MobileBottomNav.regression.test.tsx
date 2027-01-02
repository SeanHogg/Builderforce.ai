// @vitest-environment jsdom
/** regression: the phone's menu is the design's bar (agent-world-systems.html): the World, its five towns and Account, signed in or not. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { baseDeclarations, mediaDeclarations } from '../../../packages/knowledge-graph-view/src/testCss';
import { useTownVisit, visitTown } from '@/lib/canvas/worldTown';
import { NAV_GROUPS, navGroupsForAccountType, type NavGroup } from '@/lib/navGroups';

const state = vi.hoisted(() => ({
  pathname: '/create',
  signedIn: true,
  accountType: 'standard',
  groups: [] as unknown[],
  unread: [] as Array<{ id: string; read: boolean; href: string }>,
  push: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => state.pathname,
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: state.push, replace: state.push }),
}));
vi.mock('@/lib/AuthContext', () => {
  const auth = () => ({ isAuthenticated: state.signedIn, hasTenant: state.signedIn, user: state.signedIn ? { accountType: state.accountType } : null });
  return { useAuth: auth, useOptionalAuth: auth };
});
vi.mock('@/lib/destinations/useDestinations', () => ({ useNavGroups: () => state.groups as NavGroup[] }));
vi.mock('@/components/account/NotificationFeedContext', () => ({ useNotificationFeed: () => ({ items: state.unread }) }));
vi.mock('@/lib/notificationHref', () => ({ notificationHref: (item: { href: string }) => item.href }));
vi.mock('@/lib/betaPrograms', () => ({ useProductUpdatesUnread: () => 0 }));
vi.mock('@/lib/usePlanSummary', () => ({ usePlanSummary: () => null }));
vi.mock('@/lib/CartContext', () => ({ useCart: () => ({ count: 0, openCart: () => {} }) }));
vi.mock('@/lib/pendingWork', () => ({ listLocalCreationSessions: () => [], reportStudioFailure: vi.fn() }));
vi.mock('@/components/account/useAccountMenu', () => ({
  useAccountMenu: () => (state.signedIn
    ? { name: 'Dana', email: 'dana@example.com', workspace: 'Acme', imageUrl: null, totalCount: 0, sections: [{ id: 'settings', rows: [{ id: 'settings', label: 'settings', icon: 'person', href: '/settings' }] }] }
    : null),
}));
vi.mock('@/components/UsageMeter', () => ({ default: () => <div data-testid="usage" /> }));
vi.mock('@/components/legal/useLegalDocs', () => ({ useLegalDocs: () => ({ appVersion: '1', apiVersion: '1', legal: null, termsVersion: '1', privacyVersion: '1' }) }));
vi.mock('@/components/legal/LegalDocModal', () => ({ default: () => null }));
vi.mock('./navigation/useNewCanvas', () => ({ useNewCanvas: () => ({ newCanvas: () => {} }) }));
// Idea's own rows are `SessionRows*.test.tsx`'s; here they are one session, to see that they are reached.
vi.mock('./navigation/SessionRows', () => ({ SessionRows: () => <span data-testid="sessions" /> }));
vi.mock('./navigation/InstalledAppsNav', () => ({ InstalledAppsNav: () => null }));
vi.mock('@/lib/team/useTeamRoster', async () => (await import('@/test/emptyTeamRoster')).emptyTeamRosterMock());

const { default: MobileBottomNav } = await import('./MobileBottomNav');

const MEMBER_GROUPS = NAV_GROUPS.filter((group) => !group.superadminOnly);
const TOWNS = ['idea', 'make', 'run', 'measure', 'reach'];
const bar = () => screen.getByTestId('phone-bar');
const items = () => [...bar().querySelectorAll<HTMLElement>(':scope > .nav-item, :scope > .nav-stage > .nav-item, .account-menu__trigger')];
const world = () => items()[0]!;
const town = (stage: string) => bar().querySelector<HTMLElement>(`[data-stage="${stage}"] > .nav-item`)!;
const list = (stage: string) => screen.queryByRole('group', { name: `nav.stage.${stage}` });
const names = () => items().map((item) => item.querySelector('.nav-item-label, .account-menu__short')?.textContent);
const openAccount = () => { fireEvent.click(items().at(-1)!); return within(screen.getByRole('dialog', { name: 'accountMenu.menuLabel' })); };

beforeEach(() => {
  localStorage.clear();
  Object.assign(state, { pathname: '/create', signedIn: true, accountType: 'standard', groups: MEMBER_GROUPS, unread: [] });
  state.push.mockClear();
  act(() => visitTown(null, ''));
});

describe.each([['signed in', true], ['signed out', false]])('the bar, %s', (_name, signedIn) => {
  beforeEach(() => { state.signedIn = signedIn; });

  it.each(['/create', '/create/abc', '/insights', '/pricing'])('regression: on %s it is World, the five towns in order, then Account', (pathname) => {
    state.pathname = pathname;
    render(<MobileBottomNav />);
    expect(names())
      .toEqual(['nav.rail.world', ...TOWNS.map((stage) => `nav.stage.${stage}`), 'accountMenu.menuLabel']);
  });

  it('regression: on the World a town is flown to in place, and is then the current one', () => {
    const visit = renderVisit();
    render(<MobileBottomNav />);
    expect(world()).toHaveAttribute('aria-current', 'page');
    fireEvent.click(town('run'));
    expect(town('run').tagName).toBe('BUTTON');
    expect(town('run')).toHaveAttribute('aria-current', 'true');
    expect(world()).not.toHaveAttribute('aria-current');
    expect(visit.current()).toMatchObject({ town: 'run' });
    expect(list('run')).toBeNull();
    expect(state.push).not.toHaveBeenCalled();
  });

  it('regression: from a page the World and every town lead to the World', () => {
    state.pathname = '/insights';
    render(<MobileBottomNav />);
    for (const item of items().slice(0, -1)) expect(item).toHaveAttribute('href', '/create');
  });

  it('regression: Account also holds Search and Help, which stays open while it is used', () => {
    render(<MobileBottomNav />);
    const account = openAccount();
    expect(account.queryByRole('button', { name: 'nav.rail.newApp' })).toBeNull();
    expect(account.queryByRole('button', { name: 'commandPalette.openAria' }) !== null).toBe(signedIn);
    fireEvent.click(account.getByRole('button', { name: 'nav.help.open' }));
    const help = screen.getByRole('dialog', { name: 'nav.help.open' });
    fireEvent.mouseDown(within(help).getByRole('button', { name: 'nav.help.shortcuts' }));
    expect(screen.getByRole('dialog', { name: 'accountMenu.menuLabel' })).toBeInTheDocument();
    expect(help).toHaveTextContent(/©/);
  });

  it('regression: New is in Account only where the page has no World header', () => {
    state.pathname = '/insights';
    render(<MobileBottomNav />);
    expect(openAccount().getByRole('button', { name: 'nav.rail.newApp' })).toBeInTheDocument();
  });
});

/** What each kind of account has in the bar: the registry decides the towns, and the route guard the World. */
describe.each([
  ['freelancer', 'freelancer', '/freelancer/dashboard', navGroupsForAccountType(true), []],
  ['sales', 'sales', '/sales', navGroupsForAccountType(false, false, true), ['nav.rail.world', 'nav.stage.idea', 'nav.stage.reach']],
  ['superadmin', 'standard', '/insights', NAV_GROUPS, ['nav.rail.world', ...TOWNS.map((stage) => `nav.stage.${stage}`)]],
] as const)('a %s account', (_name, accountType, pathname, groups, before) => {
  it('regression: has what it may open, then Account', () => {
    Object.assign(state, { accountType, pathname, groups });
    render(<MobileBottomNav />);
    expect(names()).toEqual([...before, 'accountMenu.menuLabel']);
  });
});

describe('in My account', () => {
  const marked = () => items().filter((item) => item.hasAttribute('aria-current'));

  it.each([
    ['/settings', MEMBER_GROUPS], ['/billing', MEMBER_GROUPS], ['/freelancer/dashboard', navGroupsForAccountType(true)], ['/freelancer/earnings', navGroupsForAccountType(true)],
  ])('regression: on %s Account is the one current item', (pathname, groups) => {
    Object.assign(state, { pathname, groups });
    render(<MobileBottomNav />);
    expect(marked()).toEqual([items().at(-1)]);
  });

  it.each(['account', 'account.settings'])('regression: flown to (%s), Account is current and the World is not', (target) => {
    render(<MobileBottomNav />);
    act(() => visitTown(null, '/create', target));
    expect(marked()).toEqual([items().at(-1)]);
    fireEvent.click(world());
    expect(marked()).toEqual([world()]);
  });
});

/** The flight the bar asks for, as the World reads it. */
function renderVisit() {
  const seen: { now: ReturnType<typeof useTownVisit> } = { now: undefined };
  function Reader() { seen.now = useTownVisit(true); return null; }
  render(<Reader />);
  return { current: () => seen.now };
}

describe('a second tap on the town the person is in', () => {
  const enter = (stage: string) => { render(<MobileBottomNav />); fireEvent.click(town(stage)); };

  it('regression: flies there again, and stands all its places over the bar', () => {
    const visit = renderVisit();
    enter('make');
    const first = visit.current();
    expect(town('make')).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(town('make'));
    expect(visit.current()).toMatchObject({ town: 'make' });
    expect(visit.current()).not.toBe(first);
    expect(town('make')).toHaveAttribute('aria-expanded', 'true');
    expect(within(list('make')!).getAllByRole('link').map((row) => row.getAttribute('data-label')))
      .toEqual(['nav.group.projects', 'nav.place.team', 'nav.group.quality', 'nav.group.knowledge']);
  });

  it('regression: Idea lists the sessions', () => {
    enter('idea');
    fireEvent.click(town('idea'));
    expect(within(list('idea')!).getByTestId('sessions')).toBeInTheDocument();
  });

  it('regression: a third tap, a press outside, Escape, a place and another town each put the list away', () => {
    enter('make');
    const show = () => { fireEvent.click(town('make')); expect(list('make')).not.toBeNull(); };
    show();
    fireEvent.click(town('make'));
    expect(list('make')).toBeNull();
    show();
    fireEvent.pointerDown(document.body);
    expect(list('make')).toBeNull();
    show();
    within(list('make')!).getAllByRole('link')[0]!.focus();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(list('make')).toBeNull();
    expect(town('make')).toHaveFocus();
    show();
    const place = within(list('make')!).getAllByRole('link')[0]!;
    place.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(place);
    expect(list('make')).toBeNull();
    show();
    fireEvent.click(town('run'));
    fireEvent.click(town('make'));
    expect(list('make')).toBeNull();
  });

  it('regression: the browser\'s Back puts it away, also where the page is the town\'s own', () => {
    state.pathname = '/insights';
    const { rerender } = render(<MobileBottomNav />);
    town('measure').addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(town('measure'));
    state.pathname = '/create';
    rerender(<MobileBottomNav />);
    fireEvent.click(town('measure'));
    expect(list('measure')).not.toBeNull();
    state.pathname = '/insights';
    rerender(<MobileBottomNav />);
    expect(town('measure')).toHaveAttribute('aria-current', 'true');
    expect(list('measure')).toBeNull();
  });

  it('regression: by keyboard one thing is open at a time: going on to Account puts it away, and to a town puts Account away', () => {
    enter('make');
    fireEvent.click(town('make'));
    fireEvent.blur(within(list('make')!).getAllByRole('link')[0]!, { relatedTarget: items().at(-1)! });
    expect(list('make')).toBeNull();
    openAccount();
    fireEvent.blur(items().at(-1)!, { relatedTarget: town('make') });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

it('regression: a town says how many things need the person there, and says nothing for none', () => {
  state.unread = [{ id: '1', read: false, href: '/projects' }, { id: '2', read: false, href: '/projects' }, { id: '3', read: true, href: '/insights' }];
  render(<MobileBottomNav />);
  expect(town('make').querySelector('.nav-count')).toHaveTextContent('2');
  expect(bar().querySelectorAll('.nav-count')).toHaveLength(1);
});

it('regression: signed out, Account offers sign-in; signed in, it is the account\'s own menu', () => {
  state.signedIn = false;
  const { unmount } = render(<MobileBottomNav />);
  expect(openAccount().getByRole('link', { name: 'nav.bottom.signIn' }).getAttribute('href')).toContain('/login');
  unmount();
  state.signedIn = true;
  render(<MobileBottomNav />);
  const account = openAccount();
  expect(account.queryByRole('link', { name: 'nav.bottom.signIn' })).toBeNull();
  expect(account.getByTestId('usage')).toBeInTheDocument();
  expect(account.getByRole('link', { name: 'settings' })).toHaveAttribute('href', '/settings');
});

describe('its stylesheet (jsdom lays nothing out)', () => {
  const css = readFileSync(resolve(__dirname, '../app/globals.css'), 'utf8');
  const phone = (selector: string) => mediaDeclarations(css, '@media (max-width: 767px)', selector);

  it('regression: seven items fit from 308px, each a finger\'s size, and nothing scrolls sideways', () => {
    expect(phone('.mobile-bottom-nav > :is(.nav-item, .nav-stage, .account-menu)')).toContain('min-width:min(44px,calc(100% / 7))');
    for (const item of ['.mobile-bottom-nav > .nav-item', '.mobile-bottom-nav > .nav-stage > .nav-item', '.account-menu--bar > .account-menu__trigger']) {
      expect(phone(item), item).toContain('min-height:44px');
    }
    expect(phone('.mobile-bottom-nav')).not.toMatch(/overflow/);
  });

  it('regression: at 200% zoom, where seven names do not fit, the names are out of sight and still read out', () => {
    for (const label of ['.mobile-bottom-nav > .nav-item > .nav-item-label', '.mobile-bottom-nav > .nav-stage > .nav-item > .nav-item-label', '.account-menu--bar .account-menu__short']) {
      expect(mediaDeclarations(css, '@media (max-width: 299px)', label), label).toContain('clip-path:inset(50%)');
      expect(mediaDeclarations(css, '@media (max-width: 299px)', label), label).not.toContain('display:none');
    }
  });

  it('regression: what an item opens stands over the bar, inside the window', () => {
    for (const layer of ['.account-menu--bar .account-menu__popover', '.mobile-bottom-nav .nav-flyout']) {
      expect(phone(layer), layer).toMatch(/bottom:calc\(100% \+ 8px\).*max-height:72dvh/);
    }
    expect(phone('.account-menu--bar')).toContain('position:static');
  });

  it('regression: the bar is drawn on a phone only, and the rail nowhere there', () => {
    expect(baseDeclarations(css, '.mobile-bottom-nav')).toContain('display:none');
    expect(phone('.mobile-bottom-nav')).toContain('display:flex');
    expect(phone('.nav')).toContain('display:none');
  });
});
