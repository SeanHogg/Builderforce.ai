// @vitest-environment jsdom
/** regression: a link to the library opens All sessions, also after another tab was asked for, and the same link opens it again. */
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const seen = vi.hoisted(() => ({ query: '', router: { replace: vi.fn() } }));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(seen.query), usePathname: () => '/create', useRouter: () => seen.router }));

import { CANVAS_APPS_LIBRARY_PATH, CANVAS_LIBRARY_PATH } from '@/lib/canvas/canvasHost';
import { useLibraryAsked } from './useLibraryAsked';

const open = vi.fn();
const at = (address: string) => {
  window.history.replaceState(null, '', address);
  seen.query = window.location.search.slice(1);
};
beforeEach(() => { open.mockReset(); seen.router.replace.mockReset(); });
afterEach(() => { at('/'); });

it('regression: the whole World opens with nothing asked of it', () => {
  at('/create');
  renderHook(() => useLibraryAsked(open));
  expect(open).not.toHaveBeenCalled();
  expect(seen.router.replace).not.toHaveBeenCalled();
});

it('regression: the library\'s address opens it once for each time it is gone to, and does not stay in the address', () => {
  at('/create?project=7');
  const { rerender } = renderHook(() => useLibraryAsked(open));
  for (const times of [1, 2]) {
    at(`${CANVAS_LIBRARY_PATH}&project=7`);
    rerender();
    expect(open).toHaveBeenCalledTimes(times);
    expect(seen.router.replace).toHaveBeenLastCalledWith('/create?project=7', { scroll: false });
    at('/create?project=7');
    rerender();
    expect(open).toHaveBeenCalledTimes(times);
  }
});

it('regression: a part of the library opens it too, and stays in the address for the library to read', () => {
  at(CANVAS_APPS_LIBRARY_PATH);
  renderHook(() => useLibraryAsked(open));
  expect(open).toHaveBeenCalledTimes(1);
  expect(seen.router.replace).not.toHaveBeenCalled();
});
