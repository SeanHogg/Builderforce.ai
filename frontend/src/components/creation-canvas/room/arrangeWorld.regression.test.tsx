// @vitest-environment jsdom
/** The arrangement of a World file, written through Build's own ways over a real board and its history: one edit, and one Undo takes it back. */
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { PlacedSessionArea, SessionArea, WorldLayoutPatch } from '@builderforce/creation-canvas-contract';
import { SessionDesk, type WorldEditing, type WorldSessions } from '@builderforce/knowledge-graph-view';
import type { ArrangeAnswer, ArrangePlan, ArrangeStep } from '@builderforce/knowledge-graph-view/room-designer';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations'))
  .realCatalogIntlMock((await import('@/i18n/messages/en.json')).default as Record<string, unknown>));

/** `asLaid`: what a render makes of them, for sessions that judge by the ground of that render, as the real ones do. */
const world = vi.hoisted(() => ({ sessions: null as unknown, asLaid: null as ((now: unknown) => unknown) | null, /** Of the last render. */ shown: null as unknown }));
vi.mock('@/lib/canvas/WorldSessionsContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/canvas/WorldSessionsContext')>()),
  useWorldSessions: () => { world.shown = world.asLaid ? world.asLaid(world.sessions) : world.sessions; return world.shown; },
  sessionsOnGround: () => (world.asLaid ? world.shown : world.sessions),
}));
const api = vi.hoisted(() => ({ change: vi.fn() }));
vi.mock('@/lib/builderforceApi', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/builderforceApi')>();
  return { ...real, creationSessionsApi: { ...real.creationSessionsApi, changeWorldLayout: api.change } };
});

import { BoardOnScreenProvider } from '@/lib/canvas/BoardOnScreenContext';
import { changeWorldLayout, openWorldLayout, worldLayoutState } from '@/lib/canvas/worldLayoutStore';
import { objectPlaceId } from '@/lib/canvas/worldPlaceIds';
import type { CreationFlowNode } from '../CreationNode';
import { useCanvasEditing } from '../hooks/useCanvasEditing';
import { useCanvasHistoryCheckpoint } from '../hooks/useCanvasHistoryCheckpoint';
import { CanvasTestProviders } from '../testing/CanvasTestProviders';
import { useMergedBoard } from '../testing/mergedCanvasReads';
import { forgetBuildHistory, setHistoryPorts } from '../worldBuild/buildHistory';
import { leaveBuild } from '../worldBuild/worldBuildStore';
import { useWorldAround } from './useWorldAround';

const note = (id: string) => ({ id, type: 'creation', position: { x: 0, y: 0 }, data: { kind: 'note', title: id } }) as unknown as CreationFlowNode;
const boardState = { hydratedRef: { current: true }, t: (key: string) => key, setFrameFocus: vi.fn(), setNodePanel: vi.fn(), setScopeMode: vi.fn() };
const runtime = { cardsEditable: true, nodesRef: { current: [] as CreationFlowNode[] } };

const AREA: PlacedSessionArea = { x: 1, y: 2, w: 14, h: 10, hue: 40 }, MOVED: PlacedSessionArea = { ...AREA, x: 30 };
const LAMP: WorldLayoutPatch = { decor: { 'd-1': { kind: 'lamp', x: 1, z: 2 } } };
const ground = (patch: WorldLayoutPatch = LAMP): ArrangeStep => ({ kind: 'layout', patch, holds: [{ part: 'landscape', id: 'd-1', name: null, why: 'refused' }] });
const session: ArrangeStep = { kind: 'session', id: 's-1', area: MOVED, holds: [{ part: 'session', id: 's-1', name: 'Launch', why: 'refused' }] };
const MOVE = { id: objectPlaceId('a'), x: 7, z: 0 };
const planOf = (steps: readonly ArrangeStep[], moves: ArrangePlan['objects']['moves'] = []): ArrangePlan =>
  ({ steps, objects: { resizes: [], moves }, changes: { thing: 0, landscape: 1, session: 1, object: moves.length }, takenAway: 0, left: [] });

/** One session on the ground, which goes where it is put. */
function sessionsHere() {
  const setArea = vi.fn(async (id: string, area: SessionArea | null): ReturnType<WorldSessions['setArea']> => {
    const now = world.sessions as WorldSessions;
    world.sessions = { ...now, list: now.list.map((entry) => (entry.id !== id ? entry : { ...entry, stand: area && !('off' in area) ? { on: 'ground', auto: false, area } : { on: 'off' } })) };
    return { ok: true };
  });
  const entry = { id: 's-1', title: 'Launch', stand: { on: 'ground', auto: false, area: AREA }, objectCount: 1, needsYou: 0, running: false, canEdit: true };
  world.sessions = { list: [entry], entered: 's-1', taken: [], enter: vi.fn(), setArea, manage: { desk: new SessionDesk() } } as unknown as WorldSessions;
  return setArea;
}
const areaNow = () => { const { stand } = (world.sessions as WorldSessions).list[0]!; return stand.on === 'ground' ? stand.area : null; };
const lamps = () => Object.keys(worldLayoutState().layout.decor);

