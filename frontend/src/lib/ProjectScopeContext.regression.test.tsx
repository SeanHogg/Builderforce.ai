// @vitest-environment jsdom
/** A project is a workspace's: which one is in scope before, during and after a session. */
import { act, cleanup, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const LOADING = { authReady: false, hasTenant: false, tenant: null as { id: string } | null, user: null };
const GUEST = { ...LOADING, authReady: true };
const memberOf = (id: string) => ({ ...GUEST, hasTenant: true, tenant: { id } });
const held = vi.hoisted(() => ({ auth: null as unknown, path: '/create', replace: vi.fn(), projects: vi.fn() }));
vi.mock('./AuthContext', () => ({ useOptionalAuth: () => held.auth }));
vi.mock('next/navigation', () => {
  const router = { replace: held.replace };
  return { usePathname: () => held.path, useRouter: () => router };
});
vi.mock('@/lib/api', () => ({ fetchProjects: held.projects }));

import { ProjectScopeProvider, useProjectScope, type ProjectScopeHost } from './ProjectScopeContext';

/** Every scope that was drawn, in order. */
let drawn: (number | null)[];
const open = async (auth: unknown, host?: ProjectScopeHost) => {
  held.auth = auth;
  const wrapper = ({ children }: { children: ReactNode }) => <ProjectScopeProvider host={host}>{children}</ProjectScopeProvider>;
  const view = renderHook(() => {
    const scope = useProjectScope();
    drawn.push(scope.currentProjectId);
    return scope;
  }, { wrapper });
  await act(async () => undefined);
  return { ...view, become: async (next: unknown) => { held.auth = next; drawn = []; view.rerender(); await act(async () => undefined); } };
};
const inStore = (tenant: string) => localStorage.getItem(`bf-project:${tenant}`);

beforeEach(() => {
  drawn = [];
  localStorage.clear();
  held.path = '/create';
  held.replace.mockReset();
  held.projects.mockReset().mockResolvedValue([{ id: 11, name: 'Eleven' }, { id: 12, name: 'Twelve' }]);
  window.history.replaceState(null, '', '/create');
});
afterEach(cleanup);

it('regression: signed out, a pick left from before is in no scope and is dropped', async () => {
  localStorage.setItem('bf-project:none', '11');
  const { result } = await open(GUEST);
  expect(drawn.every((id) => id === null)).toBe(true);
  expect(inStore('none')).toBeNull();
  act(() => result.current.setProject(12));
  expect(result.current.currentProjectId).toBeNull();
  expect(localStorage.length).toBe(0);
  expect(held.projects).not.toHaveBeenCalled();
});

it('regression: a remembered project is there in the first render of the session, and is kept', async () => {
  localStorage.setItem('bf-project:7', '11');
  const { result, become } = await open(LOADING);
  expect(inStore('7')).toBe('11');
  await become(memberOf('7'));
  expect(new Set(drawn)).toEqual(new Set([11]));
  expect(result.current.currentProject?.name).toBe('Eleven');
  expect(inStore('7')).toBe('11');
});

it('regression: signing out ends the scope in the same render, and the pick is there again after signing in', async () => {
  const { result, become } = await open(memberOf('7'));
  act(() => result.current.setProject(12));
  expect(result.current.currentProjectId).toBe(12);
  await become(GUEST);
  expect(new Set(drawn)).toEqual(new Set([null]));
  expect(result.current.projects).toEqual([]);
  expect(inStore('none')).toBeNull();
  await become(memberOf('7'));
  expect(result.current.currentProjectId).toBe(12);
});

it('regression: a link opened signed out scopes nothing until there is a workspace, which opens on it', async () => {
  window.history.replaceState(null, '', '/create?project=12');
  localStorage.setItem('bf-project:7', '11');
  const { result, become } = await open(GUEST);
  expect(result.current.currentProjectId).toBeNull();
  expect(localStorage.length).toBe(1);
  await become(memberOf('7'));
  expect(new Set(drawn)).toEqual(new Set([12]));
  expect(inStore('7')).toBe('12');
});

it('regression: the project remembered in another workspace is not checked against the list of the one before', async () => {
  localStorage.setItem('bf-project:7', '11');
  localStorage.setItem('bf-project:8', '80');
  const { result, become } = await open(memberOf('7'));
  held.projects.mockResolvedValue([{ id: 80, name: 'Eighty' }]);
  await become(memberOf('8'));
  expect(new Set(drawn)).toEqual(new Set([80]));
  expect(result.current.currentProject?.name).toBe('Eighty');
  expect(inStore('8')).toBe('80');
});

it.each([
  ['dropped once the workspace answers that it has no projects', async () => [], null],
  ['kept where the list could not be read', async () => { throw new Error('offline'); }, 11],
  ['kept while the list is being read', () => new Promise(() => undefined), 11],
])('regression: a remembered project is %s', async (_what, answer, scope) => {
  localStorage.setItem('bf-project:7', '11');
  held.projects.mockImplementation(answer);
  const { result } = await open(memberOf('7'));
  expect(result.current.currentProjectId).toBe(scope);
  expect(inStore('7')).toBe(scope === null ? null : String(scope));
});

it('a host that owns the selection keeps it, signed in or not', async () => {
  const select = vi.fn();
  const { result, become } = await open(GUEST, { projectId: 5, select });
  expect(result.current.currentProjectId).toBe(5);
  await become(memberOf('7'));
  expect(result.current.currentProjectId).toBe(5);
  act(() => result.current.setProject(6));
  expect(select).toHaveBeenCalledWith(6);
  expect(localStorage.length).toBe(0);
});
