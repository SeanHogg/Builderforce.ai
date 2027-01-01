// @vitest-environment jsdom
/** A town's places beside the narrow rail: where the keyboard goes when they close, what closes them, and where they stand. */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NAV_GROUPS } from '@/lib/navGroups';

vi.mock('next/navigation', () => ({
  usePathname: () => '/create/abc',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock('@/lib/destinations/useDestinations', () => ({ useNavGroups: () => NAV_GROUPS.filter((group) => !group.superadminOnly) }));
vi.mock('./SessionRows', () => ({ SessionRows: () => null }));
vi.mock('./InstalledAppsNav', () => ({ InstalledAppsNav: () => null }));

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