/** Takes the arrangement back as the sessions' desk does, without the page it was done on. */
async function takenBack() {
  const sessions = world.sessions as WorldSessions, step = sessions.manage!.desk.state.steps.at(-1);
  if (step?.kind !== 'arranged') throw new Error('the last step is no arrangement');
  const back = step.back(sessions);
  await act(async () => { await vi.advanceTimersByTimeAsync(100); });
  return back;
}

/** Short enough that the page is drawn between two parts of it, as it is for a person. */
const ROUNDS = [0, 50, ...Array.from({ length: 12 }, () => 1)];

let boards = 0;
/** `slow`: how long the board takes to show a change. */
async function open({ slow = 0 } = {}) {
  const sessionId = `s-arrange-${boards += 1}`;
  const wrapper = ({ children }: { children: ReactNode }) => <BoardOnScreenProvider onScreen><CanvasTestProviders sessionId={sessionId} boardState={boardState} runtime={runtime}>{children}</CanvasTestProviders></BoardOnScreenProvider>;
  const moved = vi.fn();
  const { result, unmount } = renderHook(() => {
    useCanvasHistoryCheckpoint();
    const board = useMergedBoard();
    const objects = {
      editable: true, carried: () => [], resize: vi.fn(),
      move: (moves: Parameters<WorldEditing['move']>[0]) => {
        moved(moves);
        const put = () => board.setNodes((nodes) => nodes.map((node) => { const to = moves.find(({ id }) => id === objectPlaceId(node.id)); return to ? { ...node, position: { x: to.x, y: to.z } } : node; }));
        if (slow) setTimeout(put, slow); else put();
      },
    } as unknown as WorldEditing;
    return { board, editing: useCanvasEditing(), around: useWorldAround(sessionId, objects) };
  }, { wrapper });
  const settle = (ms = 1_500) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  const inRounds = async () => { for (const ms of ROUNDS) await settle(ms); };
  const add = () => result.current.board.setNodes((nodes) => [...nodes, note('b')]);
  act(() => { result.current.board.setNodes([note('a')]); result.current.board.setEdges([]); });
  await settle();
  // As the World on show says it (`useWorldBuild`).
  setHistoryPorts({ sessions: world.sessions as never });
  return {
    settle, moved, close: unmount, allowed: () => result.current.around.arrange!.allowed,
    at: () => result.current.board.nodes[0]!.position.x,
    add, change: () => act(add),
    /** The sessions as the last render has them. */
    sessions: () => result.current.around.sessions,
    count: () => result.current.board.nodes.length,
    undo: async () => { await act(async () => { result.current.editing.undo(); }); await inRounds(); },
    apply: async (plan: ArrangePlan): Promise<ArrangeAnswer> => {
      let answer: Promise<ArrangeAnswer> = Promise.resolve({ done: false, left: [] });
      await act(async () => { answer = result.current.around.arrange!.apply(plan, 'my-world'); });
      await inRounds();
      for (let more = 0; more < 3; more += 1) await settle();
      return answer;
    },
  };
}

beforeEach(() => { localStorage.clear(); vi.useFakeTimers(); api.change.mockReset(); openWorldLayout('someone:else'); openWorldLayout(null); });
afterEach(() => { world.asLaid = null; forgetBuildHistory(); setHistoryPorts({ sessions: null }); leaveBuild(); vi.useRealTimers(); });

it('regression: the ground, a session and the objects are one edit, and one Undo takes all of it back', async () => {
  const setArea = sessionsHere(), canvas = await open();
  expect(await canvas.apply(planOf([ground(), session], [MOVE]))).toMatchObject({ done: true, left: [] });
  expect([canvas.at(), lamps(), areaNow()]).toEqual([7, ['d-1'], MOVED]);
  expect(canvas.moved).toHaveBeenCalledOnce();
  expect((world.sessions as WorldSessions).manage!.desk.state.steps).toMatchObject([{ kind: 'arranged', title: 'my-world' }]);

  await canvas.undo();
  expect([canvas.at(), lamps(), areaNow()]).toEqual([0, [], AREA]);
  expect(setArea.mock.calls).toEqual([['s-1', MOVED], ['s-1', AREA]]);
  expect((world.sessions as WorldSessions).manage!.desk.state.steps).toEqual([]);
});

