// @vitest-environment jsdom
/** World (0), the five towns (1 to 5) and the account (6) from the keyboard, as Help lists them. */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { visitTown } from '@/lib/canvas/worldTown';
import { NAV_GROUPS } from '@/lib/navGroups';

vi.mock('next/navigation', () => ({
  usePathname: () => '/create/abc',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock('@/lib/destinations/useDestinations', () => ({ useNavGroups: () => NAV_GROUPS.filter((group) => !group.superadminOnly) }));
vi.mock('@/components/account/useAccountMenu', () => ({
  useAccountMenu: () => ({ name: 'Dana', email: 'dana@example.com', workspace: 'Acme', imageUrl: null, totalCount: 0, sections: [], appearance: { label: 'appearance', value: 'dark', options: [], onSelect: () => {} } }),
}));
vi.mock('@/components/account/AccountPlaces', () => ({ AccountPlaces: () => null, PlanName: () => null }));
vi.mock('@/lib/team/useTeamRoster', async () => (await import('@/test/emptyTeamRoster')).emptyTeamRosterMock());
vi.mock('@/components/UsageMeter', () => ({ default: () => null }));
vi.mock('@/components/legal/useLegalDocs', () => ({ useLegalDocs: () => ({ appVersion: null, apiVersion: null, legal: null }) }));
vi.mock('@/components/workspace/CommandPalette', () => ({ CommandPalette: () => null }));
vi.mock('./InstalledAppsNav', () => ({ InstalledAppsNav: () => null }));
vi.mock('./PendingRenames', () => ({ PendingRenames: () => null }));
vi.mock('./SessionRows', () => ({ SessionRows: () => null }));
vi.mock('./useNewCanvas', () => ({ useNewCanvas: () => ({ newCanvas: () => {} }) }));

const { default: Sidebar } = await import('../Sidebar');

const press = (key: string, init: KeyboardEventInit = {}, target: Element = document.body) => fireEvent.keyDown(target, { key, ...init });
const here = () => document.querySelector('.nav-section .nav-item[aria-current="true"] .nav-item-label')?.textContent;
const account = () => screen.getByRole('button', { name: /^accountMenu\.open/ });
const add = (html: string) => {
  const box = document.createElement('div');
  box.innerHTML = html;
  document.body.append(box);
  return { target: box.firstElementChild!, remove: () => box.remove() };
};

beforeEach(() => {
  act(() => visitTown(null, ''));
  render(<Sidebar collapsed onToggleCollapsed={() => {}} />);
});

describe('the menu\'s keys', () => {
  it('regression: 1 to 5 choose the towns in the menu\'s order, and 0 the whole World', () => {
    const chosen = ['1', '2', '3', '4', '5', '0'].map((key) => { press(key); return here(); });
    expect(chosen).toEqual(['nav.stage.idea', 'nav.stage.make', 'nav.stage.run', 'nav.stage.measure', 'nav.stage.reach', 'nav.rail.world']);
  });

  it('regression: 6 opens the account menu and brings the keyboard to it', () => {
    press('6');
    expect(account()).toHaveAttribute('aria-expanded', 'true');
    expect(account()).toHaveFocus();
  });

  it.each(['0', '6'])('regression: %s puts the town\'s list away', (key) => {
    press('2');
    expect(screen.getByRole('group', { name: 'nav.stage.make' })).toBeInTheDocument();
    press(key);
    expect(screen.queryByRole('group', { name: 'nav.stage.make' })).toBeNull();
  });

  it('regression: a town\'s key puts the account menu away and lists the town, and 0 puts it away too', () => {
    press('6');
    press('2');
    expect(account()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('dialog', { name: 'accountMenu.menuLabel' })).toBeNull();
    expect(screen.getByRole('group', { name: 'nav.stage.make' })).toBeInTheDocument();
    press('6');
    press('0');
    expect(account()).toHaveAttribute('aria-expanded', 'false');
  });

  it('regression: where the rail is not drawn a town\'s key flies there and lists nothing', () => {
    // jsdom has no layout, and so no `checkVisibility`.
    Object.defineProperty(Element.prototype, 'checkVisibility', { configurable: true, value: () => false });
    try {
      press('2');
      expect(here()).toBe('nav.stage.make');
      expect(screen.queryByRole('group', { name: 'nav.stage.make' })).toBeNull();
    } finally {
      Reflect.deleteProperty(Element.prototype, 'checkVisibility');
    }
  });

  it.each(['<input />', '<textarea></textarea>', '<select></select>', '<div role="listbox" tabindex="0"></div>'])('regression: a key pressed in %s is its own', (html) => {
    const field = add(html);
    press('2', {}, field.target);
    press('6', {}, field.target);
    field.remove();
    expect(here()).toBe('nav.rail.world');
    expect(account()).toHaveAttribute('aria-expanded', 'false');
  });

  it.each(['ctrlKey', 'metaKey', 'altKey', 'shiftKey', 'repeat'])('regression: with %s it is not the menu\'s', (modifier) => {
    press('2', { [modifier]: true });
    expect(here()).toBe('nav.rail.world');
  });

  it.each(['<div role="dialog" aria-modal="true"></div>', '<div class="aw-stage" data-mode="walk"></div>', '<div class="aw-stage" data-mode="design"></div>'])('regression: %s holds the keyboard', (html) => {
    const holder = add(html);
    press('2');
    holder.remove();
    expect(here()).toBe('nav.rail.world');
    press('2');
    expect(here()).toBe('nav.stage.make');
  });

  it('regression: Help lists them', () => {
    fireEvent.click(screen.getByRole('button', { name: 'nav.help.open' }));
    fireEvent.click(screen.getByRole('button', { name: 'nav.help.shortcuts' }));
    const list = within(screen.getByRole('dialog', { name: 'nav.help.open' }));
    const keyOf = (name: string) => list.getByText(name).parentElement!.querySelector('kbd')!.textContent;
    expect(keyOf('nav.help.keyWorld')).toBe('0');
    expect(keyOf('nav.help.keyTowns')).toBe('1 – 5');
    expect(keyOf('accountMenu.myAccount')).toBe('6');
    expect(keyOf('nav.help.keyUp')).toBe('Esc');
    expect(keyOf('nav.help.keyMenu')).toMatch(/^M · (Ctrl|⌘) B$/);
    expect(keyOf('nav.help.keySearch')).toMatch(/keyEither (Ctrl|⌘) K \/$/);
  });
});
