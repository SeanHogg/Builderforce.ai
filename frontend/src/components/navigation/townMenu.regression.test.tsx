// @vitest-environment jsdom
/** The menu's towns (docs/specs/agent-world-systems.md §4): a town is flown to, and its places are listed where the person is. */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NAV_GROUPS } from '@/lib/navGroups';
import { visitTown } from '@/lib/canvas/worldTown';

const state = vi.hoisted(() => ({
  pathname: '/create/abc',
  push: vi.fn(),
  entries: [{ id: 'abc', title: 'Launch plan', draft: false, tied: false }, { id: 'def', title: 'Pricing', draft: false, tied: false }],
  recent: [{ id: 'abc', preview: { objectCount: 4 } }, { id: 'def', preview: { objectCount: 7 } }],
}));

vi.mock('next/navigation', () => ({
  usePathname: () => state.pathname,
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: state.push, replace: state.push }),
}));
vi.mock('@/lib/destinations/useDestinations', () => ({ useNavGroups: () => NAV_GROUPS.filter((group) => !group.superadminOnly) }));
vi.mock('./useRecentBoards', () => ({ useRecentBoards: () => ({ entries: state.entries, recent: state.recent }) }));

const { NavAreas } = await import('./NavAreas');

const TOWNS = ['nav.stage.idea', 'nav.stage.make', 'nav.stage.run', 'nav.stage.measure', 'nav.stage.reach'];
/** The menu's own rows: World and the towns, without the places listed under one. */
const rows = () => [...document.querySelectorAll<HTMLElement>('.nav-section > .nav-item, .nav-stage > .nav-item')];
const row = (name: string) => rows().find((candidate) => candidate.querySelector('.nav-item-label')?.textContent === name)!;
const listed = (town: string) => within(screen.getByRole('group', { name: town }));
const follow = (link: HTMLElement) => { link.addEventListener('click', (event) => event.preventDefault()); fireEvent.click(link); };

beforeEach(() => {
  localStorage.clear();
  state.pathname = '/create/abc';
  state.push.mockClear();
  act(() => visitTown(null, ''));
});

describe('the World and its towns in the menu', () => {
  it.each([true, false])('regression: World, then Idea, Make, Run, Measure, Reach (narrow: %s)', (collapsed) => {
    render(<NavAreas collapsed={collapsed} />);
    expect(rows().map((candidate) => candidate.querySelector('.nav-item-label')?.textContent)).toEqual(['nav.rail.world', ...TOWNS]);
  });

  it('regression: choosing a town on the World flies there and does not navigate to a list page', () => {
    render(<NavAreas collapsed />);
    const make = row('nav.stage.make');
    expect(make.tagName).toBe('BUTTON');
    fireEvent.click(make);
    expect(state.push).not.toHaveBeenCalled();
    expect(make).toHaveAttribute('aria-current', 'true');
    expect(row('nav.rail.world')).not.toHaveAttribute('aria-current');
  });

  it('regression: from a page, a town leads to the World and never to a list page', () => {
    state.pathname = '/insights';
    const { rerender } = render(<NavAreas collapsed={false} />);
    for (const candidate of rows()) {
      expect(candidate.tagName).toBe('A');
      expect(candidate.getAttribute('href')).toMatch(/^\/create(\/|$)/);
    }
    const run = row('nav.stage.run');
    follow(run);
    state.pathname = run.getAttribute('href')!;
    rerender(<NavAreas collapsed={false} />);
    expect(row('nav.stage.run')).toHaveAttribute('aria-current', 'true');
  });

  it('World shows the whole World again', () => {
    render(<NavAreas collapsed={false} />);
    fireEvent.click(row('nav.stage.run'));
    fireEvent.click(row('nav.rail.world'));
    expect(row('nav.rail.world')).toHaveAttribute('aria-current', 'true');
    expect(row('nav.stage.run')).not.toHaveAttribute('aria-current');
  });
});

