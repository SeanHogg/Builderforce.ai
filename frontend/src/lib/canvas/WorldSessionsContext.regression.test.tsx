// @vitest-environment jsdom
/** The sessions every World of the app draws: where one may be put, by the rule the API has, and what is done to one. */
import { act, cleanup, render, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isManaged, type ManagedSessions, type WorldSessions } from '@builderforce/knowledge-graph-view';
import type { SessionArea, WorldSessionRow } from '@builderforce/creation-canvas-contract';
import { MOVED_TOWN_CASE } from '@builderforce/creation-canvas-contract/testing';

const seen = vi.hoisted(() => ({ push: vi.fn(), world: vi.fn(), setWorldArea: vi.fn(), update: vi.fn(), layout: vi.fn(), drafts: vi.fn(), store: vi.fn() }));

vi.mock('next/navigation', () => {
  const router = { push: seen.push };
  return { useSearchParams: () => new URLSearchParams(), usePathname: () => '/create', useRouter: () => router };
});
vi.mock('@/lib/activity/tracker', () => ({ trackActivity: vi.fn() }));
vi.mock('@/lib/AuthContext', () => {
  const member = { isAuthenticated: true, user: { id: 'u' }, tenant: { id: 't' } };
  return { useAuth: () => member, useOptionalAuth: () => member };
});
vi.mock('@/lib/builderforceApi', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/builderforceApi')>();
  return { ...real, creationSessionsApi: { ...real.creationSessionsApi, world: seen.world, setWorldArea: seen.setWorldArea, worldLayout: seen.layout, update: seen.update } };
});
vi.mock('@/lib/pendingWork', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/pendingWork')>()),
  listPendingDrafts: seen.drafts, readHeldBoardNodes: async () => ({ nodes: new Map(), failed: [] }), updateLocalCreationSession: seen.store,
}));
vi.mock('@/lib/localFirst/followDeviceRead', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/localFirst/followDeviceRead')>()),
  followDeviceRead: (read: () => Promise<void>) => ({ first: read(), stop: () => undefined }),
}));

import { askForSessionTool, useSessionToolAsked } from './worldAsked';
import { sessionChatAsked } from './sessionChatAsked';
import { readLayoutAgain } from './worldLayoutStore';
import { sessionsOnGround, WorldSessionsProvider, useWorldSessions } from './WorldSessionsContext';

const { layout, shut, next, shown, madeAt, freeStrip, onShown } = MOVED_TOWN_CASE;
const row = (id: string, title: string, worldArea: SessionArea | null, createdAt: string): WorldSessionRow =>
  ({ id, title, createdAt, worldArea, objectCount: 0, extent: null, needsYou: 0, running: false, canEdit: true });
const SHUT = row('shut', 'Shut', shut, madeAt.shut), NEXT = row('next', 'Next', next, madeAt.next);
const DRAFT = { sessionId: 'mine', title: 'Mine', createdAt: '2026-12-03T00:00:00.000Z', updatedAt: '2026-12-03T00:00:00.000Z' };

/** A page's own and never new: a list made for each render lays the ground again. */
const NOBODY: readonly string[] = [];
async function world(showing: string | null = 'world'): Promise<() => ManagedSessions> {
  let now: WorldSessions | null = null;
  const Probe = () => { now = useWorldSessions(null); return null; };
  await act(async () => { render(<WorldSessionsProvider here={NOBODY} showing={showing}><Probe /></WorldSessionsProvider>); });
  await act(async () => { await readLayoutAgain('u:t'); });
  return () => {
    if (!now || !isManaged(now)) throw new Error('the sessions are not read');
    return now;
  };
}

beforeEach(() => {
  cleanup();
  for (const mock of Object.values(seen)) mock.mockReset();
  seen.layout.mockResolvedValue({ layout, canEdit: true });
  seen.drafts.mockResolvedValue([DRAFT]);
  seen.world.mockResolvedValue({ sessions: [SHUT, NEXT], taken: [] });
  seen.store.mockResolvedValue(undefined);
  seen.update.mockResolvedValue(undefined);
});

it('regression: a session nobody named is told from one that was given a name', async () => {
  seen.world.mockResolvedValue({ sessions: [{ ...SHUT, title: 'Untitled session' }, NEXT], taken: [] });
  const { list } = (await world())();
  expect(['shut', 'next'].map((of) => list.find(({ id }) => id === of)?.unnamed)).toEqual([true, undefined]);
});

it('regression: the sessions of the World on show are read from outside of it as they are now, and none once it is gone', async () => {
  const sessions = await world();
  await act(async () => { await sessions().setArea('mine', freeStrip); });
  expect(sessionsOnGround()?.list).toBe(sessions().list);
  cleanup();
  expect(sessionsOnGround()).toBeNull();
  await world(null);
  expect(sessionsOnGround()).toBeNull();
});

// The same case is asked of the API in `WorldSessionRepository.pglite.test.ts`.
describe('ground under a session since a town was moved onto it', () => {
  it('regression: a move onto the free strip beside the town is accepted', async () => {
    const sessions = await world();
    expect(sessions().list.find(({ id }) => id === 'shut')?.stand).toEqual({ on: 'ground', auto: false, area: shown });
    await act(async () => { expect(await sessions().setArea('mine', freeStrip)).toEqual({ ok: true }); });
    expect(seen.store).toHaveBeenCalledWith('mine', { worldArea: freeStrip });
  });

  it('regression: a move onto the place where that session is shown is refused, with its name', async () => {
    const sessions = await world();
    await act(async () => { expect(await sessions().setArea('mine', onShown)).toEqual({ ok: false, reason: 'overlap', by: { id: 'shut', title: 'Shut' } }); });
    expect(seen.store).not.toHaveBeenCalled();
  });

  it('regression: where the person is not in that session its place is taken too, and has no name', async () => {
    const { x, y, w, h } = shown;
    seen.world.mockResolvedValue({ sessions: [NEXT], taken: [{ x, y, w, h }] });
    const sessions = await world();
    await act(async () => { expect(await sessions().setArea('mine', onShown)).toEqual({ ok: false, reason: 'overlap', by: null }); });
    await act(async () => { expect(await sessions().setArea('mine', freeStrip)).toEqual({ ok: true }); });
  });
});

describe('what is done to a session', () => {
  it('regression: archiving the one the person is in takes them to the whole World, and another one does not', async () => {
    const sessions = await world('shut');
    await act(async () => { await sessions().manage.archive('next'); });
    expect(seen.push).not.toHaveBeenCalled();
    await act(async () => { await sessions().manage.archive('shut'); });
    expect(seen.push.mock.calls).toEqual([['/create']]);
  });

  it('regression: a chat is asked for and its session gone to; a walk to another session asks for none', async () => {
    const sessions = await world();
    act(() => sessions().manage.openChat('next'));
    expect(sessionChatAsked()).toBe('next');
    expect(seen.push).toHaveBeenLastCalledWith('/create/next');
    act(() => sessions().enter('shut'));
    expect(sessionChatAsked()).toBeNull();
    expect(seen.push).toHaveBeenLastCalledWith('/create/shut');
  });

  it('regression: a tool asked for before is not taken in hand in a session that is walked into later', async () => {
    const sessions = await world();
    const take = vi.fn();
    act(() => { askForSessionTool('add', 'shut'); sessions().enter('next'); });
    renderHook(() => useSessionToolAsked('shut', take));
    expect(take).not.toHaveBeenCalled();
  });
});
