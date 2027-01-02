// @vitest-environment jsdom
/** regression: the installed apps are read once per workspace for the menu and the ground alike, and a read that fails is reported. */
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ acquired: vi.fn(), reported: vi.fn(), auth: { hasTenant: true, tenant: { id: 't1' } as { id: string } | null } }));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => state.auth }));
vi.mock('@/lib/creationListings', () => ({ creationListingApi: { acquired: state.acquired } }));
vi.mock('@/lib/reportError', async (original) => ({
  ...(await original<typeof import('@/lib/reportError')>()),
  recordedFailure: (what: string, fallback: unknown) => (caught: unknown) => { state.reported(what, caught); return fallback; },
}));

const { invalidateClientCache } = await import('@/infrastructure/http/readThrough');
const { CAPABILITY_CACHE_PREFIX } = await import('@/lib/capabilityApi');
const { capabilityAppAt } = await import('./capabilityApps');
const { useInstalledCapabilityApps } = await import('./useInstalledCapabilityApps');

beforeEach(() => {
  invalidateClientCache(CAPABILITY_CACHE_PREFIX);
  state.acquired.mockReset();
  state.reported.mockReset();
  state.auth = { hasTenant: true, tenant: { id: 't1' } };
});

it('regression: two readers share one request', async () => {
  state.acquired.mockResolvedValue([{ slug: 'session-replay' }, { slug: 'something-else' }]);
  const menu = renderHook(() => useInstalledCapabilityApps()), ground = renderHook(() => useInstalledCapabilityApps());
  await waitFor(() => expect(menu.result.current.map(({ id }) => id)).toEqual(['insights']));
  await waitFor(() => expect(ground.result.current.map(({ id }) => id)).toEqual(['insights']));
  expect(state.acquired).toHaveBeenCalledTimes(1);
});

it('regression: a read that fails is reported, and no app stands', async () => {
  const failure = new Error('no answer');
  state.acquired.mockRejectedValue(failure);
  const { result } = renderHook(() => useInstalledCapabilityApps());
  await waitFor(() => expect(state.reported).toHaveBeenCalledWith(expect.any(String), failure));
  expect(result.current).toEqual([]);
});

it('asks nothing without a workspace', () => {
  state.auth = { hasTenant: false, tenant: null };
  expect(renderHook(() => useInstalledCapabilityApps()).result.current).toEqual([]);
  expect(state.acquired).not.toHaveBeenCalled();
});

it('regression: an app\'s own pages are its, and a path that only begins like one is not', () => {
  expect(capabilityAppAt('/apps/insights')?.id).toBe('insights');
  expect(capabilityAppAt('/apps/insights/setup')?.id).toBe('insights');
  expect(capabilityAppAt('/apps/insights-other')).toBeUndefined();
  expect(capabilityAppAt('/insights')).toBeUndefined();
});
