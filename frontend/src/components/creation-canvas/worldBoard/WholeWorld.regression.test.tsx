// @vitest-environment jsdom
/** regression: /create is the one World with every session's area, whatever the project, and a board's objects stand inside its session's area. */
import { act, cleanup, render, renderHook, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { boardRectToGround, groundRefusal, type AgentWorldSurfaceProps, type WorldSessions, type WorldTown } from '@builderforce/knowledge-graph-view';
import {
  DESIGN_LAYOUT, WORLD_BOUNDS, areasOverlap, fixedSites, readWorldLayout, sitesAsLaid, worldThingId,
  type BoardExtent, type SessionArea, type SessionAreaRect, type WorldSessionRow,
} from '@builderforce/creation-canvas-contract';
import { useBoardPlaceAsked } from '@/lib/canvas/boardPlaceAsked';
import { readLayoutAgain } from '@/lib/canvas/worldLayoutStore';
import { WorldSessionsProvider, useWorldSessions } from '@/lib/canvas/WorldSessionsContext';
import { readWorldSessions } from '@/lib/canvas/worldSessionsStore';

const seen = vi.hoisted(() => ({
  props: undefined as unknown, push: vi.fn(), world: vi.fn(), setWorldArea: vi.fn(), signedIn: true,
  layout: vi.fn(), drafts: vi.fn(), objects: vi.fn(), store: vi.fn(), reread: () => undefined as unknown,
}));

vi.mock('next/navigation', () => {
  const router = { push: seen.push };
  return { useSearchParams: () => new URLSearchParams(), usePathname: () => '/create', useRouter: () => router };
});
vi.mock('@/lib/AuthContext', () => {
  const member = { isAuthenticated: true, user: { id: 'u' }, tenant: { id: 't' } }, guest = { isAuthenticated: false, user: null, tenant: null };
  const auth = () => (seen.signedIn ? member : guest);
  return { useAuth: auth, useOptionalAuth: auth };
});
vi.mock('@/lib/builderforceApi', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/builderforceApi')>();
  return { ...real, creationSessionsApi: { ...real.creationSessionsApi, world: seen.world, setWorldArea: seen.setWorldArea, worldLayout: seen.layout } };
});
vi.mock('@/lib/pendingWork', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/pendingWork')>()),
  listPendingDrafts: seen.drafts, readHeldBoardNodes: seen.objects, updateLocalCreationSession: seen.store,
}));
vi.mock('@/lib/localFirst/followDeviceRead', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/localFirst/followDeviceRead')>()),
  followDeviceRead: (read: () => Promise<void>) => { seen.reread = read; return { first: read(), stop: () => undefined }; },
}));
const TOWNS = vi.hoisted(() => [{ id: 'make', name: 'Make', hue: 'areaMake', places: [] }]);
vi.mock('./useWorldTowns', () => ({ useWorldTowns: () => TOWNS as unknown as WorldTown[] }));
vi.mock('@/lib/team/useTeamRoster', async () => (await import('@/test/emptyTeamRoster')).emptyTeamRosterMock());
vi.mock('@/lib/knowledge/useAgentWorldCopy', () => ({ useAgentWorldCopy: () => ({}) }));
vi.mock('@builderforce/knowledge-graph-view', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@builderforce/knowledge-graph-view')>()),
  AgentWorldSurface: (props: AgentWorldSurfaceProps) => { seen.props = props; return <aside>{props.tabPanels?.sessions}</aside>; },
}));

import { BoardPlaceProvider, useBoardPlace, type BoardPlace } from './boardPlace';
import { everyWorldPlaceIds } from '../testing/everyWorldPlaceIds';
import { WholeWorld } from './WholeWorld';

const row = (id: string, extent: WorldSessionRow['extent'] = null, worldArea: SessionArea | null = null): WorldSessionRow => ({
  id, title: id, createdAt: '2027-01-01', worldArea, objectCount: 2, extent, needsYou: 0, running: false, canEdit: true,
});
const draft = (sessionId: string, worldArea?: SessionArea) => ({ sessionId, title: sessionId, createdAt: '2027-01-02', updatedAt: '2027-01-03', worldArea });
const shown = () => seen.props as AgentWorldSurfaceProps;
const areaOf = (id: string): SessionAreaRect & { hue: number } => {
  const stand = shown().sessions?.list.find((session) => session.id === id)?.stand;
  if (stand?.on !== 'ground') throw new Error(`${id} has no area`);
  return stand.area;
};
const whole = (projectId: number | null = null) => act(async () => { render(<WholeWorld projectId={projectId} library={<p>library</p>} />); });

