// @vitest-environment jsdom
/** regression: a step that cannot be taken back never stands in the way of the others, and none of them overwrites what is newer. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DESIGN_LAYOUT, changedSince, patchedLayout, type LayoutRefusal, type PlacedSessionArea, type SessionArea, type WorldLayout, type WorldLayoutChange,
} from '@builderforce/creation-canvas-contract';
import { SessionDesk, undoStep, type ManagedSessions, type SessionStep, type WorldSessions } from '@builderforce/knowledge-graph-view';

const api = vi.hoisted(() => ({ read: vi.fn(), change: vi.fn() }));
vi.mock('@/lib/builderforceApi', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/builderforceApi')>();
  return { ...real, creationSessionsApi: { ...real.creationSessionsApi, worldLayout: api.read, changeWorldLayout: api.change } };
});
vi.mock('@/lib/reportError', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/reportError')>()), recordedFailure: <T,>(_what: string, fallback: T) => (): T => fallback,
}));

import { ApiRequestError } from '@/lib/apiClient';
import { openWorldLayout, readLayoutAgain } from '@/lib/canvas/worldLayoutStore';
import {
  changeLayout, followSessionSteps, followStepsTakenBack, forgetBuildHistory, redoBuild, setHistoryPorts, undoBuild, undoIsBoards,
} from './buildHistory';

const lamp = (x: number, id = 'd-1') => ({ decor: { [id]: { kind: 'lamp' as const, x, z: 1 } } });
const refusedBy = (refusal: LayoutRefusal) => new ApiRequestError('refused', 409, 'world_layout_refused', { refusal });
const answered = () => new Promise<void>((resolve) => { setTimeout(resolve, 0); });
const refused = vi.fn();

/** What the workspace keeps: a lamp at 1, until a step that stands on what it expects. */
let stored: WorldLayout, canEdit = true, person = 0, whose = '';
const at = (id = 'd-1') => stored.decor[id]?.x;
let stops: (() => void)[] = [];

beforeEach(async () => {
  localStorage.clear();
  refused.mockReset();
  stored = patchedLayout(DESIGN_LAYOUT, lamp(1));
  canEdit = true;
  api.read.mockReset().mockImplementation(async () => ({ layout: stored, canEdit }));
  api.change.mockReset().mockImplementation(async ({ expected, ...patch }: WorldLayoutChange) => {
    const changed = expected && changedSince(stored, expected);
    if (changed) throw refusedBy({ reason: 'changed', id: changed });
    stored = patchedLayout(stored, patch);
    return { layout: stored, canEdit };
  });
  setHistoryPorts({ refused });
  whose = `history${person += 1}:1`;
  openWorldLayout(whose);
  await readLayoutAgain(whose);
});
afterEach(() => { for (const stop of stops) stop(); stops = []; setHistoryPorts({ board: null, sessions: null, refused: () => undefined }); forgetBuildHistory(); });

describe('a step of the ground', () => {
  it('regression: one that did not reach the workspace is kept and can be asked again', async () => {
    await changeLayout(lamp(2));
    api.change.mockRejectedValueOnce(new Error('down'));
    expect(await undoBuild()).toBe(false);
    expect(refused).toHaveBeenCalledExactlyOnceWith({ ok: false, refusal: null });
    expect(await undoBuild()).toBe(true);
    expect(at()).toBe(1);
  });

  it('regression: one that is refused says why and is dropped, so the one before it can be taken back', async () => {
    await changeLayout(lamp(2));
    await changeLayout(lamp(5, 'd-2'));
    const refusal = { reason: 'water', id: 'd-2' } as const;
    api.change.mockRejectedValueOnce(refusedBy(refusal));
    expect(await undoBuild()).toBe(false);
    expect(refused).toHaveBeenCalledExactlyOnceWith({ ok: false, refusal });
    expect(await undoBuild()).toBe(true);
    expect([at(), at('d-2')]).toEqual([1, 5]);
  });

  it('regression: once the person may not change the ground any more it is dropped as well', async () => {
    await changeLayout(lamp(2));
    canEdit = false;
    await readLayoutAgain(whose);
    expect(await undoBuild()).toBe(false);
    canEdit = true;
    await readLayoutAgain(whose);
    expect(await undoBuild()).toBe(false);
    expect(refused).toHaveBeenCalledOnce();
    expect(at()).toBe(2);
  });

  it('regression: goes back to what it was really put on, when the step before it was refused meanwhile', async () => {
    api.change.mockRejectedValueOnce(refusedBy({ reason: 'water', id: 'd-1' }));
    await Promise.all([changeLayout(lamp(2)), changeLayout(lamp(3))]);
    expect(at()).toBe(3);
    expect(await undoBuild()).toBe(true);
    expect(at()).toBe(1);
  });

  it('regression: Undo leaves what somebody else moved since, whether this page knows it or not, and says so', async () => {
    for (const known of [false, true]) {
      refused.mockClear();
      await changeLayout(lamp(2));
      stored = patchedLayout(stored, lamp(9));
      if (known) await readLayoutAgain(whose);
      expect(await undoBuild()).toBe(false);
      expect(refused).toHaveBeenCalledExactlyOnceWith({ ok: false, refusal: { reason: 'changed', id: 'd-1' } });
      expect(at()).toBe(9);
      await readLayoutAgain(whose);
      expect(await undoBuild()).toBe(false);
      expect(refused).toHaveBeenCalledOnce();
    }
  });

  it('regression: and so does Redo', async () => {
    await changeLayout(lamp(2));
    expect(await undoBuild()).toBe(true);
    stored = patchedLayout(stored, lamp(9));
    expect(await redoBuild()).toBe(false);
    expect(refused).toHaveBeenCalledExactlyOnceWith({ ok: false, refusal: { reason: 'changed', id: 'd-1' } });
    expect(at()).toBe(9);
  });
});

