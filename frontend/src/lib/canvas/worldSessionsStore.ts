/**
 * What every World on this page knows of the sessions on the ground: the workspace's answer, and how the boards opened here fit their
 * areas. ONE copy: the stage's World and the whole World stand on the same ground, so a session moved in one has moved in the other.
 */
import type { BoardFit } from '@builderforce/knowledge-graph-view';
import type { SessionArea, SessionMark, WorldSessionRow, WorldSessionsResponse } from '@builderforce/creation-canvas-contract';
import { creationSessionsApi } from '@/lib/builderforceApi';
import { recordedFailure } from '@/lib/reportError';
import { readOnReturn } from './readOnReturn';
import { readWorldSeats, seatsAsLaid, writeWorldSeats, type WorldSeats } from './worldSeats';

export interface WorldSessionsState {
  /** Whose ground it is (`person:workspace`); null before anybody's was asked for. */
  whose: string | null;
  /** Null until it is read. */
  answer: WorldSessionsResponse | null;
  /** It could not be read, and no answer was there before: `answer` stands in for one. */
  unreadable: boolean;
  fits: ReadonlyMap<string, BoardFit>;
  /** What stands on the boards that were opened here, which the list learns of only later (`marksNow`). */
  boards: ReadonlyMap<string, BoardMarks>;
  /** What was first told of each session: the ground stays laid by it, so nobody moves because somebody's board grew. */
  listed: ReadonlyMap<string, Listing>;
  /** Where the sessions nobody placed stood last, and whose record of it this is. Null until one is opened. */
  seats: { whose: string | null; at: WorldSeats } | null;
  /** How many answers the page's own list asked for (`readShownWorld`). It moves together with such an answer, whatever that says. */
  listReads: number;
  /** How many answers there were, whoever asked. */
  answers: number;
}
type Listing = Pick<WorldSessionRow, 'objectCount' | 'extent'>;
type Marks = WorldSessionRow['marks'];
/** `revision`: the one the board showed; absent when it is not known. `from`: the answer that the list told of the session by then. */
interface BoardMarks { marks: readonly SessionMark[]; revision?: number; from: unknown }
type ListedMarks = Pick<WorldSessionRow, 'marks' | 'marksWithheld' | 'revision'>;

const sameMarks = (a: Marks, b: Marks): boolean => a === b || JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
/**
 * What stands in a session now: as its board was last seen here, unless the list has seen a later revision of it. Where either of them
 * does not say its revision, the board holds only until the list is answered again. What is withheld from the viewer stays so.
 */
export function marksNow(board: BoardMarks | undefined, listed: ListedMarks, from: unknown): Marks {
  if (!board || listed.marksWithheld) return listed.marks;
  const holds = board.revision !== undefined && listed.revision !== undefined ? board.revision >= listed.revision : board.from === from;
  return holds ? board.marks : listed.marks;
}

/** The ground of somebody with no workspace, and of a list that could not be read: the boards that are open still stand. */
export const NO_SESSIONS: WorldSessionsResponse = { sessions: [], taken: [] };

let state: WorldSessionsState = { whose: null, answer: null, unreadable: false, fits: new Map(), boards: new Map(), listed: new Map(), seats: null, listReads: 0, answers: 0 };
const listeners = new Set<() => void>();
function set(patch: Partial<WorldSessionsState>): void {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

/** What is asked and what is written here, counted in order: an answer is not put over anything newer than its question. */
let asked = 0;
let newest = 0;

/** Something was done to a session outside the World: the ground that is shown is read again. `byList`: the page's own list did it, and is read again itself. */
export const readShownWorld = (byList = false): void => { if (state.whose !== null) void readWorldSessions(state.whose, byList); };
const returning = readOnReturn(() => readShownWorld());

export const subscribeWorldSessions = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
export const worldSessionsState = (): WorldSessionsState => state;

/** Reads the ground again. An answer for somebody who is not the one here any more is not kept. */
export async function readWorldSessions(whose: string, byList = false): Promise<void> {
  if (state.whose !== whose) set({ whose, answer: null, unreadable: false, fits: new Map(), boards: new Map(), listed: new Map() });
  const turn = ++asked;
  returning.begun();
  const fresh = await creationSessionsApi.world().catch(recordedFailure('Reading the sessions on the ground', null));
  if (state.whose !== whose || turn < newest) return;
  if (fresh) {
    newest = turn;
    // Only what the last answer still had: a board the workspace never listed is a draft, or not accepted yet.
    const still = new Set(fresh.sessions.map(({ id }) => id)), gone = state.answer?.sessions.filter(({ id }) => !still.has(id)) ?? [];
    set({
      answer: fresh, unreadable: false, fits: without(state.fits, gone), boards: without(state.boards, gone), listed: without(state.listed, gone),
      listReads: state.listReads + (byList ? 1 : 0), answers: state.answers + 1,
    });
  } else if (!state.answer) set({ answer: NO_SESSIONS, unreadable: true });
}

function without<Value>(of: ReadonlyMap<string, Value>, gone: readonly { id: string }[]): ReadonlyMap<string, Value> {
  if (!gone.some(({ id }) => of.has(id))) return of;
  const left = new Map(of);
  for (const { id } of gone) left.delete(id);
  return left;
}

/** Reads the ground now, and again when the window is back, once for all the Worlds on the page. Returns the stop. */
export function followWorldSessions(whose: string): () => void {
  void readWorldSessions(whose);
  return returning.follow();
}

/** The sessions as they are laid now; one that was noted before keeps what was told of it then. */
export function noteListed(rows: readonly WorldSessionRow[]): void {
  const fresh = rows.filter(({ id }) => !state.listed.has(id));
  if (fresh.length) set({ listed: new Map([...state.listed, ...fresh.map(({ id, objectCount, extent }) => [id, { objectCount, extent }] as const)]) });
}

/** The record of seats to lay by: this person's in their workspace, or the device's own. */
export function openSeats(whose: string | null): void {
  if (state.seats?.whose !== whose) set({ seats: { whose, at: readWorldSeats(whose) } });
}

/** What the sessions were given when they were laid by `by`. Another World may have noted its own since: this one is then laid again first. */
export function noteSeats(by: NonNullable<WorldSessionsState['seats']>, rows: Parameters<typeof seatsAsLaid>[1]): void {
  if (state.seats !== by) return;
  const at = seatsAsLaid(by.at, rows);
  if (at === by.at) return;
  set({ seats: { whose: by.whose, at } });
  writeWorldSeats(by.whose, at);
}

/** A session of the workspace was changed like this: an answer still on its way is older than that. */
function noteRow(whose: string, id: string, patch: Partial<WorldSessionRow>): void {
  if (state.whose !== whose || !state.answer) return;
  newest = ++asked;
  set({ answer: { ...state.answer, sessions: state.answer.sessions.map((row) => (row.id === id ? { ...row, ...patch } : row)) } });
}
export const noteWorldArea = (whose: string, id: string, worldArea: SessionArea | null): void => noteRow(whose, id, { worldArea });
export const noteWorldTitle = (whose: string, id: string, title: string): void => noteRow(whose, id, { title });

export function noteBoardFit(id: string, fit: BoardFit): void {
  set({ fits: new Map(state.fits).set(id, fit) });
}

/** What stands on a board that is open here, at this revision of it, and the answer that lists it now (`marksNow`). The same again changes nothing. */
export function noteBoardMarks(id: string, board: BoardMarks): void {
  const before = state.boards.get(id);
  if (before && before.revision === board.revision && sameMarks(before.marks, board.marks)) return;
  set({ boards: new Map(state.boards).set(id, board) });
}