/** The place the open board `id` is given, its objects lying in `extent`. */
async function placeOf(id: string, extent: BoardExtent | null, loaded = true): Promise<{ origin: BoardPlace['origin']; area: NonNullable<BoardPlace['area']>; known: boolean }> {
  let place: BoardPlace | undefined;
  const Probe = () => { place = useBoardPlace(); return null; };
  const here = [id];
  await act(async () => { render(<WorldSessionsProvider here={here} showing={id}><BoardPlaceProvider sessionId={id} extent={extent} loaded={loaded}><Probe /></BoardPlaceProvider></WorldSessionsProvider>); });
  if (!place?.area) throw new Error('the session has no area');
  return { origin: place.origin, area: place.area, known: place.known };
}
function expectHeld({ origin, area }: Awaited<ReturnType<typeof placeOf>>, { minX, minY, maxX, maxY }: BoardExtent) {
  const { x, z, width, depth } = boardRectToGround({ x: minX, y: minY, width: maxX - minX, height: maxY - minY }, origin);
  expect(x - width / 2).toBeGreaterThanOrEqual(area.x);
  expect(x + width / 2).toBeLessThanOrEqual(area.x + area.w);
  expect(z - depth / 2).toBeGreaterThanOrEqual(area.y);
  expect(z + depth / 2).toBeLessThanOrEqual(area.y + area.h);
}

beforeEach(() => {
  seen.props = undefined;
  seen.signedIn = true;
  seen.layout.mockReset().mockResolvedValue({ layout: DESIGN_LAYOUT, canEdit: true });
  for (const mock of [seen.push, seen.world, seen.setWorldArea, seen.drafts, seen.objects, seen.store]) mock.mockReset();
  seen.world.mockResolvedValue({ sessions: [], taken: [] });
  seen.drafts.mockResolvedValue([]);
  seen.objects.mockResolvedValue({ nodes: new Map(), failed: [] });
});

it('regression: with no project chosen the World still shows every session\'s area, none entered, and the list beside it', async () => {
  seen.world.mockResolvedValue({ sessions: [row('a'), row('b')], taken: [] });
  await whole();
  const { sessions } = shown();
  expect(sessions?.entered).toBeNull();
  expect(sessions?.list.map(({ id, stand }) => [id, stand.on])).toEqual([['a', 'ground'], ['b', 'ground']]);
  expect(screen.getByText('library')).toBeTruthy();
  sessions?.enter('b');
  expect(seen.push).toHaveBeenCalledWith('/create/b');
});

it('regression: a board\'s objects stand inside its session\'s area, wherever they lie on the board', async () => {
  seen.world.mockResolvedValue({ sessions: [row('a'), row('far', { minX: 4000, minY: -2000, maxX: 4400, maxY: -1800 })], taken: [] });
  const extent = { minX: 4000, minY: -2000, maxX: 4660, maxY: -1620 };
  expectHeld(await placeOf('far', extent), extent);
});

it('regression: an entered session\'s area holds all of its board, also what the list of sessions did not tell', async () => {
  seen.world.mockResolvedValue({ sessions: [row('large', { minX: 0, minY: 0, maxX: 300, maxY: 200 }), row('beside')], taken: [] });
  const extent = { minX: -500, minY: -400, maxX: 3000, maxY: 1500 };
  const entered = await placeOf('large', extent);
  expectHeld(entered, extent);
  // Going back out to the whole World, it stands where it stood.
  await whole();
  expect(areaOf('large')).toMatchObject(entered.area);
});

it('regression: entering a board larger than it was listed moves no other session, nor does a list that is read again and tells more', async () => {
  const ids = Array.from({ length: 12 }, (_, i) => `s${i}`), rows = ids.map((id) => row(id, { minX: 0, minY: 0, maxX: 300, maxY: 200 }));
  seen.world.mockResolvedValue({ sessions: rows, taken: [] });
  await whole();
  const before = ids.map(areaOf);
  cleanup();
  const extent = { minX: -500, minY: -400, maxX: 3000, maxY: 1500 };
  const entered = await placeOf('s0', extent);
  expectHeld(entered, extent);
  cleanup();
  seen.world.mockResolvedValue({ sessions: rows.map((one) => (one.id === 's3' ? { ...one, objectCount: 30, extent } : one)), taken: [] });
  await whole();
  expect(areaOf('s0')).toMatchObject(entered.area);
  expect(areaOf('s3').w).toBeGreaterThan(before[3]!.w);
  for (const [i, id] of ids.entries()) if (i !== 0 && i !== 3) expect(areaOf(id)).toEqual(before[i]);
});

