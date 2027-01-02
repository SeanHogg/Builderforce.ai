/**
 * ONE UNDO FOR ALL OF BUILD. A step of Build is the layout's (`layoutSteps.ts`), the board's or a session's (`sessionSteps.ts`); each is
 * taken back where it is kept, in the order they were done. Steps of a session are told by the sessions' own desk, so one done from its
 * bar or its handles counts as well; the decorations that went along with a session are part of its step. The board keeps its own
 * steps, and numbers them: each of ours remembers the board's last one, and so which of the two came last. A step that can never be
 * taken back or done again says why and is dropped, so it stands in the way of no other.
 */
import { useSyncExternalStore } from 'react';
import type { SessionArea, WorldLayoutPatch } from '@builderforce/creation-canvas-contract';
import type { ManagedSessions, SessionDesk, SessionStep } from '@builderforce/knowledge-graph-view';
import { putMove, startMove, type LayoutMove, type Refused } from './layoutSteps';
import { putSessionAgain, takeSessionBack } from './sessionSteps';

interface Kept { /** The board's last step when this one was done. */ readonly boardStep: number }
interface LayoutEntry extends Kept { readonly kind: 'layout'; readonly move: LayoutMove }
interface SessionEntry extends Kept {
  readonly kind: 'session';
  readonly step: SessionStep;
  /** Where the session was put, once the step is taken back. */
  readonly after: SessionArea | null;
  /** The decorations that went along with it. */
  along: LayoutMove | null;
}
type Entry = LayoutEntry | SessionEntry;

/** The board's own undo, which keeps what was done to its objects. */
export interface BoardHistory {
  /** The number of its last step that stands, counted from its first, whether or not it can still be taken back. */
  readonly step: number;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  undo(): void;
  redo(): void;
  /** Something newer was done elsewhere: what was taken back is not done again. */
  forgetRedo(): void;
}

/** What history asks of the page it is on. */
export interface HistoryPorts { board: BoardHistory | null; sessions: ManagedSessions | null; /** A step of the layout could not be taken. */ refused: Refused }

export interface HistoryState { canUndo: boolean; canRedo: boolean }

/** More than anybody takes back one by one. */
const MOST = 60;
let past: readonly Entry[] = [], future: readonly Entry[] = [], busy = false, kept = '';
/** Something new was done since the Undo or Redo under way began. */
let newer = false;
/** The step Redo is making on the sessions' desk: it is history's own, and no new one. */
let redoing: SessionStep | null = null;
let ports: HistoryPorts = { board: null, sessions: null, refused: () => undefined };
let shown: HistoryState = { canUndo: false, canRedo: false };
const listeners = new Set<() => void>();
const refused: Refused = (outcome) => ports.refused(outcome);