describe('the places of a town', () => {
  it('regression: the open menu lists the current town\'s places, and no other town\'s', () => {
    render(<NavAreas collapsed={false} />);
    expect(screen.queryByRole('group')).toBeNull();
    fireEvent.click(row('nav.stage.make'));
    expect(listed('nav.stage.make').getByRole('link', { name: 'nav.group.projects' })).toHaveAttribute('href', '/projects');
    fireEvent.click(row('nav.stage.measure'));
    expect(screen.getAllByRole('group')).toHaveLength(1);
    expect(listed('nav.stage.measure').getByRole('link', { name: 'nav.group.insights' })).toBeInTheDocument();
  });

  it('the page on screen opens its own town, and marks its place', () => {
    state.pathname = '/projects';
    render(<NavAreas collapsed={false} />);
    expect(row('nav.stage.make')).toHaveAttribute('aria-current', 'true');
    expect(listed('nav.stage.make').getByRole('link', { name: 'nav.group.projects' })).toHaveAttribute('aria-current', 'page');
  });

  it('Idea lists the sessions, each with its colour and its object count', () => {
    render(<NavAreas collapsed={false} />);
    fireEvent.click(row('nav.stage.idea'));
    const session = listed('nav.stage.idea').getByRole('link', { name: /Pricing/ });
    expect(session).toHaveAttribute('href', '/create/def');
    expect(session.querySelector('.nav-item__dot')).not.toBeNull();
    expect(session.querySelector('.nav-item__end')).toHaveTextContent('7');
    // The open one is renamed in its own row.
    expect(listed('nav.stage.idea').getByTestId('canvas-session-title')).toHaveValue('Launch plan');
  });

  it('regression: no "Manage sessions" link and no "Active" list', () => {
    render(<NavAreas collapsed={false} />);
    fireEvent.click(row('nav.stage.idea'));
    expect(screen.queryByText(/sessions\.(manage|active|recents)/)).toBeNull();
  });
});

describe('the narrow rail', () => {
  it('lists a town\'s places beside it once the mouse rests on it, and Escape puts them away', () => {
    vi.useFakeTimers();
    try {
      render(<NavAreas collapsed />);
      const run = row('nav.stage.run');
      fireEvent.pointerEnter(run.parentElement!, { pointerType: 'mouse' });
      expect(screen.queryByRole('group')).toBeNull();
      act(() => { vi.advanceTimersByTime(200); });
      expect(listed('nav.stage.run').getByRole('link', { name: 'nav.place.customers' })).toBeInTheDocument();
      fireEvent.keyDown(run, { key: 'Escape' });
      expect(screen.queryByRole('group')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

it('regression: a name being typed beside the narrow rail keeps its list when the mouse leaves; Escape ends the typing first', () => {
  vi.useFakeTimers();
  try {
    render(<NavAreas collapsed />);
    const holder = row('nav.stage.idea').parentElement!;
    fireEvent.pointerEnter(holder, { pointerType: 'mouse' });
    act(() => { vi.advanceTimersByTime(200); });
    const title = listed('nav.stage.idea').getByTestId('canvas-session-title');
    act(() => title.focus());
    fireEvent.change(title, { target: { value: 'Half a na' } });
    fireEvent.pointerLeave(holder);
    act(() => { vi.advanceTimersByTime(1_000); });
    expect(title).toHaveValue('Half a na');
    fireEvent.keyDown(title, { key: 'Escape' });
    expect(title).toHaveValue('Launch plan');
    expect(title).toBeInTheDocument();
  } finally {
    vi.useRealTimers();
  }
});

describe('the phone\'s drawer', () => {
  it('regression: is the full menu whatever the rail is; a town lists its places there and a place closes it', () => {
    state.pathname = '/projects';
    const onNavigate = vi.fn();
    render(<NavAreas collapsed drawer onNavigate={onNavigate} />);
    fireEvent.click(row('nav.stage.measure'));
    expect(onNavigate).not.toHaveBeenCalled();
    follow(listed('nav.stage.measure').getByRole('link', { name: 'nav.group.insights' }));
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });

  it('World closes it', () => {
    const onNavigate = vi.fn();
    render(<NavAreas collapsed drawer onNavigate={onNavigate} />);
    fireEvent.click(row('nav.rail.world'));
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });
});