it('regression: a board that was emptied has its place once it has loaded, though the list still tells of objects', async () => {
  seen.world.mockResolvedValue({ sessions: [row('emptied')], taken: [] });
  expect((await placeOf('emptied', null, false)).known).toBe(false);
  cleanup();
  expect((await placeOf('emptied', null)).known).toBe(true);
});

it('regression: a board too large for the island stands out at sea and covers nobody', async () => {
  seen.world.mockResolvedValue({ sessions: [row('huge'), row('small')], taken: [] });
  const extent = { minX: 0, minY: 0, maxX: 30_000, maxY: 400 };
  const huge = await placeOf('huge', extent);
  expectHeld(huge, extent);
  expect(groundRefusal(huge.area, [])).toEqual({ reason: 'edge' });
  cleanup();
  await whole();
  const small = areaOf('small');
  expect(huge.area.x).toBeGreaterThan(small.x + small.w);
});

it('regression: back at the window, the ground is read again', async () => {
  seen.world.mockResolvedValue({ sessions: [row('one')], taken: [] });
  await whole();
  seen.world.mockResolvedValue({ sessions: [row('one'), row('two')], taken: [] });
  const later = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_000);
  await act(async () => { window.dispatchEvent(new Event('focus')); });
  later.mockRestore();
  expect(shown().sessions?.list.map(({ id }) => id)).toEqual(['one', 'two']);
});

it('regression: signed out, this device\'s drafts stand on the ground at /create', async () => {
  seen.signedIn = false;
  seen.drafts.mockResolvedValue([draft('d1'), draft('d2')]);
  const note = (id: string, x: number, y: number) => ({ id, position: { x, y }, data: { kind: 'note', title: id } });
  seen.objects.mockResolvedValue({ nodes: new Map([['d1', [note('n1', 0, 0), note('n2', 500, 300)]]]), failed: [] });
  await whole();
  expect(seen.world).not.toHaveBeenCalled();
  expect(shown().sessions?.list.map(({ id, stand, objectCount }) => [id, stand.on, objectCount])).toEqual([['d1', 'ground', 2], ['d2', 'ground', 0]]);
});

it('regression: a signed-in person\'s drafts stand beside the workspace\'s sessions, and one the workspace has stands once', async () => {
  seen.world.mockResolvedValue({ sessions: [row('saved'), row('taken-in')], taken: [] });
  seen.drafts.mockResolvedValue([draft('taken-in'), draft('only-here')]);
  await whole();
  expect(shown().sessions?.list.map(({ id }) => id).sort()).toEqual(['only-here', 'saved', 'taken-in']);
});

it('regression: a draft\'s moved area is stored with the draft and stays where it was put', async () => {
  seen.signedIn = false;
  seen.drafts.mockResolvedValue([draft('m1'), draft('m2')]);
  await whole();
  // The spot the rule gave the second one is free once that one is not placed.
  const area = { ...areaOf('m2'), hue: 200 };
  seen.store.mockImplementation(async (id: string, patch: { worldArea: SessionArea }) => { seen.drafts.mockResolvedValue([draft('m1', id === 'm1' ? patch.worldArea : undefined), draft('m2')]); });
  await act(async () => { expect(await shown().sessions?.setArea('m1', area)).toEqual({ ok: true }); });
  expect(seen.store).toHaveBeenCalledWith('m1', { worldArea: area });
  await act(async () => { await seen.reread(); });
  expect(areaOf('m1')).toEqual(area);
});