const HOME: PlacedSessionArea = { x: 1, y: 2, w: 14, h: 10, hue: 40 }, THERE: PlacedSessionArea = { ...HOME, x: 30 };

/** One session that goes where it is put, with Build on. `move`: as `settleHere` tells it, the decorations after the session. */
function session() {
  const desk = new SessionDesk();
  const setArea = vi.fn<WorldSessions['setArea']>(async (id, area: SessionArea | null) => {
    sessions.list = sessions.list.map((entry) => (entry.id === id && area && !('off' in area) ? { ...entry, stand: { on: 'ground', auto: false, area } } : entry));
    return { ok: true };
  });
  const sessions = {
    list: [{ id: 's-1', title: 'Launch', stand: { on: 'ground', auto: false, area: HOME }, objectCount: 1, needsYou: 0, running: false, canEdit: true }],
    entered: 's-1', taken: [], enter: vi.fn(), setArea, manage: { desk },
  } as unknown as ManagedSessions;
  setHistoryPorts({ sessions });
  stops.push(followSessionSteps(desk), followStepsTakenBack(desk));
  const step: SessionStep = { kind: 'moved', id: 's-1', title: 'Launch', before: HOME };
  return {
    desk, sessions, setArea, step,
    areaNow: () => { const { stand } = sessions.list[0]!; return stand.on === 'ground' ? stand.area : null; },
    move: async () => { await setArea('s-1', THERE); desk.did(step); await changeLayout(lamp(30), true); },
  };
}

describe('a session with its decorations', () => {
  it('regression: is one step, back and again', async () => {
    const { move, areaNow } = session();
    await move();
    for (let times = 0; times < 2; times += 1) {
      expect(await undoBuild()).toBe(true);
      expect([areaNow(), at()]).toEqual([HOME, 1]);
      expect(await redoBuild()).toBe(true);
      expect([areaNow(), at()]).toEqual([THERE, 30]);
    }
  });

  it('regression: taken back from the notice it takes them back too, and the next Undo takes one step', async () => {
    const { move, step, sessions, areaNow } = session();
    await changeLayout(lamp(4, 'd-0'));
    await changeLayout(lamp(5, 'd-2'));
    await move();
    expect(await undoStep(sessions, step)).toBe(true);
    await vi.waitFor(() => expect(at()).toBe(1));
    await answered();
    expect(areaNow()).toEqual(HOME);
    expect(await undoBuild()).toBe(true);
    expect([at('d-0'), at('d-2')]).toEqual([4, undefined]);
  });

  it('regression: that cannot go back is dropped when it is refused, and kept when it was not sent', async () => {
    const { move, setArea, areaNow } = session();
    await changeLayout(lamp(5, 'd-2'));
    await move();
    setArea.mockResolvedValueOnce({ ok: false, reason: 'failed' });
    expect(await undoBuild()).toBe(false);
    setArea.mockResolvedValueOnce({ ok: false, reason: 'overlap', by: null });
    expect(await undoBuild()).toBe(false);
    // Neither of the two went back.
    expect([areaNow(), at(), at('d-2')]).toEqual([THERE, 30, 5]);
    expect(await undoBuild()).toBe(true);
    expect([at(), at('d-2')]).toEqual([30, undefined]);
  });
});

