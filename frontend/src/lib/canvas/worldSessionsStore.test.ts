// @vitest-environment jsdom
/** The one list of the sessions on the ground: whose it is, and that an old answer is never put over something newer. */
import { beforeEach, expect, it, vi } from 'vitest';
import type { SessionMark, WorldSessionRow, WorldSessionsResponse } from '@builderforce/creation-canvas-contract';

const world = vi.hoisted(() => vi.fn());
vi.mock('@/lib/builderforceApi', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/builderforceApi')>();
  return { ...real, creationSessionsApi: { ...real.creationSessionsApi, world } };
});

import { followWorldSessions, marksNow, noteBoardFit, noteBoardMarks, noteListed, noteWorldArea, noteWorldTitle, readShownWorld, readWorldSessions, worldSessionsState } from './worldSessionsStore';

const answerOf = (id: string): WorldSessionsResponse => ({
  sessions: [{ id, title: id, createdAt: '2027-01-01', worldArea: null, objectCount: 0, extent: null, needsYou: 0, running: false, canEdit: true } satisfies WorldSessionRow], taken: [],
});
const listed = () => worldSessionsState().answer?.sessions.map(({ id, worldArea }) => [id, worldArea]) ?? null;
/** One request for each call, answered when the test says so. */
let answers: ((answer: WorldSessionsResponse) => void)[];

beforeEach(() => {
  answers = [];
  world.mockReset();
  world.mockImplementation(() => new Promise<WorldSessionsResponse>((resolve) => { answers.push(resolve); }));
});

it('regression: the ground that is shown can be read again at any time, and nobody\'s is not read', async () => {
  readShownWorld();
  expect(world).not.toHaveBeenCalled();
  const first = readWorldSessions('eve:1');
  answers[0]!(answerOf('board'));
  await first;
  readShownWorld();
  answers[1]!(answerOf('newer'));
  await vi.waitFor(() => expect(listed()).toEqual([['newer', null]]));
});

it('regression: an answer for somebody who is not the one here any more is not shown', async () => {
  const ann = readWorldSessions('ann:1'), bob = readWorldSessions('bob:1');
  answers[0]!(answerOf('of-ann'));
  await ann;
  expect(listed()).toBeNull();
  answers[1]!(answerOf('of-bob'));
  await bob;
  expect(worldSessionsState().whose).toBe('bob:1');
  expect(listed()).toEqual([['of-bob', null]]);
});

it('regression: a new name is shown at once, and an answer that was asked for before it does not bring the old one back', async () => {
  const first = readWorldSessions('dee:1');
  answers[0]!(answerOf('board'));
  await first;
  const late = readWorldSessions('dee:1');
  noteWorldTitle('dee:1', 'board', 'Budget');
  answers[1]!(answerOf('board'));
  await late;
  expect(worldSessionsState().answer?.sessions.map(({ title }) => title)).toEqual(['Budget']);
});

it('regression: of two answers the one asked for last stays, whichever comes first', async () => {
  const first = readWorldSessions('cat:1'), second = readWorldSessions('cat:1');
  answers[1]!(answerOf('new'));
  await second;
  answers[0]!(answerOf('old'));
  await first;
  expect(listed()).toEqual([['new', null]]);
});

it('regression: what was measured of a session goes with it when it is listed no more; a board never listed keeps its own', async () => {
  const fit = { corner: null, size: { w: 15, h: 11 } }, first = readWorldSessions('eve:1');
  answers[0]!(answerOf('s'));
  await first;
  noteListed(worldSessionsState().answer!.sessions);
  noteBoardFit('s', fit);
  noteBoardFit('draft', fit);
  const again = readWorldSessions('eve:1');
  answers[1]!(answerOf('t'));
  await again;
  expect([...worldSessionsState().fits.keys()]).toEqual(['draft']);
  expect(worldSessionsState().listed.size).toBe(0);
});

const LESS: SessionMark[] = [['note', 0, 0, 200, 150]], MORE: SessionMark[] = [...LESS, ['table', 300, 0, 200, 150]];
/** The one session of this person is listed like this now. */
async function answered(whose: string, row: Partial<WorldSessionRow>): Promise<void> {
  const read = readWorldSessions(whose);
  answers.at(-1)!({ taken: [], sessions: answerOf('s').sessions.map((session) => ({ ...session, ...row })) });
  await read;
}
/** Its board is open here and shows this, as a World tells it. */
const shownHere = (marks: SessionMark[], revision?: number) => noteBoardMarks('s', { marks, revision, from: worldSessionsState().answers });
const standing = () => { const { answer, answers: from, boards } = worldSessionsState(); return marksNow(boards.get('s'), answer!.sessions[0]!, from); };

