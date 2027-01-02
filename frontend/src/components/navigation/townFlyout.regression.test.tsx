// @vitest-environment jsdom
/** A town's places beside the narrow rail: where the keyboard goes when they close, what closes them, and where they stand. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { baseDeclarations } from '../../../../packages/knowledge-graph-view/src/testCss';
import { NAV_GROUPS } from '@/lib/navGroups';
import { installMatchMedia } from '@/test/phoneViewport';

vi.mock('next/navigation', () => ({
  usePathname: () => '/create/abc',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock('@/lib/destinations/useDestinations', () => ({ useNavGroups: () => NAV_GROUPS.filter((group) => !group.superadminOnly) }));
vi.mock('./SessionRows', () => ({ SessionRows: () => null }));
vi.mock('./InstalledAppsNav', () => ({ InstalledAppsNav: () => null }));
// `TownLead.regression.test.tsx`'s.
vi.mock('./TownLead', () => ({ TownLead: () => null }));

const { NavAreas } = await import('./NavAreas');

const holder = () => document.querySelector<HTMLElement>('[data-stage="make"]')!;
const town = () => holder().querySelector<HTMLElement>(':scope > .nav-item')!;
const list = () => screen.queryByRole('group');
const place = () => within(list()!).getByRole('link', { name: 'nav.group.projects' });
/** Rests the mouse on Make until its places are beside it. */
const point = () => {
  fireEvent.pointerEnter(holder(), { pointerType: 'mouse' });
  act(() => { vi.advanceTimersByTime(200); });
  expect(list()).not.toBeNull();
};

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('regression: Escape in the list puts the keyboard back on the town, and the list stays closed', () => {
  render(<NavAreas collapsed />);
  point();
  act(() => place().focus());
  fireEvent.keyDown(place(), { key: 'Escape' });
  expect(town()).toHaveFocus();
  act(() => { vi.advanceTimersByTime(1_000); });
  expect(list()).toBeNull();
});

it('regression: so does the mouse leaving while the keyboard is in the list', () => {
  render(<NavAreas collapsed />);
  point();
  act(() => place().focus());
  fireEvent.pointerLeave(holder());
  act(() => { vi.advanceTimersByTime(1_000); });
  expect(list()).toBeNull();
  expect(town()).toHaveFocus();
});

it('regression: a press in the list that takes the focus from a row does not close it; the keyboard leaving does', () => {
  render(<NavAreas collapsed />);
  point();
  act(() => place().focus());
  fireEvent.pointerDown(list()!.querySelector('.nav-flyout__head')!);
  act(() => place().blur());
  expect(list()).not.toBeNull();
  fireEvent.pointerUp(window);
  act(() => place().focus());
  act(() => place().blur());
  expect(list()).toBeNull();
});

it('regression: pressing a town lists its places beside it, and the list stays wherever the pointer goes', () => {
  render(<NavAreas collapsed />);
  expect(town()).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(town());
  expect(within(list()!).getAllByRole('link').length).toBeGreaterThan(0);
  expect(town()).toHaveAttribute('aria-expanded', 'true');
  fireEvent.pointerLeave(holder());
  act(() => { vi.advanceTimersByTime(1_000); });
  expect(list()).not.toBeNull();
  // Chosen again it is flown to again, its places still beside it.
  fireEvent.click(town());
  expect(list()).not.toBeNull();
});

it.each([
  ['Escape, wherever the keyboard is', () => fireEvent.keyDown(document.body, { key: 'Escape' })],
  ['a press elsewhere', () => fireEvent.pointerDown(document.body)],
  ['a place', () => { place().addEventListener('click', (event) => event.preventDefault()); fireEvent.click(place()); }],
])('regression: %s puts a pressed town\'s list away', (_what, leave) => {
  render(<NavAreas collapsed />);
  fireEvent.click(town());
  expect(list()).not.toBeNull();
  leave();
  expect(list()).toBeNull();
});

