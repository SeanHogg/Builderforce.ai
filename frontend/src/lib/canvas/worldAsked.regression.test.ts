// @vitest-environment jsdom
/** regression: what is asked of a World that is not on show yet is done once, where it was asked for. */
import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { askForSessionTool, askForWorldSearch, forgetSessionTool, offerWorldSearch, useSessionToolAsked, type SessionTool } from './worldAsked';

afterEach(() => { offerWorldSearch(null); act(forgetSessionTool); });

const session = (id: string, take: ((tool: SessionTool) => void) | null) => renderHook(({ now }) => useSessionToolAsked(id, now), { initialProps: { now: take } });

it('regression: the search opens on the World on show, or on the next one', () => {
  const open = vi.fn();
  expect(askForWorldSearch()).toBe(false);
  offerWorldSearch(open);
  expect(open).toHaveBeenCalledTimes(1);
  expect(askForWorldSearch()).toBe(true);
  expect(open).toHaveBeenCalledTimes(2);
});

it('regression: a tool is taken in hand once, by the session it was asked of, when that session can', () => {
  const other = vi.fn(), take = vi.fn();
  session('b', other);
  const own = session('a', null);
  act(() => askForSessionTool('connect', 'a'));
  expect(take).not.toHaveBeenCalled();
  own.rerender({ now: take });
  expect(take.mock.calls).toEqual([['connect']]);
  own.rerender({ now: vi.fn() });
  expect(take).toHaveBeenCalledTimes(1);
  expect(other).not.toHaveBeenCalled();
});

it('regression: with no session named it is the one being made, and a tool that is forgotten is taken by nobody', () => {
  const made = vi.fn(), later = vi.fn();
  askForSessionTool('add', null);
  session('new', made);
  expect(made).toHaveBeenCalledWith('add');
  askForSessionTool('add', 'later');
  forgetSessionTool();
  session('later', later);
  expect(later).not.toHaveBeenCalled();
});