it('regression: of an opened board and the list, the later revision tells what stands in the session', async () => {
  await answered('gil:1', { marks: LESS, revision: 4 });
  shownHere(MORE, 5);
  expect(standing()).toEqual(MORE);
  // An answer from before that.
  await answered('gil:1', { marks: LESS, revision: 4 });
  expect(standing()).toEqual(MORE);
  await answered('gil:1', { marks: LESS, revision: 6 });
  expect(standing()).toEqual(LESS);
  // A board that is opened as the device kept it, older than what is listed.
  shownHere(MORE, 5);
  expect(standing()).toEqual(LESS);
});

it('regression: a board that is changed and changed back is as it was last, whatever an older answer says', async () => {
  await answered('hal:1', { marks: LESS, revision: 1 });
  shownHere(MORE, 2);
  shownHere(LESS, 3);
  await answered('hal:1', { marks: MORE, revision: 2 });
  expect(standing()).toEqual(LESS);
});

it.each([
  ['the list does not say its revision', undefined, 5], ['the board does not say its revision', 5, undefined],
])('regression: where %s, the board holds until the list is answered again', async (_, listedAt, shownAt) => {
  const whose = `ida${listedAt}:1`;
  await answered(whose, { marks: LESS, revision: listedAt });
  shownHere(MORE, shownAt);
  expect(standing()).toEqual(MORE);
  await answered(whose, { marks: LESS, revision: listedAt });
  expect(standing()).toEqual(LESS);
  // The same board told again is no news.
  shownHere([...MORE], shownAt);
  expect(standing()).toEqual(LESS);
  shownHere([...MORE, ['chat', 9, 9, 200, 150]], shownAt);
  expect(standing()).toHaveLength(3);
});

it('regression: what is withheld from a viewer stays so, also when its board was opened here', async () => {
  await answered('jon:1', { marksWithheld: true, revision: 1 });
  shownHere(MORE, 9);
  expect(standing()).toBeUndefined();
});

it('regression: a session that is listed without marks shows what its opened board holds', async () => {
  await answered('kim:1', { revision: 1 });
  expect(standing()).toBeUndefined();
  shownHere(MORE, 1);
  expect(standing()).toEqual(MORE);
  const noted = worldSessionsState();
  shownHere([...MORE], 1);
  expect(worldSessionsState()).toBe(noted);
});

it('regression: another person is told nothing of the boards the one before had open', async () => {
  await answered('lea:1', { marks: LESS, revision: 1 });
  shownHere(MORE, 9);
  await answered('max:1', { marks: LESS, revision: 1 });
  expect(standing()).toEqual(LESS);
});

it('regression: what was first told of a session is kept when the list tells more', () => {
  const [row] = answerOf('grown').sessions;
  noteListed([row!]);
  noteListed([{ ...row!, objectCount: 30 }]);
  expect(worldSessionsState().listed.get('grown')).toEqual({ objectCount: 0, extent: null });
});

it('regression: back at the window the ground is read once for every World on the page, and not again within seconds', () => {
  const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
  const stops = [followWorldSessions('fay:1'), followWorldSessions('fay:1')];
  world.mockClear();
  const back = (after: number) => { now.mockReturnValue(1_000_000 + after); window.dispatchEvent(new Event('focus')); return world.mock.calls.length; };
  expect(back(2_000)).toBe(0);
  expect(back(20_000)).toBe(1);
  expect(back(21_000)).toBe(1);
  stops[0]!();
  expect(back(40_000)).toBe(2);
  stops[1]!();
  expect(back(60_000)).toBe(2);
  now.mockRestore();
});

it('regression: a session that was moved while the list was read stays where it was put', async () => {
  const first = readWorldSessions('dan:1');
  answers[0]!(answerOf('s'));
  await first;
  const again = readWorldSessions('dan:1');
  const area = { x: 60, y: 0, w: 14, h: 10, hue: 20 };
  noteWorldArea('dan:1', 's', area);
  answers[1]!(answerOf('s'));
  await again;
  expect(listed()).toEqual([['s', area]]);
});
