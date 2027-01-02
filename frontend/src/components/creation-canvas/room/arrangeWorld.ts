/**
 * WRITES THE ARRANGEMENT OF A WORLD FILE: the plan the import page showed (`ArrangePlan`), through the ways Build writes, as ONE step that
 * one Undo takes back. A plan that only changes the ground is a step of Build's own layout; one with sessions or objects in it is one
 * step of the sessions' desk, which remembers each part and takes them back in the order that leaves room for the next.
 */
import type { SessionArea, WorldLayoutPatch } from '@builderforce/creation-canvas-contract';
import { isManaged, SAME_PLACE, storedArea, type GroundRect, type SessionOutcome, type WorldEditing, type WorldSessions } from '@builderforce/knowledge-graph-view';
import type { ArrangeAnswer, ArrangePlan, LeftOut } from '@builderforce/knowledge-graph-view/room-designer';
import { standsSo, subscribeWorldLayout, worldLayoutState } from '@/lib/canvas/worldLayoutStore';
import { changeLayout, followSessionSteps } from '../worldBuild/buildHistory';
import { putMove, startMove, type LayoutMove, type Refused, type Taken } from '../worldBuild/layoutSteps';
import { buildState } from '../worldBuild/worldBuildStore';

/** The page as it is when it is asked: both change while the arrangement is being written. */
export interface ArrangePorts {
  editing(): Pick<WorldEditing, 'move' | 'resize'> | undefined;
  /** As they are laid out now; null once this World is not on the page any more. */
  sessions(): WorldSessions | null;
  /** The same in whichever World shows them now, also after this one is gone; null while none does. */
  onGround(): Pick<WorldSessions, 'list' | 'setArea'> | null;
  board: {
    /** The number of its last step, one that has not settled yet counted. */
    step(): number;
    /** Its canvas was let go, so nothing can be taken back on it any more. */
    gone(): boolean;
    /** Measures where an object stands at the time it is asked, always from the place the board has now: its session may move meanwhile. */
    ruler(): (id: string) => GroundRect | null;
    /** Takes its last step back; false when there is none. */
    back(): boolean;
    /** What was taken back last is not done again by the board alone. */
    forgetRedo(): void;
  };
}

type Written = { kind: 'layout'; move: LayoutMove } | { kind: 'session'; id: string; before: SessionArea | null };

const pause = (ms = 0): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });

const BETWEEN_LOOKS_MS = 50;
/** A board of thousands of objects takes its time to show a change: so many looks before it is taken for one that does not change at all. */
const MOST_LOOKS = 200;
/** Once one of them moved the others have too, but for those that stand there already and those the board holds. */
const LOOKS_AFTER_THE_FIRST = 2;

const SIDES = ['x', 'z', 'width', 'depth'] as const;
const standsAt = (rect: GroundRect, at: Partial<GroundRect>, near = SAME_PLACE): boolean => SIDES.every((side) => at[side] === undefined || Math.abs(rect[side] - at[side]) <= near);

