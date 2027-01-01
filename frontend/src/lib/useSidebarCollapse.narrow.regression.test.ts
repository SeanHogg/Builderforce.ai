// @vitest-environment jsdom
/** The menu stands as the narrow rail until the person opens it, and stays open only for a person who did. */
import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it } from 'vitest';
import { useSidebarCollapse } from './useSidebarCollapse';

beforeEach(() => window.localStorage.clear());

it('regression: the menu is the narrow rail by default', () => {
  expect(renderHook(() => useSidebarCollapse()).result.current.collapsed).toBe(true);
});

it('regression: a menu the person opened is open the next time, and one they closed is closed', () => {
  const first = renderHook(() => useSidebarCollapse());
  act(() => first.result.current.toggle());
  expect(first.result.current.collapsed).toBe(false);
  first.unmount();
  const second = renderHook(() => useSidebarCollapse());
  expect(second.result.current.collapsed).toBe(false);
  act(() => second.result.current.toggle());
  second.unmount();
  expect(renderHook(() => useSidebarCollapse()).result.current.collapsed).toBe(true);
});
