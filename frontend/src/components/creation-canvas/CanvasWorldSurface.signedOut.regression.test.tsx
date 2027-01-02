// @vitest-environment jsdom
/** The World signed out, on a device that holds a project picked before: the guest's ground, with nothing of a project asked for. */
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('@/lib/AuthContext', () => {
  const guest = { authReady: true, isAuthenticated: false, hasTenant: false, user: null, tenant: null };
  return { useAuth: () => guest, useOptionalAuth: () => guest };
});
vi.mock('next/navigation', () => {
  const router = { push: vi.fn(), replace: vi.fn() };
  return { useSearchParams: () => new URLSearchParams(''), usePathname: () => '/create', useRouter: () => router };
});
vi.mock('@/lib/team/useTeamRoster', async () => (await import('@/test/emptyTeamRoster')).emptyTeamRosterMock());
vi.mock('@/lib/knowledge/useAgentWorldCopy', async () => {
  const copy = (await import('@/i18n/messages/en.json')).default.agentWorldShell;
  return { useAgentWorldCopy: () => copy };
});

import { readGuestWall, resetGuestWall } from '@/domains/guest/application/guestWall';
import { ProjectScopeProvider, useProjectScope } from '@/lib/ProjectScopeContext';
import { CanvasWorldSurface } from './CanvasWorldSurface';

const request = vi.fn(async (_url: unknown) => new Response('{}', { status: 401 }));
/** As `/create` gives the World its project. */
const Page = () => <CanvasWorldSurface projectId={useProjectScope().currentProjectId} library={<p>library</p>} />;

beforeEach(() => {
  vi.stubGlobal('fetch', request);
  request.mockClear();
  resetGuestWall();
  localStorage.setItem('bf-project:none', '11');
});
afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); sessionStorage.clear(); });

it('regression: a pick left from before asks for no project, raises no invitation and leaves the empty lot in view', async () => {
  const { container } = render(<ProjectScopeProvider><Page /></ProjectScopeProvider>);
  await act(async () => undefined);
  expect(container.querySelector('.aw-empty-lot')).not.toBeNull();
  expect(screen.queryByTestId('canvas-knowledge-surface')).toBeNull();
  expect(screen.queryByTestId('agent-world-veil')).toBeNull();
  expect(request.mock.calls.map(([url]) => String(url)).filter((url) => /\/projects\/|\/drive\//.test(url))).toEqual([]);
  expect(readGuestWall().pathname).toBeNull();
});
