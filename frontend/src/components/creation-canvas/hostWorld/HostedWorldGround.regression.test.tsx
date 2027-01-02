// @vitest-environment jsdom
/** The ground of a World its host draws: this device's sessions and the towns, signed out and without a board, by the web's own code. */
import { act, cleanup, render, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { WorldGround } from '@builderforce/knowledge-graph-view';
import { setEmbedAuth } from '@/lib/auth';
import { useBoardPlaceAsked } from '@/lib/canvas/boardPlaceAsked';
import { everyWorldPlaceIds } from '../testing/everyWorldPlaceIds';
import { hostWorldPorts } from '../testing/hostWorldPorts';

const seen = vi.hoisted(() => ({ push: vi.fn(), world: vi.fn(), drafts: vi.fn() }));
vi.mock('next/navigation', () => {
  const router = { push: seen.push };
  return { useSearchParams: () => new URLSearchParams(), usePathname: () => '/create', useRouter: () => router };
});
// A host's page has no sign-in of the web's own above it; the one every other test has is a signed-in person's.
vi.mock('@/lib/AuthContext', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/AuthContext')>()), useOptionalAuth: () => null }));
vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));
vi.mock('@/lib/builderforceApi', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/builderforceApi')>();
  return { ...real, creationSessionsApi: { ...real.creationSessionsApi, world: seen.world, worldLayout: async () => ({ layout: { things: {}, scenery: {}, decor: {} }, canEdit: false }) } };
});
vi.mock('@/lib/pendingWork', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/pendingWork')>()),
  listPendingDrafts: seen.drafts, readHeldBoardNodes: async () => ({ nodes: new Map(), failed: [] }),
}));
/** The workspace's roster, and whether it was asked for. */
const team = vi.hoisted(() => ({
  read: vi.fn(), none: { members: [], loading: false, failed: false },
  listed: { members: [{ kind: 'agent', id: 'cto-t7', name: 'Grace' }, { kind: 'agent', id: 'seat:finance', name: 'CFO', seat: 'CFO' }], loading: false, failed: false },
}));
vi.mock('@/lib/team/useTeamRoster', () => ({ useTeamRoster: (read = true) => { team.read(read); return read ? team.listed : team.none; } }));

import { useWorldAreas, WorldAreasProvider } from '../worldBoard/worldAreas';
import { HostedWorldGround } from './HostedWorldGround';

const row = { id: 'saved', title: 'Saved', createdAt: '2027-01-01', worldArea: null, objectCount: 0, extent: null, needsYou: 0, running: false, canEdit: true };
const token = (claims: object) => `h.${btoa(JSON.stringify(claims))}.s`;

async function ground(sessionId: string | undefined, readable = true) {
  const setGround = vi.fn<(ground: WorldGround | null) => void>();
  const ports = hostWorldPorts({ setGround });
  const view = render(<HostedWorldGround ports={ports} sessionId={sessionId} readable={readable}><p>board</p></HostedWorldGround>);
  // The drafts and the workspace's sessions are read.
  await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 0); }); });
  return { last: () => setGround.mock.lastCall![0], unmount: view.unmount, ports };
}

beforeEach(() => {
  localStorage.clear();
  seen.push.mockClear();
  seen.world.mockReset().mockResolvedValue({ sessions: [row], taken: [] });
  seen.drafts.mockReset().mockResolvedValue([{ sessionId: 'd1', title: 'Draft', createdAt: '2027-01-02', updatedAt: '2027-01-02' }]);
});
afterEach(async () => { cleanup(); await act(async () => { setEmbedAuth(null); }); });

it('regression: signed out, this device\'s sessions and the towns stand, and nothing is asked of the workspace', async () => {
  const { last, unmount } = await ground(undefined);
  expect(last()!.sessions!.list.map(({ id }) => id)).toEqual(['d1']);
  expect(last()!.sessions!.entered).toBeNull();
  expect(last()!.towns.length).toBeGreaterThan(0);
  expect(seen.world).not.toHaveBeenCalled();
  unmount();
  expect(last()).toBeNull();
});

it('regression: with the workspace the host handed over its sessions stand too, and one is entered by its address', async () => {
  setEmbedAuth(token({ tid: 7, sub: 'ann' }));
  const { last } = await ground('saved');
  expect(last()!.sessions!.list.map(({ id }) => id).sort()).toEqual(['d1', 'saved']);
  expect(last()!.sessions!.entered).toBe('saved');
  last()!.sessions!.enter('d1');
  expect(seen.push).toHaveBeenCalledWith('/create/d1');
});

it('regression: with no board every place of the web\'s World stands, but the chat, which the host has beside the World', async () => {
  const { last } = await ground(undefined);
  expect(last()!.whole!.places.map(({ id, landmark }) => [id, landmark])).toEqual(everyWorldPlaceIds('room').filter(([id]) => id !== 'canvas:chat'));
  expect(last()!.whole!.places.every(({ title }) => title !== '')).toBe(true);
});