it('regression: a session stays where it stands when others are deleted or added and the page is opened again', async () => {
  const ids = Array.from({ length: 14 }, (_, i) => `seat${i}`);
  seen.world.mockResolvedValue({ sessions: ids.map((id) => row(id)), taken: [] });
  await whole();
  const before = ids.map(areaOf);
  cleanup();
  seen.world.mockResolvedValue({ sessions: [...ids.filter((_, i) => i !== 0 && i !== 5), 'seat-new'].map((id) => row(id)), taken: [] });
  await whole();
  for (const [i, id] of ids.entries()) if (i !== 0 && i !== 5) expect(areaOf(id)).toEqual(before[i]);
  expect(JSON.parse(localStorage.getItem('builderforce:world:seats:u:t')!)).toMatchObject({ seat3: { x: before[3]!.x, y: before[3]!.y } });
});

it('regression: a place on a town or in the water is refused with what is there, before anybody is asked', async () => {
  seen.world.mockResolvedValue({ sessions: [row('w')], taken: [] });
  await whole();
  const put = (x: number, y: number) => shown().sessions?.setArea('w', { x, y, w: 6, h: 5, hue: 1 });
  const { rect } = fixedSites().find(({ id }) => id === 'make')!;
  expect(await put(rect.x, rect.y)).toEqual({ ok: false, reason: 'site', id: 'make', site: 'town' });
  // The corners of the bounds are sea.
  expect(await put(WORLD_BOUNDS.x + 1, WORLD_BOUNDS.y + 1)).toEqual({ ok: false, reason: 'water' });
  expect(await put(300, 0)).toEqual({ ok: false, reason: 'edge' });
});

it('regression: a town the workspace moved is in the way where it stands now, and nowhere else', async () => {
  seen.world.mockResolvedValue({ sessions: [row('one'), row('two')], taken: [] });
  let ground: WorldSessions | null = null;
  const Probe = () => { ground = useWorldSessions(null); return null; };
  const here: string[] = [], sessions = () => ground!;
  const standsAt = (id: string) => { const stand = sessions().list.find((session) => session.id === id)?.stand; return stand?.on === 'ground' ? stand.area : null; };
  /** The workspace answers this layout from now on, and it is read. */
  const laid = (layout: unknown) => act(async () => { seen.layout.mockResolvedValue({ layout, canEdit: true }); await readLayoutAgain('u:t'); });
  await act(async () => { render(<WorldSessionsProvider here={here} showing="world"><Probe /></WorldSessionsProvider>); });
  const one = standsAt('one')!, two = standsAt('two')!, { rect } = fixedSites().find(({ id }) => id === 'make')!;
  const moved = readWorldLayout({ things: { [worldThingId('town', 'make')]: { x: one.x + one.w / 2, z: one.y + one.h / 2, w: rect.w, d: rect.h } } });
  await laid(moved);
  const sites = sitesAsLaid(fixedSites(), moved), make = sites.find(({ id }) => id === 'make')!;
  expect(sessions().sites).toEqual(sites);
  expect(areasOverlap(standsAt('one')!, make.rect)).toBe(false);
  if (!areasOverlap(two, make.rect)) expect(standsAt('two')).toEqual(two);
  const small = { w: 6, h: 5, hue: 1 };
  expect(await sessions().setArea('one', { x: make.rect.x, y: make.rect.y, ...small })).toEqual({ ok: false, reason: 'site', id: 'make', site: 'town' });
  expect(seen.setWorldArea).not.toHaveBeenCalled();
  const old = { x: rect.x, y: rect.y, ...small };
  seen.setWorldArea.mockResolvedValue({ worldArea: old });
  await act(async () => { expect(await sessions().setArea('one', old)).toEqual({ ok: true }); });
  await laid(DESIGN_LAYOUT);
  expect(sessions().sites).toEqual(fixedSites());
});

it('regression: a draft is not put over a session of the workspace, and is told which one is in the way', async () => {
  seen.world.mockResolvedValue({ sessions: [row('w')], taken: [] });
  await whole();
  const area = { ...areaOf('w'), hue: 200 };
  seen.world.mockResolvedValue({ sessions: [row('w', null, area)], taken: [] });
  seen.drafts.mockResolvedValue([draft('over')]);
  cleanup();
  await whole();
  await act(async () => { expect(await shown().sessions?.setArea('over', area)).toEqual({ ok: false, reason: 'overlap', by: { id: 'w', title: 'w' } }); });
  expect(seen.store).not.toHaveBeenCalled();
});

