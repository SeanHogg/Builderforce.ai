// @vitest-environment jsdom
/** The full menu lies over the work for one choice: a press on the work, Escape or a place chosen puts it away. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { visitTown } from '@/lib/canvas/worldTown';
import { NAV_GROUPS } from '@/lib/navGroups';
import { useSidebarCollapse } from '@/lib/useSidebarCollapse';

vi.mock('next/navigation', () => ({
  usePathname: () => '/create/abc',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock('@/lib/destinations/useDestinations', () => ({ useNavGroups: () => NAV_GROUPS }));
vi.mock('./navigation/useNewCanvas', () => ({ useNewCanvas: () => ({ newCanvas: () => {} }) }));
vi.mock('./navigation/SessionRows', () => ({ SessionRows: () => null }));
vi.mock('./navigation/InstalledAppsNav', () => ({ InstalledAppsNav: () => null }));
vi.mock('./navigation/PendingRenames', () => ({ PendingRenames: () => null }));
vi.mock('./UsageMeter', () => ({ default: () => null }));
vi.mock('./legal/useLegalDocs', () => ({ useLegalDocs: () => ({ appVersion: null, apiVersion: null, legal: null }) }));
vi.mock('./workspace/CommandPalette', () => ({ CommandPalette: () => null }));
vi.mock('@/components/account/AccountMenu', () => ({ AccountMenu: () => null }));

const { default: Sidebar } = await import('./Sidebar');

function Shell() {
  const { collapsed, toggle, collapse } = useSidebarCollapse();
  return <><Sidebar collapsed={collapsed} onToggleCollapsed={toggle} onCollapse={collapse} /><main>work</main></>;
}

const open = () => !document.querySelector('nav.nav')!.classList.contains('collapsed');
const town = (stage: string) => document.querySelector<HTMLElement>(`[data-stage="${stage}"] > .nav-item`)!;
const follow = (link: HTMLElement) => {
  link.addEventListener('click', (event) => event.preventDefault());
  fireEvent.click(link);
};

beforeEach(() => {
  act(() => visitTown(null, ''));
  render(<Shell />);
  expect(open()).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'nav.expandSidebar' }));
  expect(open()).toBe(true);
});

it('regression: a press on the work closes it, also where the work keeps its presses to itself', () => {
  const work = screen.getByText('work');
  work.addEventListener('pointerdown', (event) => event.stopPropagation());
  fireEvent.pointerDown(work);
  expect(open()).toBe(false);
});

it('regression: Escape closes it, and the keyboard is on the toggle', () => {
  act(() => town('make').focus());
  fireEvent.keyDown(town('make'), { key: 'Escape' });
  expect(open()).toBe(false);
  expect(screen.getByRole('button', { name: 'nav.expandSidebar' })).toHaveFocus();
});

it('regression: a town lists its places and keeps it; the place chosen there closes it', () => {
  fireEvent.pointerDown(town('make'));
  fireEvent.click(town('make'));
  expect(open()).toBe(true);
  follow(screen.getByRole('link', { name: 'nav.group.projects' }));
  expect(open()).toBe(false);
});

it('regression: choosing the World closes it', () => {
  fireEvent.click(document.querySelector<HTMLElement>('.nav-section > .nav-item')!);
  expect(open()).toBe(false);
});

it('a press in the Help it opened is not a press on the work', () => {
  fireEvent.click(screen.getByRole('button', { name: 'nav.help.open' }));
  fireEvent.pointerDown(screen.getByRole('button', { name: 'nav.help.shortcuts' }));
  expect(open()).toBe(true);
});