describe('a session\'s step the desk does not tell of', () => {
  it('regression: goes back with its decorations although the desk let go of it for newer ones', async () => {
    const { desk, move, step, areaNow } = session();
    await move();
    for (let more = 0; more < 30; more += 1) desk.did({ ...step });
    expect(desk.state.steps).not.toContain(step);
    for (let more = 0; more < 30; more += 1) expect(await undoBuild()).toBe(true);
    expect(at()).toBe(30);
    expect(await undoBuild()).toBe(true);
    expect([areaNow(), at()]).toEqual([HOME, 1]);
  });

  it('regression: waits while the World has no sessions, and no older step goes in its place', async () => {
    const { move, sessions, areaNow } = session();
    await changeLayout(lamp(5, 'd-2'));
    await move();
    setHistoryPorts({ sessions: null });
    expect(await undoBuild()).toBe(false);
    expect([areaNow(), at(), at('d-2')]).toEqual([THERE, 30, 5]);
    setHistoryPorts({ sessions });
    expect(await undoBuild()).toBe(true);
    expect([areaNow(), at(), at('d-2')]).toEqual([HOME, 1, 5]);
  });
});

describe('a step that is done while another is taken back or done again', () => {
  /** The workspace answers the next step of the ground once it is let go. */
  function slow(x: number): () => void {
    let letGo = (): void => undefined;
    const gate = new Promise<void>((resolve) => { letGo = resolve; });
    api.change.mockImplementationOnce(async () => { await gate; stored = patchedLayout(stored, lamp(x)); return { layout: stored, canEdit }; });
    return () => letGo();
  }

  it('regression: is the next to be taken back, and the older one is not done again after it', async () => {
    const { desk, step, setArea } = session();
    await changeLayout(lamp(2));
    const letGo = slow(1), undoing = undoBuild();
    await answered();
    desk.did(step);
    letGo();
    expect(await undoing).toBe(true);
    expect(await redoBuild()).toBe(false);
    expect(at()).toBe(1);
    expect(await undoBuild()).toBe(true);
    expect(setArea).toHaveBeenCalledExactlyOnceWith('s-1', HOME);
  });

  it('regression: comes after the one that is done again', async () => {
    const { desk, step, setArea } = session();
    await changeLayout(lamp(2));
    await undoBuild();
    const letGo = slow(2), redoing = redoBuild();
    await answered();
    desk.did(step);
    letGo();
    expect(await redoing).toBe(true);
    expect(await undoBuild()).toBe(true);
    expect(setArea).toHaveBeenCalledOnce();
    expect(at()).toBe(2);
    expect(await undoBuild()).toBe(true);
    expect(at()).toBe(1);
  });
});

describe('the board beside it', () => {
  const board = (step: number, canUndo = true) => ({ step, canUndo, canRedo: false, undo: vi.fn(), redo: vi.fn(), forgetRedo: vi.fn() });

  it('regression: does again nothing it took back before a newer step of the ground or of a session', async () => {
    const { desk, step } = session(), own = board(0, false);
    setHistoryPorts({ board: own });
    await changeLayout(lamp(2));
    expect(own.forgetRedo).toHaveBeenCalledTimes(1);
    desk.did(step);
    expect(own.forgetRedo).toHaveBeenCalledTimes(2);
    await undoBuild();
    await redoBuild();
    expect(own.forgetRedo).toHaveBeenCalledTimes(2);
  });

  it('regression: a step that says which step of the board it ended on comes before what the board did since', () => {
    const { desk } = session(), arranged = { kind: 'arranged', id: 'a', title: 'World', back: async () => ({ ok: true as const }) } as const;
    setHistoryPorts({ board: board(5) });
    desk.did({ ...arranged, boardStep: 3 });
    expect(undoIsBoards()).toBe(true);
    desk.did(arranged);
    expect(undoIsBoards()).toBe(false);
  });

  it('regression: a step keeps its place among the board\'s when it is done again', async () => {
    const { move } = session();
    setHistoryPorts({ board: board(3) });
    await move();
    await undoBuild();
    await redoBuild();
    expect(undoIsBoards()).toBe(false);
    setHistoryPorts({ board: board(4) });
    expect(undoIsBoards()).toBe(true);
  });
});
