// @vitest-environment jsdom
/** regression: one record of where the person is in the World, written by the menu and by the World itself. */
import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it } from 'vitest';
import { leftTown, townOf, townVisited, useAtAccount, useCurrentTown, useTownVisit, useWorldSpot, visitFromWorld, visitOpened, visitTown } from './worldTown';

const read = () => renderHook(() => ({ town: useCurrentTown('/create/b1', true, undefined), spot: useWorldSpot(true), visit: useTownVisit(true) })).result;
const fly = (result: ReturnType<typeof read>) => act(() => townVisited(result.current.visit!.nonce));

beforeEach(() => act(() => { visitTown(null, ''); }));

it('regression: a building pressed in the World marks its town in the menu', () => {
  const result = read();
  act(() => visitFromWorld('quality'));
  expect(result.current).toMatchObject({ town: 'make', spot: { town: 'quality', within: 'make' }, visit: { town: 'quality', within: 'make' } });
});

it('regression: only the latest ask is owed', () => {
  const result = read();
  act(() => { visitTown('run', '/create/b1'); visitFromWorld('make'); });
  expect(result.current.visit?.town).toBe('make');
  fly(result);
  expect(result.current.visit).toBeUndefined();
  expect(result.current.spot).toEqual({ town: 'make' });
});

it('regression: leaving the town clears it everywhere, and never a flight still owed', () => {
  const result = read();
  act(() => visitFromWorld('make'));
  act(() => leftTown());
  expect(result.current.town).toBe('make');
  fly(result);
  act(() => leftTown());
  expect(result.current).toMatchObject({ town: null, spot: null });
});

it('regression: My account, or a place in it, is neither a town nor the whole World', () => {
  const result = read();
  const atAccount = renderHook(() => useAtAccount('/create/b1', true, false)).result;
  expect([result.current.town, atAccount.current]).toEqual([null, false]);
  for (const target of ['account', 'account.settings']) {
    act(() => visitFromWorld(target));
    expect([result.current.town, atAccount.current]).toEqual([undefined, true]);
  }
  act(() => visitFromWorld('make'));
  expect([result.current.town, atAccount.current]).toEqual(['make', false]);
});

it('a page is the account\'s own, unless a town was chosen while standing on it', () => {
  const { result } = renderHook(() => useAtAccount('/billing', false, true));
  expect(result.current).toBe(true);
  act(() => visitTown('run', '/billing'));
  expect(result.current).toBe(false);
});

it('a World that is not on screen reads no place', () => {
  act(() => visitFromWorld('make'));
  expect(renderHook(() => useWorldSpot(false)).result.current).toBeNull();
});

it('regression: every place is known to be in its town, by its section and for an account that lacks it too', () => {
  expect([townOf('quality'), townOf('sessions'), townOf('create'), townOf('reach'), townOf(null), townOf('account')]).toEqual(['make', 'idea', 'idea', 'reach', null, null]);
  expect([townOf('city'), townOf('app:insights')]).toEqual(['make', 'reach']);
});

it('regression: a page that opens is flown to, unless its building was pressed to open it', () => {
  const result = read();
  act(() => visitFromWorld('quality'));
  fly(result);
  act(() => visitOpened('quality'));
  expect(result.current.visit).toBeUndefined();
  act(() => visitOpened('team'));
  expect(result.current).toMatchObject({ town: 'make', spot: { town: 'team' }, visit: { town: 'team' } });
});
