// @vitest-environment jsdom
/** The menu stands as the narrow rail until the person opens it, and again on every load: opened, it is there for one choice. */
import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it } from 'vitest';
import { useSidebarCollapse } from './useSidebarCollapse';

beforeEach(() => window.localStorage.clear());

it('regression: the menu is the narrow rail by default', () => {
  expect(renderHook(() => useSidebarCollapse()).result.current.collapsed).toBe(true);
});

it('regression: a menu the person opened is the narrow rail the next time, and so is one they closed', () => {
  const first = renderHook(() => useSidebarCollapse());
  act(() => first.result.current.toggle());
  expect(first.result.current.collapsed).toBe(false);
  first.unmount();
  const second = renderHook(() => useSidebarCollapse());
  expect(second.result.current.collapsed).toBe(true);
  act(() => second.result.current.toggle());
  act(() => second.result.current.collapse());
  expect(second.result.current.collapsed).toBe(true);
  second.unmount();
  expect(renderHook(() => useSidebarCollapse()).result.current.collapsed).toBe(true);
});

it('regression: one stored open by an earlier version is not opened on load', () => {
  window.localStorage.setItem('builderforce-sidebar-collapsed', '0');
  expect(renderHook(() => useSidebarCollapse()).result.current.collapsed).toBe(true);
});
