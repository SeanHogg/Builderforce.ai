import { StrictMode, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { RunSession } from '@/lib/runTarget/runTarget';
import { fixtureView, RUNNING_STATES } from '@/test/environmentFixtures';
import { useServiceControls } from './useServiceControls';

vi.mock('@seanhogg/builderforce-webcontainers/app', () => ({ isStoppedByUser: () => false }));
vi.mock('@/lib/reportError', () => ({ recordedFailure: () => () => undefined }));

const strict = ({ children }: { children: ReactNode }) => <StrictMode>{children}</StrictMode>;

describe('useServiceControls', () => {
  it('regression: under React strict mode the busy state still clears and a failure still shows', async () => {
    let release!: () => void;
    const session = {
      targetId: 'browser',
      restart: vi.fn(() => new Promise<void>((resolve) => { release = resolve; })),
      stopService: vi.fn(async () => { throw new Error('boom'); }),
    } as unknown as RunSession;
    const { result } = renderHook(() => useServiceControls(session, fixtureView(RUNNING_STATES)), { wrapper: strict });

    let pending!: Promise<void>;
    act(() => { pending = result.current.serviceCommand('restart', 'api'); });
    expect(result.current.busy.has('api')).toBe(true);
    await act(async () => { release(); await pending; });
    await waitFor(() => expect(result.current.busy.size).toBe(0));

    await act(async () => { await result.current.serviceCommand('stop', 'api'); });
    expect(result.current.error).toBe('boom');
    expect(result.current.busy.size).toBe(0);
  });
});
