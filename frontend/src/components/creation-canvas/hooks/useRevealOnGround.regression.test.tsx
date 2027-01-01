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
