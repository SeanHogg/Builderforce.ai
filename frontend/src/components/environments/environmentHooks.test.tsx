import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { RunSession } from '@/lib/runTarget/runTarget';
import type { EnvironmentRegistry, LiveEnvironment } from '@/lib/runTarget/environmentRegistry';
import { fixtureView, RUNNING_STATES } from '@/test/environmentFixtures';
import { useLiveEnvironments } from './useLiveEnvironments';

describe('useLiveEnvironments', () => {
  it('re-reads the registry whenever it reports a change, and unsubscribes on unmount', () => {
    const live: LiveEnvironment[] = [];
    let notify: () => void = () => undefined;
    const off = vi.fn();
    const registry: EnvironmentRegistry = {
      list: () => live,
      subscribe: (listener) => { notify = listener; return off; },
    };
    const { result, unmount } = renderHook(() => useLiveEnvironments(registry));
    expect(result.current).toEqual([]);

    const view = fixtureView(RUNNING_STATES);
    live.push({
      key: '7', projectId: '7',
      session: { targetId: 'browser', services: () => [], environment: () => view, stopService: async () => undefined, startService: async () => undefined } as unknown as RunSession,
    });
    act(() => notify());
    expect(result.current.map((summary) => summary.key)).toEqual(['7']);
    expect(result.current[0]).toMatchObject({ environment: 'development', managed: true });

    unmount();
    expect(off).toHaveBeenCalledTimes(1);
  });
});
