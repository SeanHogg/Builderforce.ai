// @vitest-environment jsdom
/** regression: what a person adds, moves and deletes on a board shows on its session's ground at once, wherever they look at it from next. */
import { act, cleanup, render, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SessionMark, WorldSessionRow } from '@builderforce/creation-canvas-contract';

/** `person`: another one for each test, so none sees what another left. */
const seen = vi.hoisted(() => ({ world: vi.fn(), person: 0 }));
vi.mock('next/navigation', () => {
  const router = { push: vi.fn() };
  return { useSearchParams: () => new URLSearchParams(), usePathname: () => '/create', useRouter: () => router };
});
vi.mock('@/lib/AuthContext', () => {
  const auth = () => ({ isAuthenticated: true, tenant: { id: 't' }, user: { id: `u${seen.person}` } });
  return { useAuth: auth, useOptionalAuth: auth };
});
vi.mock('@/lib/useSessionName', () => { const name = (title: string) => title; return { useSessionName: () => name }; });
vi.mock('./useDraftSessions', () => { const none: unknown[] = []; return { useDraftSessions: () => none }; });
vi.mock('./useWorldLayout', async () => { const { DESIGN_LAYOUT: layout } = await import('@builderforce/creation-canvas-contract'); return { useWorldLayout: () => layout }; });
vi.mock('@/lib/builderforceApi', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/builderforceApi')>();
  return { ...real, creationSessionsApi: { ...real.creationSessionsApi, world: seen.world } };
});

import { BoardPlaceProvider, useBoardExtent, useBoardMarks } from '@/components/creation-canvas/worldBoard/boardPlace';
import type { CreationFlowNode } from '@/components/creation-canvas/CreationNode';
import { WorldSessionsProvider, useWorldSessions, type SessionsOnGround } from './WorldSessionsContext';

const NOTE: SessionMark = ['note', 0, 0, 200, 150];
const row = (id: string): WorldSessionRow => ({
  id, title: id, createdAt: '2027-01-01', worldArea: null, objectCount: 1, extent: { minX: 0, minY: 0, maxX: 200, maxY: 150 }, needsYou: 0, running: false, canEdit: true, marks: [NOTE],
});
const node = (id: string, x: number, data: object = {}) => ({ id, type: 'creation', position: { x, y: 0 }, width: 200, height: 150, data: { kind: 'note', title: id, ...data } }) as unknown as CreationFlowNode;

const look = vi.fn<(ground: SessionsOnGround | null) => void>();
const Look = () => { look(useWorldSessions(null)); return null; };
const marksOf = (id: string) => look.mock.lastCall?.[0]?.list.find((session) => session.id === id)?.marks;
const HERE = ['a'], NOBODY: string[] = [];
function Board({ nodes, loaded, revision }: { nodes: CreationFlowNode[]; loaded: boolean; revision: number | undefined }) {
  return <BoardPlaceProvider sessionId="a" extent={useBoardExtent(nodes)} marks={useBoardMarks(nodes)} loaded={loaded} revision={revision}><Look /></BoardPlaceProvider>;
}
const inSession = (nodes: CreationFlowNode[], loaded = true, revision?: number) => (
  <WorldSessionsProvider here={HERE} showing="a"><Board nodes={nodes} loaded={loaded} revision={revision} /></WorldSessionsProvider>
);
const open = (nodes: CreationFlowNode[], loaded?: boolean, revision?: number) => act(async () => { render(inSession(nodes, loaded, revision)); });
const whole = () => act(async () => { cleanup(); render(<WorldSessionsProvider here={NOBODY} showing=""><Look /></WorldSessionsProvider>); });

beforeEach(() => { look.mockClear(); seen.person += 1; seen.world.mockReset().mockImplementation(async () => ({ sessions: [row('a'), row('b')], taken: [] })); });
afterEach(cleanup);
/** The workspace lists the board at the revision it is opened at. */
const listedAtThree = () => { seen.world.mockImplementation(async () => ({ sessions: [{ ...row('a'), revision: 3 }, row('b')], taken: [] })); };

it('regression: on the whole World a session holds what its board held when it was left, also while the list does not know yet', async () => {
  listedAtThree();
  const places = () => marksOf('a')?.map(([, x]) => x);
  await open([node('one', 40), node('two', 400), node('hidden', 800, { placementHidden: true })], true, 3);
  expect(places()).toEqual([40, 400]);
  await whole();
  expect(places()).toEqual([40, 400]);
  expect(marksOf('b')).toEqual([NOTE]);
});

it('regression: a board that is loaded and empty has nothing standing in its session; one that is not loaded or cannot be read keeps what is listed', async () => {
  listedAtThree();
  await open([], false, 3);
  expect(marksOf('a')).toEqual([NOTE]);
  cleanup();
  await open([], true, 3);
  expect(marksOf('a')).toEqual([]);
});

it('regression: objects that are there before the board is loaded do not stand for the whole of it', async () => {
  listedAtThree();
  await open([node('one', 40)], false, 3);
  expect(marksOf('a')).toEqual([NOTE]);
  cleanup();
  await open([node('one', 40)], true, 3);
  expect(marksOf('a')?.map(([, x]) => x)).toEqual([40]);
});

it('regression: a session whose marks are withheld shows none, also while its board is open', async () => {
  const { marks: _marks, ...bare } = row('a');
  seen.world.mockImplementation(async () => ({ sessions: [{ ...bare, marksWithheld: true, revision: 1 }], taken: [] }));
  await open([node('one', 40)], true, 1);
  expect(marksOf('a')).toBeUndefined();
});

it('regression: the marks of a board are new only when what stands there is', () => {
  const { result, rerender } = renderHook(({ nodes }) => useBoardMarks(nodes), { initialProps: { nodes: [node('one', 40)] } });
  const before = result.current;
  rerender({ nodes: [node('one', 40, { title: 'Renamed' })] });
  expect(result.current).toBe(before);
  rerender({ nodes: [node('one', 41)] });
  expect(result.current).not.toBe(before);
});
