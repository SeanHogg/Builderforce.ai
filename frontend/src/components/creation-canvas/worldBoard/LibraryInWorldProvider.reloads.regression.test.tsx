// @vitest-environment jsdom
/** How often the list in a World is read again: once for what is done in it, and once for every change that came from elsewhere. */
import { act, cleanup, render } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { WorldSessionRow } from '@builderforce/creation-canvas-contract';
import { MOVED_TOWN_CASE } from '@builderforce/creation-canvas-contract/testing';

const seen = vi.hoisted(() => ({ world: vi.fn(), layout: vi.fn() }));
vi.mock('next/navigation', () => {
  const router = { push: vi.fn() };
  return { useSearchParams: () => new URLSearchParams(), usePathname: () => '/create', useRouter: () => router };
});
vi.mock('@/lib/activity/tracker', () => ({ trackActivity: vi.fn() }));
vi.mock('@/lib/AuthContext', () => {
  const member = { isAuthenticated: true, user: { id: 'u' }, tenant: { id: 't' } };
  return { useAuth: () => member, useOptionalAuth: () => member };
});
vi.mock('@/lib/builderforceApi', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/builderforceApi')>();
  return { ...real, creationSessionsApi: { ...real.creationSessionsApi, world: seen.world, worldLayout: seen.layout } };
});
vi.mock('@/lib/pendingWork', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/pendingWork')>()),
  listPendingDrafts: async () => [], readHeldBoardNodes: async () => ({ nodes: new Map(), failed: [] }),
}));
vi.mock('@/lib/localFirst/followDeviceRead', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/localFirst/followDeviceRead')>()),
  followDeviceRead: (read: () => Promise<void>) => ({ first: read(), stop: () => undefined }),
}));

import { useLibraryInWorld, useReloadWithWorld } from '@/components/creation-sessions/libraryInWorld';
import { WorldSessionsProvider } from '@/lib/canvas/WorldSessionsContext';
import { readLayoutAgain } from '@/lib/canvas/worldLayoutStore';
import { noteWorldTitle, readWorldSessions } from '@/lib/canvas/worldSessionsStore';
import { LibraryInWorldProvider } from './LibraryInWorldProvider';

const NOBODY: readonly string[] = [];
const reload = vi.fn();
/** What follows something done in the list. */
const done: { current: () => void } = { current: () => undefined };
const shown: { current: string | null } = { current: null };
function List() {
  const world = useLibraryInWorld(reload);
  done.current = useReloadWithWorld(reload, world);
  shown.current = world?.shown ?? null;
  return null;
}

const row = (title: string): WorldSessionRow =>
  ({ id: 's', title, createdAt: '2026-12-01', worldArea: null, objectCount: 0, extent: null, needsYou: 0, running: false, canEdit: true });
const workspaceHas = (title: string) => seen.world.mockResolvedValue({ sessions: [row(title)], taken: [] });

beforeEach(async () => {
  cleanup();
  seen.layout.mockResolvedValue({ layout: MOVED_TOWN_CASE.layout, canEdit: true });
  workspaceHas('Plan');
  await act(async () => { render(<WorldSessionsProvider here={NOBODY} showing="world"><LibraryInWorldProvider><List /></LibraryInWorldProvider></WorldSessionsProvider>); });
  await act(async () => { await readLayoutAgain('u:t'); });
  expect(shown.current).toContain('Plan');
  reload.mockClear();
});

it('regression: something done in the list reads it again once, also when the ground then shows it', async () => {
  workspaceHas('Budget');
  await act(async () => { done.current(); });
  expect(shown.current).toContain('Budget');
  expect(reload).toHaveBeenCalledTimes(1);
});

it('regression: after something that changes nothing on the ground, a change from elsewhere still reads the list again', async () => {
  await act(async () => { done.current(); });
  expect(reload).toHaveBeenCalledTimes(1);
  workspaceHas('Budget');
  await act(async () => { await readWorldSessions('u:t'); });
  expect(shown.current).toContain('Budget');
  expect(reload).toHaveBeenCalledTimes(2);
});

it('regression: a change from elsewhere while the ground is read for the list reads the list again too', async () => {
  seen.world.mockReturnValue(new Promise(() => undefined));
  await act(async () => { done.current(); });
  await act(async () => { noteWorldTitle('u:t', 's', 'Budget'); });
  expect(shown.current).toContain('Budget');
  expect(reload).toHaveBeenCalledTimes(2);
});
