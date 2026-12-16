import { describe, expect, it, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { BrainPersistenceAdapter } from './config';
import type { BrainMessage } from './types';
import { ratingsFromMessages, useConversationRatings } from './useConversationRatings';

const msg = (id: number, role: string, metadata: string | null = null): BrainMessage => ({ id, role, content: 'x', metadata, seq: id, createdAt: '' });

describe('ratingsFromMessages', () => {
  it('reads up/down feedback and ignores unreadable metadata', () => {
    expect(ratingsFromMessages([
      msg(1, 'assistant', JSON.stringify({ feedback: 'up' })),
      msg(2, 'assistant', JSON.stringify({ feedback: 'down' })),
      msg(3, 'assistant', '{not json'),
      msg(4, 'assistant'),
    ])).toEqual({ 1: 1, 2: -1 });
  });
});

describe('useConversationRatings', () => {
  it('rates optimistically and files the press under the conversation key', async () => {
    const setMessageFeedback = vi.fn(async () => ({}));
    const persistence = { setMessageFeedback } as unknown as BrainPersistenceAdapter;
    const messages = [msg(7, 'assistant')];
    const { result } = renderHook(() => useConversationRatings(persistence, 'canvas:s1', messages));
    await act(async () => { await result.current.rateMessage(messages[0]!, 1); });
    expect(result.current.ratings).toEqual({ 7: 1 });
    expect(setMessageFeedback).toHaveBeenCalledWith(7, 'up', expect.objectContaining({ chatId: 'canvas:s1' }));
  });
});

describe('regression: a failed rating write is reported, not swallowed', () => {
  // CHANGED (forced by finding 9): the optimistic thumb now goes BACK when the write did not land (it used to stay lit).
  it('hands the failure to the notice channel and reverts the optimistic thumb', async () => {
    const setMessageFeedback = vi.fn(async () => { throw new Error('HTTP 500'); });
    const persistence = { setMessageFeedback } as unknown as BrainPersistenceAdapter;
    const onFailure = vi.fn();
    const messages = [msg(9, 'assistant')];
    const { result } = renderHook(() => useConversationRatings(persistence, 4, messages, onFailure));
    await act(async () => { await result.current.rateMessage(messages[0]!, -1); });
    expect(onFailure).toHaveBeenCalledWith(expect.stringContaining('HTTP 500'));
    expect(result.current.ratings).toEqual({});
  });

  it('words the failure through the host label, and holds no English of its own', async () => {
    const setMessageFeedback = vi.fn(async () => { throw new Error('HTTP 500'); });
    const persistence = { setMessageFeedback } as unknown as BrainPersistenceAdapter;
    const onFailure = vi.fn();
    const messages = [msg(9, 'assistant')];
    const labelled = renderHook(() => useConversationRatings(persistence, 4, messages, onFailure, (reason) => `no pudo guardarse: ${reason}`));
    await act(async () => { await labelled.result.current.rateMessage(messages[0]!, 1); });
    expect(onFailure).toHaveBeenLastCalledWith('no pudo guardarse: HTTP 500');
    const bare = renderHook(() => useConversationRatings(persistence, 4, messages, onFailure));
    await act(async () => { await bare.result.current.rateMessage(messages[0]!, 1); });
    expect(onFailure).toHaveBeenLastCalledWith('HTTP 500');
  });

  it('regression: a host that answers { ok: false } (no model to rate against) reverts the optimistic thumb', async () => {
    const setMessageFeedback = vi.fn(async () => ({ ok: false }));
    const persistence = { setMessageFeedback } as unknown as BrainPersistenceAdapter;
    const messages = [msg(3, 'assistant')];
    const { result } = renderHook(() => useConversationRatings(persistence, 'canvas:s1', messages));
    await act(async () => { await result.current.rateMessage(messages[0]!, 1); });
    expect(result.current.ratings).toEqual({});
  });

  it('a failed CLEAR puts the previous thumb back', async () => {
    const setMessageFeedback = vi.fn(async () => { throw new Error('offline'); });
    const persistence = { setMessageFeedback } as unknown as BrainPersistenceAdapter;
    const messages = [msg(5, 'assistant', JSON.stringify({ feedback: 'up' }))];
    const { result } = renderHook(() => useConversationRatings(persistence, 4, messages));
    expect(result.current.ratings).toEqual({ 5: 1 });
    await act(async () => { await result.current.rateMessage(messages[0]!, 0); });
    expect(result.current.ratings).toEqual({ 5: 1 });
  });
});
