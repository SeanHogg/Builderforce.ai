// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

/** A connection change that requires the Manager role says so in Rovr's own catalogs. */
const flow = vi.hoisted(() => ({ reason: 'manager_required', detail: 'English server words' as string | undefined }));

vi.mock('@seanhogg/builderforce-brain-ui', async (importOriginal) => ({
  ...await importOriginal<typeof import('@seanhogg/builderforce-brain-ui')>(),
  useProviderReconnect: () => ({
    phase: 'idle', failure: { reason: flow.reason, detail: flow.detail }, userCode: null, start: vi.fn(), cancel: vi.fn(),
  }),
}));
vi.mock('../i18n/t', () => ({ t: (key: string, ...args: string[]) => [key, ...args].join(' ') }));
vi.mock('./hooks', () => ({
  useServices: () => ({
    kimi: { store: { subscribe: () => () => undefined, snapshot: () => null, resolve: vi.fn() } },
    connections: { client: {}, openUrl: vi.fn() },
  }),
}));

import { composerMessageKey } from './labels/composerLabels';
import { useKimiConnect } from './useKimiConnect';

describe('a connection change that requires the Manager role', () => {
  it('regression: the Kimi connect names the role, not the server’s English', () => {
    flow.reason = 'manager_required';
    const { result } = renderHook(() => useKimiConnect());
    expect(result.current.state).toEqual({ phase: 'failed', message: 'connErrManagerRequired' });
  });

  it('another failure keeps its own words', () => {
    flow.reason = 'failed';
    const { result } = renderHook(() => useKimiConnect());
    expect(result.current.state).toEqual({ phase: 'failed', message: 'kimiFailed English server words' });
  });

  it('regression: the composer’s Connected accounts reads the same message', () => {
    expect(composerMessageKey('connections.errManagerRequired', null)).toBe('connErrManagerRequired');
  });
});
