// @vitest-environment jsdom
/** The menu as the design draws it: New, Search, the World and its five towns, Account, then the foot with Help and the toggle. */
import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { NAV_GROUPS } from '@/lib/navGroups';

vi.mock('@/lib/destinations/useDestinations', () => ({ useNavGroups: () => NAV_GROUPS }));
vi.mock('./navigation/useNewCanvas', () => ({ useNewCanvas: () => ({ newCanvas: () => {} }) }));
vi.mock('./navigation/useRecentBoards', () => ({ useRecentBoards: () => ({ entries: [], recent: [] }) }));
vi.mock('./navigation/PendingRenames', () => ({ PendingRenames: () => null }));
vi.mock('./UsageMeter', () => ({ default: () => null }));
vi.mock('./workspace/CommandPalette', () => ({ CommandPalette: () => null }));
vi.mock('@/components/account/AccountMenu', () => ({
  AccountMenu: () => <button type="button" className="nav-item"><span className="nav-item-label">account</span></button>,
}));

const { default: Sidebar } = await import('./Sidebar');

const names = () => [...document.querySelectorAll('nav .nav-item-label')].map((label) => label.textContent);
const MENU = [
  'nav.rail.newApp', 'commandPalette.trigger',
  'nav.rail.world', 'nav.stage.idea', 'nav.stage.make', 'nav.stage.run', 'nav.stage.measure', 'nav.stage.reach',
  'account',
];

it.each([true, false])('regression: New, Search, World, the five towns, Account, and nothing else (narrow: %s)', (collapsed) => {
  render(<Sidebar collapsed={collapsed} onToggleCollapsed={() => {}} />);
  expect(names()).toEqual(MENU);
});

it('regression: the foot ends with Help, then the toggle that says what it does', () => {
  const { rerender } = render(<Sidebar collapsed onToggleCollapsed={() => {}} />);
  const foot = () => [...document.querySelectorAll('.nav-foot button')].map((button) => button.getAttribute('aria-label'));
  expect(foot()).toEqual(['nav.help.open', 'nav.expandSidebar']);
  expect(screen.getByRole('button', { name: 'nav.expandSidebar' })).toHaveAttribute('aria-expanded', 'false');
  rerender(<Sidebar collapsed={false} onToggleCollapsed={() => {}} />);
  expect(foot()).toEqual(['nav.help.open', 'nav.collapseSidebar']);
  expect(screen.getByRole('button', { name: 'nav.collapseSidebar' })).toHaveAttribute('aria-expanded', 'true');
});

it('regression: no session list, "Manage sessions" link or Terms and Policy versions stand in the menu', () => {
  render(<Sidebar collapsed={false} onToggleCollapsed={() => {}} />);
  const menu = document.querySelector('nav')!;
  expect(menu.querySelector('.nav-session')).toBeNull();
  expect(menu.textContent).not.toMatch(/sessions\.|nav\.rail\.allSessions/);
  expect(menu.querySelector('.legal-doc-version')).toBeNull();
});