it('regression: a place pressed with no board opens in the session made last, and in the entered one while its board is on its way', async () => {
  setEmbedAuth(token({ tid: 7, sub: 'ann' }));
  const open = vi.fn();
  (await ground(undefined)).last()!.whole!.onPlace('dock:files');
  expect(seen.push).toHaveBeenCalledExactlyOnceWith('/create/d1');
  renderHook(() => useBoardPlaceAsked('d1', open));
  expect(open.mock.calls).toEqual([['dock:files']]);
  cleanup();
  const inside = (await ground('saved')).last()!.whole!;
  inside.onPlace('canvas:insights');
  renderHook(() => useBoardPlaceAsked('saved', open));
  expect(open).toHaveBeenLastCalledWith('canvas:insights');
  expect(seen.push).toHaveBeenCalledOnce();
});

it('regression: a place pressed where there is no session yet begins one', async () => {
  seen.drafts.mockResolvedValue([]);
  const { last } = await ground(undefined), { desk } = last()!.sessions!.manage!;
  act(() => last()!.whole!.onPlace('canvas:insights'));
  expect(desk.state.task).toEqual({ kind: 'name' });
  act(() => desk.stop());
});

it.each([
  { who: 'signed out', claims: null, leads: ['idea CEO', 'make CTO', 'run CRO', 'measure CFO', 'reach CMO'] },
  { who: 'signed in', claims: { tid: 7, sub: 'ann' }, leads: ['make Grace', 'measure CFO'] },
])('regression: $who and with no board, a host\'s World has the same leads at its towns as the web\'s', async ({ claims, leads }) => {
  if (claims) setEmbedAuth(token(claims));
  team.read.mockClear();
  const led = (towns: WorldGround['towns'] | undefined) => towns?.flatMap(({ id, lead }) => (lead ? [`${id} ${lead.name}`] : []));
  const { last } = await ground(undefined);
  expect(led(last()!.towns)).toEqual(leads);
  cleanup();
  expect(led(renderHook(useWorldAreas, { wrapper: WorldAreasProvider }).result.current.towns)).toEqual(leads);
  // Signed out the workspace's roster is not asked for.
  if (!claims) expect(team.read).not.toHaveBeenCalledWith(true);
});

it.each([null, { tid: 7, sub: 'ann' }])('regression: a host\'s World manages sessions as the web does, signed out too (%o)', async (claims) => {
  if (claims) setEmbedAuth(token(claims));
  const { manage } = (await ground(undefined)).last()!.sessions!;
  for (const act of ['create', 'rename', 'contents', 'merge', 'unmerge', 'archive', 'unarchive', 'remove', 'restore', 'openChat', 'openObject'] as const) expect(manage![act], act).toBeTypeOf('function');
});

it('regression: an object of another session is gone to by its own address', async () => {
  (await ground('d1')).last()!.sessions!.manage!.openObject!('saved', 'mail');
  expect(seen.push).toHaveBeenCalledExactlyOnceWith('/create/saved?focus=mail');
});

it.each(['deleted', 'archived'] as const)('regression: the host is told when the session it is in was %s, and of no other', async (kind) => {
  const { last, ports } = await ground('d1'), { desk } = last()!.sessions!.manage!;
  act(() => desk.did({ kind, id: 'saved', title: 'Saved' }));
  expect(ports.onGone).not.toHaveBeenCalled();
  act(() => desk.did({ kind, id: 'd1', title: 'Draft' }));
  expect(ports.onGone).toHaveBeenCalledExactlyOnceWith('d1');
  act(() => { for (const step of desk.state.steps) desk.undone(step); });
});

it('regression: a session that left this World, came back elsewhere and is entered again is not told as gone, until it leaves once more', async () => {
  const { desk } = (await ground(undefined)).last()!.sessions!.manage!;
  act(() => desk.did({ kind: 'archived', id: 'd1', title: 'Draft' }));
  cleanup();
  const { ports } = await ground('d1');
  act(() => desk.did({ kind: 'moved', id: 'd1', title: 'Draft', before: null }));
  expect(ports.onGone).not.toHaveBeenCalled();
  act(() => desk.did({ kind: 'archived', id: 'd1', title: 'Draft' }));
  expect(ports.onGone).toHaveBeenCalledExactlyOnceWith('d1');
  act(() => { for (const step of desk.state.steps) desk.undone(step); });
  expect(ports.onGone).toHaveBeenCalledOnce();
});

it('regression: while the workspace cannot be read no sessions are offered, so the World can say why; the towns stay', async () => {
  const { last } = await ground(undefined, false);
  expect(last()!.sessions).toBeNull();
  expect(last()!.towns.length).toBeGreaterThan(0);
});

it('regression: a town picked in the header is the flight the host\'s World makes, once', async () => {
  const { last } = await ground(undefined);
  const { stages, onStage } = last()!.flight;
  act(() => onStage!(stages![0]!.id));
  const { visit } = last()!.flight;
  expect(visit).toMatchObject({ town: stages![0]!.id });
  act(() => last()!.flight.onVisited!(visit!.nonce));
  expect(last()!.flight.visit).toBeUndefined();
  act(() => last()!.flight.onLeftTown!());
});
