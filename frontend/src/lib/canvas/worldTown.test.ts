// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { leftPage, townVisited, useCurrentTown, useTownVisit, visitTown } from './worldTown';

const BOARD = '/create/abc';
const PAGE = '/projects';

beforeEach(() => act(() => { visitTown(null, ''); }));

describe('the flight a choice owes', () => {
  it('regression: reaches the World on screen, and no other that is mounted', () => {
    const shown = renderHook(() => useTownVisit(true));
    const kept = renderHook(() => useTownVisit(false));
    act(() => visitTown('run', BOARD));
    expect(shown.result.current?.town).toBe('run');
    expect(kept.result.current).toBeUndefined();
  });

  it('is flown once: a World opened later does not repeat it', () => {
    const { result } = renderHook(() => useTownVisit(true));
    act(() => visitTown('make', BOARD));
    act(() => townVisited(result.current!.nonce));
    expect(result.current).toBeUndefined();
  });

  it('choosing the same town again is a new flight, and an older answer does not cancel it', () => {
    const { result } = renderHook(() => useTownVisit(true));
    act(() => visitTown('make', BOARD));
    const first = result.current!.nonce;
    act(() => visitTown('make', BOARD));
    act(() => townVisited(first));
    expect(result.current).toMatchObject({ town: 'make' });
    expect(result.current!.nonce).not.toBe(first);
  });
});

describe('the town the menu marks', () => {
  it('on the World is the one chosen last, after its flight too', () => {
    const { result } = renderHook(() => ({ town: useCurrentTown(BOARD, true, undefined), visit: useTownVisit(true) }));
    act(() => visitTown('measure', BOARD));
    act(() => townVisited(result.current.visit!.nonce));
    expect(result.current.town).toBe('measure');
  });

  it('on a page is the page\'s own, unless another was chosen while standing on it', () => {
    act(() => visitTown('reach', BOARD));
    const { result } = renderHook(() => useCurrentTown(PAGE, false, 'make'));
    expect(result.current).toBe('make');
    act(() => visitTown('run', PAGE));
    expect(result.current).toBe('run');
    act(() => leftPage(PAGE));
    expect(result.current).toBe('make');
  });

  it('is none of them on a page no town holds', () => {
    const { result } = renderHook(() => useCurrentTown('/settings', false, undefined));
    expect(result.current).toBeUndefined();
  });
});
