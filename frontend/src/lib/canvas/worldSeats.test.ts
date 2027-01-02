// @vitest-environment jsdom
/** Where the sessions nobody placed stood last: kept by this browser, for each person in a workspace apart. */
import { beforeEach, expect, it } from 'vitest';
import { readWorldSeats, seatsAsLaid, writeWorldSeats } from './worldSeats';
import { noteSeats, openSeats, worldSessionsState } from './worldSessionsStore';

const seat = (x: number) => ({ x, y: 0, w: 15, h: 11, asked: { w: 15, h: 11 } });

beforeEach(() => { localStorage.clear(); });

it('regression: seats are read back after a reload, each person\'s own', () => {
  writeWorldSeats('ann:1', new Map([['a', seat(66.5)]]));
  writeWorldSeats(null, new Map([['draft', seat(82.5)]]));
  expect([...readWorldSeats('ann:1')]).toEqual([['a', seat(66.5)]]);
  expect([...readWorldSeats(null)]).toEqual([['draft', seat(82.5)]]);
  expect(readWorldSeats('bob:1').size).toBe(0);
});

it('what is no seat is left out of the record', () => {
  localStorage.setItem('builderforce:world:seats:ann:1', JSON.stringify({ a: seat(1), b: null, c: { x: '1', y: 0, w: 1, h: 1 }, d: { x: 1, y: 0, w: 0, h: 1 }, e: { x: 1, y: 0, w: 6, h: 5, asked: 'all' } }));
  expect([...readWorldSeats('ann:1')]).toEqual([['a', seat(1)], ['e', { x: 1, y: 0, w: 6, h: 5 }]]);
  localStorage.setItem('builderforce:world:seats:ann:1', '[');
  expect(readWorldSeats('ann:1').size).toBe(0);
});

it('the same seats stay the same record; one of a session that is not listed is kept', () => {
  const seats = new Map([['a', seat(1)], ['gone', seat(40)]]);
  expect(seatsAsLaid(seats, [{ id: 'a', held: seat(1) }, { id: 'off' }])).toBe(seats);
  expect(seatsAsLaid(seats, [{ id: 'a', held: seat(20) }])).toEqual(new Map([['gone', seat(40)], ['a', seat(20)]]));
});

it('the record is bounded, and what is laid now is never what goes', () => {
  const old = new Map(Array.from({ length: 1_000 }, (_, i) => [`old${i}`, seat(i)] as const));
  const next = seatsAsLaid(old, [{ id: 'new', held: seat(1) }]);
  expect(next.size).toBe(1_000);
  expect(next.has('new')).toBe(true);
  expect(next.has('old0')).toBe(false);
});

it('regression: seats laid by an older record are not noted over a newer one, nor for somebody else', () => {
  openSeats('cat:1');
  const first = worldSessionsState().seats!;
  noteSeats(first, [{ id: 'a', held: seat(1) }]);
  noteSeats(first, [{ id: 'a', held: seat(50) }]);
  expect(worldSessionsState().seats!.at.get('a')).toEqual(seat(1));
  expect(readWorldSeats('cat:1').get('a')).toEqual(seat(1));
  openSeats('dan:1');
  expect(worldSessionsState().seats!.at.size).toBe(0);
  openSeats('cat:1');
  expect(worldSessionsState().seats!.at.get('a')).toEqual(seat(1));
});
