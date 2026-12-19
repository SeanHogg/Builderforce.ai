// @vitest-environment jsdom
import { cleanup, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, expect, it } from 'vitest';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { useWorldOnStage } from './useWorldOnStage';

afterEach(cleanup);

function onStage(surface: string, surfaceOrigin: string | null, hostSurfaces?: Record<string, unknown>) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <CanvasTestValues boardState={{ surface, surfaceOrigin } as never} host={{ hostSurfaces: hostSurfaces as never }}>{children}</CanvasTestValues>
  );
  return renderHook(() => useWorldOnStage(), { wrapper }).result.current;
}

it('is true for every board surface and for an object opened from one', () => {
  expect(onStage('room', null)).toBe(true);
  expect(onStage('knowledge', null)).toBe(true);
  expect(onStage('graph', null)).toBe(true);
  expect(onStage('page', 'graph')).toBe(true);
});

it('is false for an object opened with no board origin', () => {
  expect(onStage('page', null)).toBe(false);
});

it('is false for a surface the host draws itself', () => {
  expect(onStage('graph', null, { graph: <p /> })).toBe(false);
  expect(onStage('graph', null, { room: <p /> })).toBe(true);
});