it.each([true, false])('regression: /create has one header, the World\'s: where you are and what needs you go into its row (signed in: %s)', async (signedIn) => {
  seen.signedIn = signedIn;
  await whole();
  expect(screen.getAllByTestId('agent-world-header')).toHaveLength(1);
  const row = screen.getByTestId('agent-world-header');
  const place = screen.getByTestId('whole-world-place'), needs = screen.getByTestId('whole-world-needs');
  // By identity: a deep comparison of drawn elements walks React's whole tree and never ends.
  const header = shown().header as Record<string, HTMLElement>;
  expect(header.tools).toBe(place);
  expect(header.needs).toBe(needs);
  for (const mount of Object.values(header)) expect(row).toContainElement(mount);
});

it('regression: signed out, the objects of every draft come with it for its ground, and no draft is opened or changed for that', async () => {
  seen.signedIn = false;
  seen.drafts.mockResolvedValue([draft('d1'), draft('d2')]);
  const note = (id: string, x: number, y: number) => ({ id, position: { x, y }, data: { kind: 'note', title: id } });
  seen.objects.mockResolvedValue({ nodes: new Map([['d1', [note('n1', 0, 0)]], ['d2', [note('n2', 0, 0), note('n3', 500, 300)]]]), failed: [] });
  await whole();
  expect(shown().sessions?.list.map(({ id, marks }) => [id, marks?.map(([kind, x, y]) => [kind, x, y])])).toEqual([
    ['d1', [['note', 0, 0]]], ['d2', [['note', 0, 0], ['note', 500, 300]]],
  ]);
  expect(seen.store).not.toHaveBeenCalled();
  expect(seen.push).not.toHaveBeenCalled();
});

it('regression: a signed-in person\'s sessions come with their objects too', async () => {
  seen.world.mockResolvedValue({ sessions: [{ ...row('a'), marks: [['note', 0, 0, 200, 150]] }], taken: [] });
  await whole();
  expect(shown().sessions?.list[0]?.marks).toEqual([['note', 0, 0, 200, 150]]);
});

// The same list is asked of a board's World in `BoardAgentWorld.docks.regression.test.tsx`.
it('regression: every surface and every dock a board\'s World has stands in the whole World too', async () => {
  await whole();
  expect(shown().places?.map(({ id, landmark }) => [id, landmark])).toEqual(everyWorldPlaceIds('room'));
});

it('regression: a place pressed in the whole World opens in the session made last', async () => {
  seen.world.mockResolvedValue({ sessions: [row('old'), { ...row('new'), createdAt: '2027-01-05' }, row('older')], taken: [] });
  await whole();
  act(() => shown().onPlace?.('canvas:insights'));
  expect(seen.push).toHaveBeenLastCalledWith('/create/new');
  const other = vi.fn(), open = vi.fn();
  renderHook(() => useBoardPlaceAsked('old', other));
  renderHook(() => useBoardPlaceAsked('new', open));
  expect(open.mock.calls).toEqual([['canvas:insights']]);
  expect(other).not.toHaveBeenCalled();
});

it.each([
  ['not read yet', () => new Promise(() => undefined)],
  ['not to be read', () => Promise.reject(new Error('down'))],
])('regression: a place pressed while the sessions are %s says so in a panel titled with the place, and opens nothing', async (_, answer) => {
  // Nobody's ground is kept from the test before: an answer that was there stays.
  await readWorldSessions('nobody:else');
  seen.world.mockImplementation(answer);
  await whole();
  const place = shown().places!.find(({ id }) => id === 'canvas:insights')!;
  act(() => shown().onPlace?.(place.id));
  expect(shown().objectView?.title).toBe(place.title);
  const { container } = render(<>{shown().objectView?.body}</>);
  expect(container.querySelector('[role="status"]')?.textContent).toBeTruthy();
  expect(seen.push).not.toHaveBeenCalled();
  act(() => shown().objectView?.onClose());
  expect(shown().objectView).toBeUndefined();
});

it('regression: a walk into another session leaves a place that was pressed before unopened', async () => {
  seen.world.mockResolvedValue({ sessions: [row('a'), row('b')], taken: [] });
  await whole();
  act(() => shown().onPlace?.('dock:files'));
  act(() => shown().sessions?.enter('b'));
  const open = vi.fn();
  for (const id of ['a', 'b']) renderHook(() => useBoardPlaceAsked(id, open));
  expect(open).not.toHaveBeenCalled();
});

it('regression: the towns stand in the whole World too', async () => {
  await whole();
  expect(shown().towns).toBe(TOWNS);
});
