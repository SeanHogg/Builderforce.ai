import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';

const { lock, recorded, recordedFailure } = vi.hoisted(() => {
  const recorded = vi.fn();
  return {
    lock: vi.fn(),
    recorded,
    recordedFailure: vi.fn((what: string, fallback: unknown) => (caught: unknown) => { recorded(what, caught); return fallback; }),
  };
});
vi.mock('@/lib/reportError', () => ({ recordedFailure }));
vi.mock('@/lib/builderforceApi', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/builderforceApi')>()), creationSessionsApi: { lock } }));
// The poll is the acquire/renew path; this file is about the RELEASE on unmount.
vi.mock('@/hooks/usePolledResource', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/hooks/usePolledResource')>()), usePolledResource: vi.fn() }));

import { CanvasTestValues } from '../testing/CanvasTestValues';
import { useCanvasObjectLock } from './useCanvasObjectLock';

const wrapper = ({ children }: { children: ReactNode }) => (
  <CanvasTestValues
    board={{ selectedId: 'n1' }}
    boardState={{ t: (key: string) => key } as never}
    session={{ persistence: 'server', canEdit: true, sessionId: 's1' }}
    sessionState={{ persistedObjectIds: new Set(['n1']) }}
  >{children}</CanvasTestValues>
);

describe('useCanvasObjectLock', () => {
  it('regression: a release that fails is reported, not swallowed', async () => {
    const failure = new Error('network down');
    lock.mockRejectedValue(failure);
    const { unmount } = renderHook(() => useCanvasObjectLock(), { wrapper });
    unmount();
    await vi.waitFor(() => expect(recorded).toHaveBeenCalledWith('Releasing the object lock', failure));
    expect(lock).toHaveBeenCalledWith('s1', 'n1', 'release');
  });
});