function tell(): void {
  const next = { canUndo: past.length > 0 || Boolean(ports.board?.canUndo), canRedo: future.length > 0 || Boolean(ports.board?.canRedo) };
  if (next.canUndo === shown.canUndo && next.canRedo === shown.canRedo) return;
  shown = next;
  for (const listener of listeners) listener();
}
const subscribe = (listener: () => void): (() => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const read = (): HistoryState => shown;
export const useBuildHistory = (): HistoryState => useSyncExternalStore(subscribe, read, read);

const keep = (entry: Entry): void => { past = [...past, entry].slice(-MOST); };
const drop = (entry: Entry): void => { past = past.filter((one) => one !== entry); };
/** A step done again stands where it was asked for: on `top`, and under what was done meanwhile. */
function keepOn(top: Entry | undefined, entry: Entry): void {
  const at = top ? past.indexOf(top) + 1 : 0;
  past = [...past.slice(0, at), entry, ...past.slice(at)].slice(-MOST);
}
/** A step that was taken back can be done again, unless something new was done meanwhile. */
const offerAgain = (entry: Entry): void => { if (!newer) future = [...future, entry]; };
const forgetTakenBack = (): void => { future = []; newer = true; };

/** A new step: what was taken back before it, here or on the board, is not done again. */
function did<New extends Entry>(entry: New): New {
  keep(entry);
  forgetTakenBack();
  ports.board?.forgetRedo();
  tell();
  return entry;
}

const boardStepNow = (): number => ports.board?.step ?? 0;
/** A step that took a while says itself which step of the board it ended on: the board may have gone on meanwhile. */
const endedOn = (step: SessionStep): number => (step.kind === 'arranged' ? step.boardStep : undefined) ?? boardStepNow();
const didSession = (step: SessionStep): SessionEntry => did({ kind: 'session', step, after: null, along: null, boardStep: endedOn(step) });
const entryOf = (step: SessionStep): SessionEntry | undefined => past.find((entry): entry is SessionEntry => entry.kind === 'session' && entry.step === step);

/** The page's board and sessions, as they are now. Say it again whenever the board can take back or do again what it could not before. */
export function setHistoryPorts(next: Partial<HistoryPorts>): void { ports = { ...ports, ...next }; tell(); }
/** Whose ground and board this is. The steps of another one are not this one's to take back. */
export function keepHistoryOf(ground: string): void { if (ground !== kept) { kept = ground; forgetBuildHistory(); } }
export function forgetBuildHistory(): void { past = []; future = []; tell(); }

/** The session's step that was just done. While Build is off nobody told it, so it is kept now. */
function justDone(): SessionEntry | null {
  const step = ports.sessions?.manage.desk.state.steps.at(-1);
  return step ? entryOf(step) ?? didSession(step) : null;
}

/** One change of the layout: done, and kept to be taken back. One that is refused was never done. `along`: with the session just moved, as one step. */
export async function changeLayout(patch: WorldLayoutPatch, along = false): Promise<void> {
  const move = startMove(patch, refused), session = along ? justDone() : null;
  const entry = session ? null : did<LayoutEntry>({ kind: 'layout', move, boardStep: boardStepNow() });
  if (session) session.along = move;
  if (await move.written) return;
  if (entry) drop(entry);
  if (session?.along === move) session.along = null;
  tell();
}

/** The board has a new step: what was taken back before it is not done again. */
export function boardMoved(): void { forgetTakenBack(); tell(); }

/** Takes every step the desk tells from now on into the history. Returns the stop. */
export function followSessionSteps(desk: SessionDesk): () => void {
  let known = desk.state.steps;
  return desk.subscribe(() => {
    const { steps } = desk.state;
    if (steps === known) return;
    const last = steps[steps.length - 1];
    const isNew = last !== undefined && !known.includes(last);
    known = steps;
    if (isNew && last !== redoing) didSession(last);
  });
}

/** A step that is taken back elsewhere (the notice, the list of sessions) leaves the history, and its decorations go back with it. Returns the stop. */
export function followStepsTakenBack(desk: SessionDesk): () => void {
  let known = desk.state.steps;
  return desk.subscribe(() => {
    const { steps } = desk.state;
    // The desk lets go of its oldest step for a new one, and has as many then: only one that was taken back leaves it with fewer.
    const back = steps.length < known.length ? known.find((step) => !steps.includes(step)) : undefined;
    known = steps;
    const entry = back && !busy ? entryOf(back) : undefined;
    if (!entry) return;
    drop(entry);
    tell();
    if (entry.along) void alone(() => alongBack(entry));
  });
}

/** One at a time: a second press while one is on its way does nothing. */
async function alone(act: () => Promise<boolean>): Promise<boolean> {
  if (busy) return false;
  busy = true;
  newer = false;
  try { return await act(); } finally { busy = false; tell(); }
}

/** The step that is next is the board's, or there is none of ours: the board can be asked itself, at once. */
export function undoIsBoards(): boolean {
  const entry = past[past.length - 1], { board } = ports;
  return !entry || (board !== null && board.canUndo && board.step > entry.boardStep);
}
export function redoIsBoards(): boolean {
  // Asked first: an edit that has not settled yet is stored now, and leaves nothing to be done again.
  const { board } = ports, step = board?.step ?? 0, entry = future[future.length - 1];
  return !entry || (board !== null && board.canRedo && step < entry.boardStep);
}

/** The decorations of a session that went back go back as well. Where that failed for now they are a step of their own, to be asked again. */
async function alongBack({ along, boardStep }: SessionEntry): Promise<boolean> {
  if (!along) return true;
  const came = await putMove(along, 'back', refused);
  if (came === 'kept') keep({ kind: 'layout', move: along, boardStep });
  return came === 'done';
}

/** Null ⇒ the step was gone already, which is no step back. */
async function sessionBack(entry: SessionEntry): Promise<boolean | null> {
  const came = await takeSessionBack(ports.sessions, entry.step);
  if (came === 'kept') return false;
  drop(entry);
  if (came === 'over') return false;
  const whole = await alongBack(entry);
  if (came === 'gone') return entry.along ? whole : null;
  if (came.after) offerAgain({ ...entry, after: came.after, along: whole ? entry.along : null });
  return whole;
}

async function layoutBack(entry: LayoutEntry): Promise<boolean> {
  const came = await putMove(entry.move, 'back', refused);
  if (came === 'kept') return false;
  drop(entry);
  if (came === 'done') offerAgain(entry);
  return came === 'done';
}

/** Takes the last step back, whoever keeps it. False ⇒ it was not, or not all of it, and why was said where there is something to say. */
export const undoBuild = (): Promise<boolean> => alone(async () => {
  for (;;) {
    const entry = past[past.length - 1], { board } = ports;
    if (board?.canUndo && undoIsBoards()) { board.undo(); return true; }
    if (!entry) return false;
    const done = entry.kind === 'layout' ? await layoutBack(entry) : await sessionBack(entry);
    if (done !== null) return done;
  }
});

/** The step as it stands again; else why it does not. */
async function sessionAgain(entry: SessionEntry): Promise<SessionEntry | 'kept' | 'over'> {
  if (!entry.after) return 'over';
  const step = { ...entry.step };
  redoing = step;
  try {
    const came = await putSessionAgain(ports.sessions, step, entry.after);
    return came === 'done' ? { ...entry, step, after: null, along: null } : came;
  } finally { redoing = null; }
}

/** Does the last step that was taken back again. False ⇒ it was not, or not all of it. */
export const redoBuild = (): Promise<boolean> => alone(async () => {
  const entry = future[future.length - 1], { board } = ports;
  if (board?.canRedo && redoIsBoards()) { board.redo(); return true; }
  if (!entry) return false;
  const top = past[past.length - 1];
  const came = entry.kind === 'layout' ? await putMove(entry.move, 'again', refused) : await sessionAgain(entry);
  if (came === 'kept') return false;
  future = future.filter((one) => one !== entry);
  if (came === 'over') return false;
  if (entry.kind === 'layout' || came === 'done') { keepOn(top, entry); return true; }
  keepOn(top, came);
  if (!entry.along) return true;
  const whole = await putMove(entry.along, 'again', refused) === 'done';
  if (whole) came.along = entry.along;
  return whole;
});
