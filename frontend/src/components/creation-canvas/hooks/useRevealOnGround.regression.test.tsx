// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { useRevealOnGround } from './useRevealOnGround';

/* In the World the object stands on the ground itself: showing it there must not open the flat board over it. */
const setSurface = vi.fn();
const focusObjects = vi.fn();
const reveal = (surface: string, camera: object | null) => {
  const wrapper = ({ children }: { children: ReactNode }) => <CanvasTestValues board={{ worldCameraRef: { current: camera } } as never} boardState={{ surface, surfaceOrigin: 'room', setSurface } as never}>{children}</CanvasTestValues>;
  return renderHook(useRevealOnGround, { wrapper }).result.current('n1');
};
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); document.body.innerHTML = ''; });

it('regression: frames it where it stands, and hands the keyboard to its handle when the asking control is gone', () => {
  const handle = Object.assign(document.createElement('button'), { type: 'button' });
  handle.dataset.handle = 'object:n1';
  document.body.append(handle);
  expect(reveal('room', { focusObjects })).toBe(true);
  expect(focusObjects).toHaveBeenCalledWith(['n1']);
  expect(setSurface).not.toHaveBeenCalled();
  vi.runAllTimers();
  expect(document.activeElement).toBe(handle);
});

it('steps out of a surface open over the ground first', () => {
  expect(reveal('ideas', { focusObjects })).toBe(true);
  expect(setSurface).toHaveBeenCalledWith('room');
});

it('leaves it to the board where the World draws nothing', () => {
  expect(reveal('room', null)).toBe(false);
  expect(focusObjects).not.toHaveBeenCalled();
});
