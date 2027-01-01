// @vitest-environment jsdom
import { cleanup, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, expect, it } from 'vitest';
import { emptyReplayLog, initialWorld } from '@builderforce/agent-world';
import { HostWorldProvider } from '../hostWorld/hostWorldContext';
import { CanvasTestValues } from '../testing/CanvasTestValues';
import { hostWorldPorts } from '../testing/hostWorldPorts';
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
  expect(onStage('ideas', null)).toBe(true);
  expect(onStage('page', 'ideas')).toBe(true);
});

it('is false for an object opened with no board origin', () => {
  expect(onStage('page', null)).toBe(false);
});

it('regression: is always true under a host that draws the World, which has nothing else to show', () => {
  const ports = hostWorldPorts(), world = initialWorld(), log = emptyReplayLog();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <HostWorldProvider ports={ports} world={world} log={log}><CanvasTestValues boardState={{ surface: 'page', surfaceOrigin: null } as never} host={{}}>{children}</CanvasTestValues></HostWorldProvider>
  );
  expect(renderHook(() => useWorldOnStage(), { wrapper }).result.current).toBe(true);
});

it('is false for a surface the host draws itself', () => {
  expect(onStage('chat', null, { chat: <p /> })).toBe(false);
  expect(onStage('chat', null, { room: <p /> })).toBe(true);
});