/** Moves the board's objects as one change of it. `step`: the number of its step for that, null when nothing moved. `refused`: those that stand elsewhere. */
async function moveObjects({ resizes, moves }: ArrangePlan['objects'], { editing: editingNow, board }: ArrangePorts): Promise<{ step: number | null; refused: string[] }> {
  const wanted = new Map<string, Partial<GroundRect>>(resizes.map(({ id, ...size }) => [id, size]));
  for (const { id, x, z } of moves) wanted.set(id, { ...wanted.get(id), x, z });
  const editing = editingNow(), rectOf = board.ruler();
  if (!editing || wanted.size === 0) return { step: null, refused: [...wanted.keys()] };
  const stood = new Map([...wanted.keys()].map((id) => [id, rectOf(id)]));
  let before = board.step();
  // All before the board settles, so it is one step. A fenced area goes first: what is in it is told where it stands after that.
  for (const { id, ...size } of resizes) editing.resize(id, size);
  if (moves.length) editing.move(moves);

  const waiting = new Set(wanted.keys());
  let moved = false;
  for (let looks = MOST_LOOKS; looks > 0 && waiting.size; looks -= 1) {
    await pause(BETWEEN_LOOKS_MS);
    for (const id of [...waiting]) {
      const now = rectOf(id), was = stood.get(id);
      if (!now || (was && standsAt(now, was, 0))) continue;
      waiting.delete(id);
      if (!moved) looks = LOOKS_AFTER_THE_FIRST + 1;
      moved = true;
    }
    // Read again until they move: a change somebody else made while the board was busy has a number of its own, and theirs comes after it.
    if (!moved) before = board.step();
  }
  // Asking stores the change, so what is done to the board from now on is another step.
  if (moved) board.step();
  const refused = [...waiting].filter((id) => { const now = rectOf(id); return !now || !standsAt(now, wanted.get(id)!); });
  return { step: moved ? before + 1 : null, refused };
}

/** What was not done is listed (`left`), or told by the desk. */
const toldElsewhere: Refused = () => undefined;

const DONE = { ok: true } as const;
/** It did not reach the workspace, and can be asked again. */
const FAILED = { ok: false, reason: 'failed' } as const;
/** It can never be taken back: the step is dropped, and stands in the way of no other. */
const CHANGED = { ok: false, reason: 'session_changed' } as const;
const LAYOUT_BACK: Readonly<Record<Taken, SessionOutcome>> = { done: DONE, kept: FAILED, over: CHANGED };

/** Takes back what was written, the last first. What is taken back is forgotten, so it can be asked again after a part failed. */
function takingBack(written: Written[], { board, onGround }: ArrangePorts, ofBoard: number | null, whose: string | null | undefined) {
  let step = ofBoard;
  /** Somebody else is here now, or the person may not change this ground any more. */
  const notTheirs = (): boolean => { const now = worldLayoutState(); return now.whose !== whose || !now.canEdit; };
  // The board has a later step: taking its last one back would be taking back somebody's newer work.
  const boardWentOn = (): boolean => step !== null && (board.gone() || board.step() !== step);
  const mayMove = (id: string): boolean => onGround()?.list.find((entry) => entry.id === id)?.canEdit === true;
  const partBack = async (part: Written): Promise<SessionOutcome> => {
    if (part.kind === 'layout') return LAYOUT_BACK[await putMove(part.move, 'back', toldElsewhere)];
    // Asked for each: a session is judged by the ground as it is laid out then, without what went back just before.
    const now = onGround();
    return !now ? FAILED : mayMove(part.id) ? now.setArea(part.id, part.before) : CHANGED;
  };
  return async (): Promise<SessionOutcome> => {
    // All that can be known is asked before anything goes back, so it is not left halfway.
    if (notTheirs() || boardWentOn()) return CHANGED;
    if (!onGround() && written.some(({ kind }) => kind === 'session')) return FAILED;
    if (!written.every((part) => (part.kind === 'layout' ? standsSo(part.move.patch) : mayMove(part.id)))) return CHANGED;
    for (let last = written.at(-1); last; last = written.at(-1)) {
      if (notTheirs()) return CHANGED;
      const outcome = await partBack(last);
      if (!outcome.ok) return outcome;
      written.pop();
      await pause();
    }
    if (step !== null) {
      if (boardWentOn() || !board.back()) return CHANGED;
      board.forgetRedo();
      step = null;
    }
    return DONE;
  };
}

