// @vitest-environment jsdom
/** The one list of the sessions on the ground: whose it is, and that an old answer is never put over something newer. */
import { beforeEach, expect, it, vi } from 'vitest';
import type { WorldSessionRow, WorldSessionsResponse } from '@builderforce/creation-canvas-contract';

const world = vi.hoisted(() => vi.fn());
vi.mock('@/lib/builderforceApi', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/builderforceApi')>();
  return { ...real, creationSessionsApi: { ...real.creationSessionsApi, world } };
});

import { followWorldSessions, noteBoardFit, noteListed, noteWorldArea, noteWorldTitle, readShownWorld, readWorldSessions, worldSessionsState } from './worldSessionsStore';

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