it('regression: an edit of the board after it goes back first, and the arrangement with the next Undo', async () => {
  sessionsHere();
  const canvas = await open();
  await canvas.apply(planOf([session], [MOVE]));
  canvas.change();
  await canvas.settle();
  await canvas.undo();
  expect([canvas.count(), canvas.at(), areaNow()]).toEqual([1, 7, MOVED]);
  await canvas.undo();
  expect([canvas.at(), areaNow()]).toEqual([0, AREA]);
});

it('regression: the ground alone is one step of Build, without any session', async () => {
  world.sessions = null;
  const canvas = await open();
  const { undone, ...answer } = await canvas.apply(planOf([ground()])), told = vi.fn();
  expect(answer).toEqual({ done: true, left: [] });
  expect(lamps()).toEqual(['d-1']);
  const stop = undone!(told);
  expect(told).not.toHaveBeenCalled();
  await canvas.undo();
  expect(lamps()).toEqual([]);
  expect(told).toHaveBeenCalled();
  stop();
});

it('regression: who listens is told that the arrangement was taken back, also when they only ask after that', async () => {
  sessionsHere();
  const canvas = await open(), { undone } = await canvas.apply(planOf([session], [MOVE])), told = vi.fn(), stopped = vi.fn(), late = vi.fn();
  undone!(told);
  undone!(stopped)();
  expect(told).not.toHaveBeenCalled();
  await canvas.undo();
  expect(told).toHaveBeenCalledOnce();
  expect(stopped).not.toHaveBeenCalled();
  undone!(late);
  expect(late).toHaveBeenCalledOnce();
});

it('regression: a session goes back by the ground as it is laid out then, once what was put there after it is gone', async () => {
  const setArea = sessionsHere();
  // Each render judges by its own ground: the lamp stands where the session was.
  world.asLaid = (now) => {
    const { layout } = worldLayoutState();
    return { ...(now as WorldSessions), setArea: async (id: string, area: SessionArea | null) => (area && 'x' in area && area.x === AREA.x && layout.decor['d-1'] ? { ok: false, reason: 'refused' } : setArea(id, area)) };
  };
  const canvas = await open();
  expect(await canvas.apply(planOf([session, ground()]))).toMatchObject({ done: true, left: [] });
  setHistoryPorts({ sessions: canvas.sessions() as never });
  await canvas.undo();
  expect([lamps(), areaNow()]).toEqual([[], AREA]);
  expect((world.sessions as WorldSessions).manage!.desk.state.steps).toEqual([]);
});

it('regression: an edit of the board while the rest was written goes back first, and the arrangement still with the next Undo', async () => {
  const setArea = sessionsHere(), canvas = await open(), put = setArea.getMockImplementation()!;
  setArea.mockImplementationOnce((id, area) => { canvas.add(); return put(id, area); });
  expect(await canvas.apply(planOf([session], [MOVE]))).toMatchObject({ done: true, left: [] });
  expect(canvas.count()).toBe(2);
  await canvas.undo();
  expect([canvas.count(), canvas.at(), areaNow()]).toEqual([1, 7, MOVED]);
  await canvas.undo();
  expect([canvas.at(), areaNow()]).toEqual([0, AREA]);
});

it('regression: objects of a board that takes its time are not told as refused, and Undo takes them back', async () => {
  sessionsHere();
  const canvas = await open({ slow: 1_600 });
  expect(await canvas.apply(planOf([session], [MOVE]))).toMatchObject({ done: true, left: [] });
  expect([canvas.at(), areaNow()]).toEqual([7, MOVED]);
  await canvas.undo();
  expect([canvas.at(), areaNow()]).toEqual([0, AREA]);
});

it('regression: an object the board does not move is told by its id, and the others are moved', async () => {
  sessionsHere();
  const canvas = await open();
  expect(await canvas.apply(planOf([], [MOVE, { ...MOVE, id: 'object:gone' }]))).toMatchObject({ done: true, left: [{ part: 'object', id: 'object:gone', name: null, why: 'refused' }] });
  expect(canvas.at()).toBe(7);
});

it('regression: an edit made while the sessions go back is kept, and the objects go back after it', async () => {
  const setArea = sessionsHere(), canvas = await open(), put = setArea.getMockImplementation()!;
  await canvas.apply(planOf([session], [MOVE]));
  setArea.mockImplementationOnce((id, area) => { canvas.add(); return put(id, area); });
  await canvas.undo();
  expect([canvas.count(), canvas.at(), areaNow()]).toEqual([2, 7, AREA]);
  await canvas.undo();
  expect([canvas.count(), canvas.at()]).toEqual([1, 7]);
  await canvas.undo();
  expect(canvas.at()).toBe(0);
});