/** The same, and who listens is told once it, or a part of it, went back. */
function toldWhenBack(written: Written[], back: ReturnType<typeof takingBack>): { back: typeof back; undone: NonNullable<ArrangeAnswer['undone']> } {
  const listeners = new Set<() => void>();
  let gone = false;
  return {
    back: async () => {
      const parts = written.length;
      try {
        const outcome = await back();
        gone ||= outcome.ok;
        return outcome;
      } finally {
        gone ||= written.length < parts;
        if (gone) for (const listener of [...listeners]) listener();
      }
    },
    undone: (listener) => {
      if (gone) listener();
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

/** The ground is everybody's: it may be taken back by any of the ways it is changed. */
const groundUndone = (patches: readonly WorldLayoutPatch[]): ArrangeAnswer['undone'] => (listener) => {
  const look = () => { if (!patches.every(standsSo)) listener(); };
  look();
  return subscribeWorldLayout(look);
};

type GroundStep = Extract<ArrangePlan['steps'][number], { kind: 'layout' }>;

/** The ground alone, by Build's own steps. */
async function arrangeGround(steps: readonly GroundStep[]): Promise<ArrangeAnswer> {
  const { whose } = worldLayoutState(), stands: WorldLayoutPatch[] = [], left: LeftOut[] = [];
  for (const { patch, holds } of steps) {
    if (worldLayoutState().whose === whose) await changeLayout(patch);
    if (worldLayoutState().whose === whose && standsSo(patch)) stands.push(patch); else left.push(...holds);
  }
  return stands.length ? { done: true, left, undone: groundUndone(stands) } : { done: false, left };
}

export async function arrangeWorld(plan: ArrangePlan, fileName: string, ports: ArrangePorts): Promise<ArrangeAnswer> {
  const nothing: ArrangeAnswer = { done: false, left: [] }, now = ports.sessions(), { canEdit, whose } = worldLayoutState();
  if (!canEdit) return nothing;
  const grounds = plan.steps.filter((step): step is GroundStep => step.kind === 'layout'), managed = now && isManaged(now) ? now : null;
  const onlyGround = grounds.length === plan.steps.length && plan.objects.resizes.length + plan.objects.moves.length === 0;
  // Several steps of it are one for the sessions' desk, where there is one.
  if (onlyGround && (grounds.length === 1 || !managed)) return arrangeGround(grounds);
  if (!managed) return nothing;

  const { desk } = managed.manage, left: LeftOut[] = [], written: Written[] = [];
  const ofBoard = await desk.write(async () => {
    const { step, refused } = await moveObjects(plan.objects, ports), boardStep = step ?? ports.board.step();
    left.push(...refused.map((id) => ({ part: 'object' as const, id, name: null, why: 'refused' as const })));
    let here = true;
    for (const one of plan.steps) {
      const sessions = ports.sessions();
      // In another workspace, or without this World, the rest is nobody's to write.
      here &&= sessions !== null && worldLayoutState().whose === whose;
      if (!here || !sessions) { left.push(...one.holds); continue; }
      if (one.kind === 'layout') {
        const move = startMove(one.patch, toldElsewhere);
        if (await move.written) written.push({ kind: 'layout', move }); else left.push(...one.holds);
      } else {
        const entry = sessions.list.find(({ id }) => id === one.id), before = entry && storedArea(entry);
        if (entry && (await sessions.setArea(one.id, one.area)).ok) written.push({ kind: 'session', id: one.id, before: before ?? null }); else left.push(...one.holds);
      }
      // The next one is asked of the ground as it is now.
      await pause();
    }
    return { step, boardStep };
  });
  if (!ofBoard || (ofBoard.step === null && !written.length)) return { done: false, left };
  const { back, undone } = toldWhenBack(written, takingBack(written, ports, ofBoard.step, whose));
  // While Build is on it follows the desk already. Otherwise this one step is told to the history, so the person's Undo finds it; the history
  // of another workspace has no place for it.
  const stop = buildState().on || worldLayoutState().whose !== whose ? null : followSessionSteps(desk);
  desk.did({ kind: 'arranged', id: `file:${fileName}`, title: fileName, boardStep: ofBoard.boardStep, back });
  stop?.();
  return { done: true, left, undone };
}
