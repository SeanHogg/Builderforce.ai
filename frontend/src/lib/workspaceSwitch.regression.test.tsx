// @vitest-environment jsdom
/** What a surface holds of a workspace, where its host moves it to another one while it stands. */
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

// Such a surface has no `AuthProvider` over it, unless a test says so; the test setup puts a signed-in one over every test.
const auth = vi.hoisted(() => ({ provided: null as { hasTenant: boolean } | null }));
vi.mock('./AuthContext', () => ({ useOptionalAuth: () => auth.provided }));
const api = vi.hoisted(() => ({ models: vi.fn(), tenantModels: vi.fn(), request: vi.fn(), releases: vi.fn(), consumption: vi.fn() }));
vi.mock('./builderforceApi', () => ({
  llmApi: { models: api.models }, tenantModelApi: { list: api.tenantModels }, consumptionApi: { get: api.consumption }, pmoApi: {}, tasksApi: {},
}));
vi.mock('./modelCatalog', () => ({ getPremiumModelCatalog: async () => [] }));
vi.mock('./meetingsApi', () => ({ calendarApi: {}, meetingsApi: {} }));
vi.mock('./releasesApi', () => ({ releasesApi: { list: api.releases } }));
vi.mock('./apiClient', async (importOriginal) => ({ ...(await importOriginal<typeof import('./apiClient')>()), apiRequest: api.request }));

import { invalidateClientCache } from '@/infrastructure/http/readThrough';
import { getStoredTenant, setEmbedAuth } from './auth';
import { calendarSource } from './calendar/calendarSources';
import { ProjectScopeProvider, useProjectScope } from './ProjectScopeContext';
import { useConsumption } from './useConsumption';
import { useLlmModels } from './useLlmModels';

const hand = (tid: number | null) => act(async () => { setEmbedAuth(tid === null ? null : `h.${btoa(JSON.stringify({ tid }))}.s`); });
const workspace = () => getStoredTenant()?.id ?? 'none';

beforeEach(() => {
  localStorage.clear();
  invalidateClientCache('');
  auth.provided = null;
  for (const mock of Object.values(api)) mock.mockReset();
});
afterEach(async () => { cleanup(); await hand(null); });

it('regression: the models offered are the workspace\'s own after a switch', async () => {
  api.models.mockResolvedValue({ configured: false, product: 'BuilderForce', effectivePlan: 'free', models: [] });
  api.tenantModels.mockImplementation(async () => ({ models: [{ id: workspace(), ref: `tenant_model:${workspace()}`, name: workspace() }] }));
  await hand(7);
  const { result } = renderHook(() => useLlmModels());
  const offered = () => result.current.tenantModels.map(({ name }) => name);
  await waitFor(() => expect(offered()).toEqual(['7']));
  await hand(8);
  await waitFor(() => expect(offered()).toEqual(['8']));
  await hand(null);
  await waitFor(() => expect(offered()).toEqual([]));
  expect(api.tenantModels).toHaveBeenCalledTimes(2);
});

it('regression: the plan and allowance shown are the workspace\'s own, also when the one before answers late', async () => {
  const answers = new Map<string, () => void>();
  api.consumption.mockImplementation(() => {
    const asked = workspace();
    return new Promise((resolve) => { answers.set(asked, () => resolve({ plan: { effective: asked }, meters: [] })); });
  });
  auth.provided = { hasTenant: true };
  await hand(7);
  const first = renderHook(() => useConsumption());
  await hand(8);
  const second = renderHook(() => useConsumption());
  const shown = () => [first, second].map(({ result }) => result.current?.plan.effective);
  await act(async () => answers.get('7')!());
  expect(shown()).toEqual([undefined, undefined]);
  await act(async () => answers.get('8')!());
  expect(shown()).toEqual(['8', '8']);
  await hand(7);
  expect(shown()).toEqual([undefined, undefined]);
  expect(api.consumption).toHaveBeenCalledTimes(3);
});

it('regression: a project list asked for before the switch is not shown after it', async () => {
  const answers = new Map<string, (ids: number[]) => void>();
  api.request.mockImplementation(() => new Promise((resolve) => {
    answers.set(workspace(), (ids) => resolve({ projects: ids.map((id) => ({ id, name: String(id) })) }));
  }));
  await hand(7);
  const { result } = renderHook(() => useProjectScope(), { wrapper: ({ children }: { children: ReactNode }) => <ProjectScopeProvider>{children}</ProjectScopeProvider> });
  const listed = () => result.current.projects.map(({ id }) => id);
  await hand(8);
  await act(async () => answers.get('7')!([70]));
  expect(listed()).toEqual([]);
  expect(result.current.loading).toBe(true);
  await act(async () => answers.get('8')!([80]));
  expect(listed()).toEqual([80]);
  expect(result.current.loading).toBe(false);
});

it('regression: a calendar read in one workspace is read again in another', async () => {
  api.releases.mockImplementation(async () => ({ releases: [{ id: 'r', name: `Release of ${workspace()}`, targetDate: '2027-01-02' }] }));
  const read = async () => (await calendarSource('releases').read({ startMs: 0, endMs: 1 }, {})).map(({ subject }) => subject);
  await hand(7);
  expect(await read()).toEqual(['Release of 7']);
  await hand(8);
  expect(await read()).toEqual(['Release of 8']);
});