it('regression: who may not change the workspace changes nothing, and nothing is asked of it', async () => {
  const setArea = sessionsHere(), canvas = await open();
  act(() => openWorldLayout('person:workspace'));
  expect(canvas.allowed()).toBe(false);
  expect(await canvas.apply(planOf([ground(), session], [MOVE]))).toEqual({ done: false, left: [] });
  for (const asked of [api.change, setArea, canvas.moved]) expect(asked).not.toHaveBeenCalled();
});

it('regression: what the workspace does not take is told, and the rest is done', async () => {
  const setArea = sessionsHere(), canvas = await open();
  setArea.mockResolvedValueOnce({ ok: false, reason: 'failed' });
  expect(await canvas.apply(planOf([session, ground()]))).toMatchObject({ done: true, left: session.holds });
  expect([lamps(), areaNow()]).toEqual([['d-1'], AREA]);
  await canvas.undo();
  expect(lamps()).toEqual([]);
});

it.each([
  ['a newer change of the ground is kept', () => { void changeWorldLayout({ decor: { 'd-1': { kind: 'lamp', x: 5, z: 6 } } }); }, { kind: 'lamp', x: 5, z: 6 }],
  ['a session the person may not move any more stays', () => { const now = world.sessions as WorldSessions; world.sessions = { ...now, list: now.list.map((entry) => ({ ...entry, canEdit: false })) }; }, LAMP.decor!['d-1']],
])('regression: %s, nothing else goes back either, and the next Undo takes the step before', async (_, since, lamp) => {
  const setArea = sessionsHere(), canvas = await open();
  canvas.change();
  await canvas.settle();
  await canvas.apply(planOf([ground(), session]));
  act(since);
  await canvas.undo();
  expect([canvas.count(), worldLayoutState().layout.decor['d-1'], areaNow()]).toEqual([2, lamp, MOVED]);
  expect(setArea).toHaveBeenCalledOnce();
  await canvas.undo();
  expect(canvas.count()).toBe(1);
});

it('regression: what did not reach the workspace is taken back by the next Undo', async () => {
  const setArea = sessionsHere(), canvas = await open();
  await canvas.apply(planOf([ground(), session]));
  setArea.mockResolvedValueOnce({ ok: false, reason: 'failed' });
  await canvas.undo();
  expect([lamps(), areaNow()]).toEqual([['d-1'], MOVED]);
  await canvas.undo();
  expect([lamps(), areaNow()]).toEqual([[], AREA]);
});

it('regression: the ground in several parts is done without any session, and each part goes back', async () => {
  world.sessions = null;
  const canvas = await open();
  expect(await canvas.apply(planOf([ground(), ground({ decor: { 'd-2': { kind: 'lamp', x: 9, z: 2 } } })]))).toMatchObject({ done: true, left: [] });
  expect(lamps()).toEqual(['d-1', 'd-2']);
  await canvas.undo();
  expect(lamps()).toEqual(['d-1']);
  await canvas.undo();
  expect(lamps()).toEqual([]);
});

it('regression: once the person is in another workspace the rest is not written, and nothing is taken back there', async () => {
  const setArea = sessionsHere(), canvas = await open(), put = setArea.getMockImplementation()!;
  setArea.mockImplementationOnce((id, area) => { openWorldLayout('person:workspace'); return put(id, area); });
  expect(await canvas.apply(planOf([session, ground()]))).toMatchObject({ done: true, left: ground().holds });
  expect(await takenBack()).toEqual({ ok: false, reason: 'session_changed' });
  expect([lamps(), areaNow()]).toEqual([[], MOVED]);
  expect(setArea).toHaveBeenCalledOnce();
  expect(api.change).not.toHaveBeenCalled();
});

it('regression: once the canvas is gone an arrangement with objects is not taken back in part', async () => {
  const setArea = sessionsHere(), canvas = await open();
  await canvas.apply(planOf([session, ground()], [MOVE]));
  canvas.close();
  expect(await takenBack()).toEqual({ ok: false, reason: 'session_changed' });
  expect([lamps(), areaNow()]).toEqual([['d-1'], MOVED]);
  expect(setArea).toHaveBeenCalledOnce();
});

it('regression: one without objects is taken back in the World that is on show then', async () => {
  sessionsHere();
  const canvas = await open();
  await canvas.apply(planOf([session, ground()]));
  canvas.close();
  expect(await takenBack()).toEqual({ ok: true });
  expect([lamps(), areaNow()]).toEqual([[], AREA]);
});

it('regression: when none of it is taken it is no step', async () => {
  const setArea = sessionsHere(), canvas = await open();
  setArea.mockResolvedValueOnce({ ok: false, reason: 'failed' });
  expect(await canvas.apply(planOf([session]))).toEqual({ done: false, left: session.holds });
  expect((world.sessions as WorldSessions).manage!.desk.state.steps).toEqual([]);
});
