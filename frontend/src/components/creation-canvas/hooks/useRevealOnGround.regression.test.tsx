// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { useRevealOnGround } from './useRevealOnGround';

/* In the World the object stands on the ground itself: showing it there must not open anything over it. */
const setSurface = vi.fn();
const focusObjects = vi.fn();
const pendingFocusRef = { current: null as string | null };
const reveal = (surface: string, camera: object | null, surfaceOrigin: string | null = 'room') => {
  const wrapper = ({ children }: { children: ReactNode }) => <CanvasTestValues board={{ worldCameraRef: { current: camera } } as never} boardState={{ surface, surfaceOrigin, setSurface, pendingFocusRef } as never}>{children}</CanvasTestValues>;
  renderHook(useRevealOnGround, { wrapper }).result.current('n1');
};
beforeEach(() => { vi.useFakeTimers(); pendingFocusRef.current = null; });
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); document.body.innerHTML = ''; });

it('regression: frames it where it stands, and hands the keyboard to its handle when the asking control is gone', () => {
  const handle = Object.assign(document.createElement('button'), { type: 'button' });
  handle.dataset.handle = 'object:n1';
  document.body.append(handle);
  reveal('room', { focusObjects });
  expect(focusObjects).toHaveBeenCalledWith(['n1']);
  expect(setSurface).not.toHaveBeenCalled();
  expect(pendingFocusRef.current).toBeNull();
  vi.runAllTimers();
  expect(document.activeElement).toBe(handle);
});

const put = (tag: string, set: (one: HTMLElement) => void) => { const one = document.createElement(tag); set(one); document.body.append(one); return one; };

it('regression: with no handle drawn, the keyboard goes to the object\'s row in the Outline, without waiting for the camera', () => {
  put('section', (one) => { one.className = 'aw-shell'; });
  put('button', (one) => { one.dataset.handle = 'object:n1'; one.hidden = true; });
  const row = put('button', (one) => { one.dataset.outlineRow = 'n1'; });
  reveal('room', null);
  vi.advanceTimersByTime(0);
  expect(document.activeElement).toBe(row);
  vi.runAllTimers();
  expect(document.activeElement).toBe(row);
});

it('regression: with the Outline closed the World itself holds the keyboard, until the handle is drawn', () => {
  const ground = put('section', (one) => { one.className = 'aw-shell'; });
  const handle = put('button', (one) => { one.dataset.handle = 'object:n1'; one.hidden = true; });
  reveal('room', { focusObjects });
  vi.advanceTimersByTime(0);
  expect(document.activeElement).toBe(ground);
  handle.hidden = false;
  vi.runAllTimers();
  expect(document.activeElement).toBe(handle);
  expect(ground).not.toHaveAttribute('tabindex');
});

it('regression: a control that is still there keeps the keyboard', () => {
  const asking = put('button', () => undefined);
  put('section', (one) => { one.className = 'aw-shell'; });
  asking.focus();
  reveal('room', null);
  vi.runAllTimers();
  expect(document.activeElement).toBe(asking);
});

it('regression: another object shown before the camera arrived gets the keyboard, not the first one', () => {
  const [first, second] = ['n1', 'n2'].map((id) => put('button', (one) => { one.dataset.handle = `object:${id}`; one.hidden = true; }));
  const wrapper = ({ children }: { children: ReactNode }) => <CanvasTestValues board={{ worldCameraRef: { current: { focusObjects } } } as never} boardState={{ surface: 'room', surfaceOrigin: 'room', setSurface, pendingFocusRef } as never}>{children}</CanvasTestValues>;
  const { result } = renderHook(useRevealOnGround, { wrapper });
  result.current('n1');
  vi.advanceTimersByTime(200);
  result.current('n2');
  vi.advanceTimersByTime(1);
  first!.hidden = false;
  second!.hidden = false;
  vi.runAllTimers();
  expect(document.activeElement).toBe(second);
});

it('steps out of a surface open over the ground first', () => {
  reveal('ideas', { focusObjects });
  expect(setSurface).toHaveBeenCalledWith('room');
  expect(focusObjects).toHaveBeenCalledWith(['n1']);
});

it('regression: with the ground not on show, the World opens at the object', () => {
  reveal('timeline', null, null);
  expect(setSurface).toHaveBeenCalledWith('room');
  expect(pendingFocusRef.current).toBe('n1');
});
