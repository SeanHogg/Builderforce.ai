import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const registry = vi.hoisted(() => {
  const held = new Map<string, unknown>();
  const listeners = new Set<() => void>();
  return {
    held,
    listeners,
    set(key: string, value: unknown) {
      if (value === undefined) held.delete(key);
      else held.set(key, value);
      listeners.forEach((listener) => listener());
    },
  };
});

const publish = vi.hoisted(() => vi.fn());

vi.mock('@/lib/workforce/browserWorkforces', () => ({
  workforceFor: (key: string) => registry.held.get(key),
  launchedWorkforces: () => [...registry.held.values()],
  runDeclaresAgents: () => false,
  subscribeWorkforces: (listener: () => void) => {
    registry.listeners.add(listener);
    return () => registry.listeners.delete(listener);
  },
}));
vi.mock('@/lib/workforce/publishWorkforceRuns', () => ({ publishWorkforceRuns: publish }));

import { useWorkforceRoomRuns } from './useWorkforceRoomRuns';

afterEach(() => {
  registry.held.clear();
  registry.listeners.clear();
  publish.mockReset();
});

describe('useWorkforceRoomRuns', () => {
  it('publishes the project\'s workforce under the canvas session once it launches, and clears when it stops', () => {
    const stop = vi.fn();
    publish.mockReturnValue(stop);
    const launched = { org: {}, workforce: {} };
    renderHook(() => useWorkforceRoomRuns('session-1', '42'));
    expect(publish).not.toHaveBeenCalled();

    registry.set('42', launched);
    expect(publish).toHaveBeenCalledWith(launched, 'session-1');

    registry.set('42', undefined);
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it('regression: a workforce already launched when the canvas mounts is published at once, and cleared on unmount', () => {
    const stop = vi.fn();
    publish.mockReturnValue(stop);
    const launched = { org: {}, workforce: {} };
    registry.held.set('7', launched);
    const { unmount } = renderHook(() => useWorkforceRoomRuns('session-2', '7'));
    expect(publish).toHaveBeenCalledWith(launched, 'session-2');
    unmount();
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it('does nothing for a canvas with no project', () => {
    renderHook(() => useWorkforceRoomRuns('session-3', null));
    expect(publish).not.toHaveBeenCalled();
  });

  it('regression: a canvas whose project card names none shows the tab’s only workforce', () => {
    const stop = vi.fn();
    publish.mockReturnValue(stop);
    const launched = { org: {}, workforce: {} };
    renderHook(() => useWorkforceRoomRuns('session-4', null));
    registry.set('12', launched);
    expect(publish).toHaveBeenCalledWith(launched, 'session-4');
  });
});