it('regression: one town\'s places at a time', () => {
  render(<NavAreas collapsed />);
  fireEvent.click(town());
  fireEvent.click(document.querySelector<HTMLElement>('[data-stage="run"] > .nav-item')!);
  expect(screen.getAllByRole('group')).toHaveLength(1);
  expect(screen.getByRole('group', { name: 'nav.stage.run' })).toBeInTheDocument();
});

it('regression: resting on another town leaves a list that was pressed for where it is; pressing that town replaces it', () => {
  render(<NavAreas collapsed />);
  fireEvent.click(town());
  const run = document.querySelector<HTMLElement>('[data-stage="run"]')!;
  fireEvent.pointerEnter(run, { pointerType: 'mouse' });
  act(() => { vi.advanceTimersByTime(1_000); });
  expect(screen.getByRole('group')).toHaveAccessibleName('nav.stage.make');
  fireEvent.click(run.querySelector(':scope > .nav-item')!);
  expect(screen.getByRole('group')).toHaveAccessibleName('nav.stage.run');
});

it('regression: resting on another town leaves a list in which a name is being typed, and its keyboard', () => {
  render(<NavAreas collapsed />);
  point();
  const field = document.createElement('input');
  list()!.append(field);
  act(() => field.focus());
  fireEvent.pointerLeave(holder());
  fireEvent.pointerEnter(document.querySelector('[data-stage="run"]')!, { pointerType: 'mouse' });
  act(() => { vi.advanceTimersByTime(1_000); });
  expect(screen.getByRole('group')).toHaveAccessibleName('nav.stage.make');
  expect(field).toHaveFocus();
  field.remove();
});

it('regression: the wide menu forgets the list, and a town chosen there opens none when the menu is narrow again', () => {
  const { rerender } = render(<NavAreas collapsed />);
  const narrowAgain = () => { rerender(<NavAreas collapsed={false} />); fireEvent.click(town()); rerender(<NavAreas collapsed />); };
  fireEvent.click(town());
  expect(list()).not.toBeNull();
  narrowAgain();
  expect(list()).toBeNull();
  expect(town()).toHaveAttribute('aria-expanded', 'false');
  // Nor is the press remembered: a list the pointer opens now goes with the pointer.
  point();
  fireEvent.pointerLeave(holder());
  act(() => { vi.advanceTimersByTime(1_000); });
  expect(list()).toBeNull();
});

it('regression: a window narrowed past the rail\'s width closes a pressed list, and widened again it does not bring it back', () => {
  const viewport = installMatchMedia(1_200);
  try {
    render(<NavAreas collapsed />);
    fireEvent.click(town());
    expect(list()).not.toBeNull();
    act(() => viewport.setWidth(768));
    expect(list()).not.toBeNull();
    act(() => viewport.setWidth(767));
    expect(list()).toBeNull();
    act(() => viewport.setWidth(1_200));
    expect(list()).toBeNull();
  } finally {
    viewport.restore();
  }
});

it('regression: who leads the town has its line from the moment the list opens, so the places do not move when it is known', () => {
  render(<NavAreas collapsed />);
  fireEvent.click(town());
  expect(list()!.querySelector('.nav-flyout__head + .nav-flyout__lead')).toBeInTheDocument();
  const css = readFileSync(resolve(process.cwd(), 'src/app/globals.css'), 'utf8');
  expect(baseDeclarations(css, '.nav-flyout__lead')).toMatch(/;height:1\.4em;.*white-space:nowrap/);
});

it('regression: the list is placed again, inside the window, when its content grows', () => {
  const observed = new Map<Element, () => void>();
  vi.stubGlobal('ResizeObserver', class {
    readonly changed: () => void;
    constructor(changed: () => void) { this.changed = changed; }
    observe(element: Element) { observed.set(element, this.changed); }
    unobserve() {}
    disconnect() {}
  });
  const height = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(100);
  render(<NavAreas collapsed />);
  holder().getBoundingClientRect = () => ({ top: window.innerHeight - 120, right: 64 }) as DOMRect;
  point();
  expect(list()!.style.top).toBe(`${window.innerHeight - 120}px`);
  height.mockReturnValue(300);
  act(() => observed.get(list()!)!());
  expect(list()!.style.top).toBe(`${window.innerHeight - 308}px`);
});
