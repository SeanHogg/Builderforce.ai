'use client';

/**
 * The conversation's NON-BLOCKING notice for a rating that could not be saved. It is its own channel on purpose: the
 * conversation's `error` is the run's banner (with its remedy action), and a failed thumb must never replace or hide an open
 * one - `failover_off`, say. The notice is cleared by the person dismissing it or by moving to another chat.
 */
import { useCallback, useEffect, useState, type MutableRefObject } from 'react';
import type { RunKey } from './brainRunStore';

export function useRatingNotice(chatId: RunKey | null, chatIdRef: MutableRefObject<RunKey | null>) {
  const [ratingNotice, setRatingNotice] = useState('');
  useEffect(() => { setRatingNotice(''); }, [chatId]);
  // Only the chat still on screen shows it: a write that fails after a switch must not land in the other chat.
  const reportRatingFailure = useCallback((message: string) => {
    if (chatIdRef.current === chatId) setRatingNotice(message);
  }, [chatId, chatIdRef]);
  const clearRatingNotice = useCallback(() => setRatingNotice(''), []);
  return { ratingNotice, reportRatingFailure, clearRatingNotice };
}
