// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BoardOnScreenProvider } from '@/lib/canvas/BoardOnScreenContext';
import { mergeComposerDraft, registerCanvasComposer, seedCanvasComposer, useCanvasComposerSeed } from './canvasComposerSeed';

describe('mergeComposerDraft', () => {
  it('fills an empty box', () => {
    expect(mergeComposerDraft('', ' Fix this error ')).toBe('Fix this error');
    expect(mergeComposerDraft('   ', 'Fix this error')).toBe('Fix this error');
  });

  it('keeps the person\'s own words and adds the draft on a new line', () => {
    expect(mergeComposerDraft('make it faster  ', 'Fix this error')).toBe('make it faster\nFix this error');
  });

  it('does not repeat a draft that is already in the box', () => {
    expect(mergeComposerDraft('Fix this error', 'Fix this error')).toBe('Fix this error');
  });

  it('ignores a blank draft', () => {
    expect(mergeComposerDraft('hello', '  ')).toBe('hello');
  });
});

describe('the seed registry', () => {
  it('hands text to the registered receiver and reports whether anyone took it', () => {
    expect(seedCanvasComposer('x')).toBe(false);
    const receiver = vi.fn();
    const off = registerCanvasComposer(receiver);
    expect(seedCanvasComposer('x')).toBe(true);
    expect(receiver).toHaveBeenCalledWith('x');
    off();
    expect(seedCanvasComposer('y')).toBe(false);
  });

  it('an older registration unregistering does not remove the newer one', () => {
    const first = vi.fn();
    const second = vi.fn();
    const offFirst = registerCanvasComposer(first);
    const offSecond = registerCanvasComposer(second);
    offFirst();
    seedCanvasComposer('z');
    expect(second).toHaveBeenCalledWith('z');
    offSecond();
  });
});

describe('useCanvasComposerSeed', () => {
  afterEach(() => vi.useRealTimers());
  const wrap = (onScreen: boolean) => function BoardWrapper({ children }: { children: ReactNode }) {
    return <BoardOnScreenProvider onScreen={onScreen}>{children}</BoardOnScreenProvider>;
  };

  it('writes the draft into the prompt, merging with the person\'s words, and bumps the focus token', () => {
    const setValue = vi.fn();
    const { result } = renderHook(() => useCanvasComposerSeed({ value: 'my words', setValue }), { wrapper: wrap(true) });
    const before = result.current;
    act(() => { seedCanvasComposer('Fix this error'); });
    expect(setValue).toHaveBeenCalledWith('my words\nFix this error');
    expect(result.current).toBeGreaterThan(before);
  });

  it('reveals a closed prompt', () => {
    const reveal = vi.fn();
    renderHook(() => useCanvasComposerSeed({ value: '', setValue: vi.fn(), reveal }), { wrapper: wrap(true) });
    act(() => { seedCanvasComposer('hi'); });
    expect(reveal).toHaveBeenCalled();
  });

  it('asks for focus once more after the panel that kept the stage inert has gone', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useCanvasComposerSeed({ value: '', setValue: vi.fn() }), { wrapper: wrap(true) });
    act(() => { seedCanvasComposer('hi'); });
    const first = result.current;
    act(() => { vi.advanceTimersByTime(200); });
    expect(result.current).toBeGreaterThan(first);
  });

  it('regression: a kept board that is not on screen does not register, so it cannot take the seed', () => {
    const setValue = vi.fn();
    renderHook(() => useCanvasComposerSeed({ value: '', setValue }), { wrapper: wrap(false) });
    expect(seedCanvasComposer('hi')).toBe(false);
    expect(setValue).not.toHaveBeenCalled();
  });

  it('unregisters when the board unmounts', () => {
    const { unmount } = renderHook(() => useCanvasComposerSeed({ value: '', setValue: vi.fn() }), { wrapper: wrap(true) });
    unmount();
    expect(seedCanvasComposer('hi')).toBe(false);
  });
});
