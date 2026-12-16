import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useRatingNotice } from './useRatingNotice';

describe('useRatingNotice', () => {
  it('regression: a failed rating is held on its own notice and dismissed on its own (it is not the run error)', () => {
    const chatIdRef = { current: 4 as number | null };
    const { result } = renderHook(() => useRatingNotice(4, chatIdRef));
    expect(result.current.ratingNotice).toBe('');
    act(() => result.current.reportRatingFailure('Could not save'));
    expect(result.current.ratingNotice).toBe('Could not save');
    act(() => result.current.clearRatingNotice());
    expect(result.current.ratingNotice).toBe('');
  });

  it('a failure that lands after the person moved to another chat is dropped', () => {
    const chatIdRef = { current: 4 as number | null };
    const { result } = renderHook(() => useRatingNotice(4, chatIdRef));
    chatIdRef.current = 5;
    act(() => result.current.reportRatingFailure('late'));
    expect(result.current.ratingNotice).toBe('');
  });

  it('switching chat clears a notice the previous chat raised', () => {
    const chatIdRef = { current: 4 as number | null };
    const { result, rerender } = renderHook(({ id }: { id: number }) => useRatingNotice(id, chatIdRef), { initialProps: { id: 4 } });
    act(() => result.current.reportRatingFailure('x'));
    chatIdRef.current = 5;
    rerender({ id: 5 });
    expect(result.current.ratingNotice).toBe('');
  });
});
