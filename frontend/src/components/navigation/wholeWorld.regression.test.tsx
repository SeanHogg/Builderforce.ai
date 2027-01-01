// @vitest-environment jsdom
/** The whole World is `/create`: World and the towns lead there from a page, and fly where they stand once there. */
import { useRef } from 'react';
import { act, fireEvent, render, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useTownVisit, visitTown } from '@/lib/canvas/worldTown';
import { NAV_GROUPS } from '@/lib/navGroups';
import { rememberLastCanvas } from '@/lib/pendingWork';

const state = vi.hoisted(() => ({ pathname: '/create', push: vi.fn() }));

vi.mock('next/navigation', () => ({
  usePathname: () => state.pathname,
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: state.push, replace: state.push }),
}));
vi.mock('@/lib/destinations/useDestinations', () => ({ useNavGroups: () => NAV_GROUPS.filter((group) => !group.superadminOnly) }));
vi.mock('./SessionRows', () => ({ SessionRows: () => null }));
vi.mock('./InstalledAppsNav', () => ({ InstalledAppsNav: () => null }));

const { NavAreas } = await import('./NavAreas');
const { useMenuKeys } = await import('./useMenuKeys');

const TOWNS = ['idea', 'make', 'run', 'measure', 'reach'];

function Menu() {
  const menu = useRef<HTMLElement | null>(null);
  useMenuKeys(menu);
  return <nav ref={menu}><NavAreas collapsed={false} /></nav>;
}

const world = () => document.querySelector<HTMLElement>('.nav-section > .nav-item')!;
const town = (stage: string) => document.querySelector<HTMLElement>(`[data-stage="${stage}"] > .nav-item`)!;
const flight = () => renderHook(() => useTownVisit(true)).result.current;

/** Where a followed link led; the link itself is held, so the page stays. */
let followed: Array<string | null> = [];
const hold = (event: MouseEvent) => {
  const link = (event.target as Element).closest('a');
  if (link) followed.push(link.getAttribute('href'));
  event.preventDefault();
};

beforeEach(() => {
  localStorage.clear();
  rememberLastCanvas('last-board', 'The board open last');
  followed = [];
  state.pathname = '/create';
  state.push.mockClear();
  act(() => visitTown(null, ''));
  document.addEventListener('click', hold, true);
});
afterEach(() => document.removeEventListener('click', hold, true));

describe('on the whole World, with a board open before', () => {
  it('regression: World is the page on screen and its link is exactly that page', () => {
    render(<Menu />);
    expect(world()).toHaveAttribute('href', '/create');
    expect(world()).toHaveAttribute('aria-current', 'page');
  });

  it('regression: a town is flown to where the person stands, and World flies back to all of it', () => {
    render(<Menu />);
    for (const stage of TOWNS) {
      expect(town(stage).tagName).toBe('BUTTON');
      fireEvent.click(town(stage));
      expect(flight()?.town).toBe(stage);
      expect(town(stage)).toHaveAttribute('aria-current', 'true');
      expect(world()).not.toHaveAttribute('aria-current');
    }
    fireEvent.click(world());
    expect(flight()).toMatchObject({ town: null });
    expect(world()).toHaveAttribute('aria-current', 'page');
    expect(state.push).not.toHaveBeenCalled();
    expect(followed).toEqual(['/create']);
  });

  it('regression: keys 0 to 5 do not leave it either', () => {
    render(<Menu />);
    TOWNS.forEach((stage, index) => {
      fireEvent.keyDown(document.body, { key: String(index + 1) });
      expect(flight()?.town).toBe(stage);
    });
    fireEvent.keyDown(document.body, { key: '0' });
    expect(flight()).toMatchObject({ town: null });
    expect(state.push).not.toHaveBeenCalled();
    expect(followed).toEqual(['/create']);
  });
});

it('regression: from a page, World and every town lead to the whole World, never to the board open last', () => {
  state.pathname = '/insights';
  render(<Menu />);
  for (const row of [world(), ...TOWNS.map(town)]) {
    expect(row).toHaveAttribute('href', '/create');
    expect(row).not.toHaveAttribute('aria-current', 'page');
  }
});

it('on a board\'s own World they fly in place', () => {
  state.pathname = '/create/abc';
  render(<Menu />);
  for (const row of [world(), ...TOWNS.map(town)]) expect(row.tagName).toBe('BUTTON');
});
