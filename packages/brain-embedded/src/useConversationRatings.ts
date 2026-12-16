'use client';

/**
 * This viewer's thumbs on a conversation's replies: re-hydrated from the persisted message metadata (so a reopened chat
 * shows what they already pressed), and the press itself - optimistic, then filed against the model and tool that served
 * the turn. Split out of `useBrainConversation` (one reason to change: how a rating is held and sent).
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { BrainPersistenceAdapter } from './config';
import type { BrainMessage } from './types';
import type { RunKey } from './brainRunStore';
import { localRatingVerdict, ratedTurnContext, withRating } from './turnRating';
import { submitLocalTurnVerdict } from './localSuccess/verifiedLocalLabel';

/** The thumbs a transcript's metadata already records: +1 up, -1 down. */
export function ratingsFromMessages(messages: readonly BrainMessage[]): Record<number, 1 | -1> {
  const map: Record<number, 1 | -1> = {};
  for (const msg of messages) {
    if (!msg.metadata) continue;
    try {
      const meta = JSON.parse(msg.metadata) as { feedback?: 'up' | 'down' };
      if (meta.feedback === 'up') map[msg.id] = 1;
      else if (meta.feedback === 'down') map[msg.id] = -1;
    } catch { /* ignore */ }
  }
  return map;
}

export function useConversationRatings(
  persistence: Pick<BrainPersistenceAdapter, 'setMessageFeedback'>,
  chatId: RunKey | null,
  messages: BrainMessage[],
  /**
   * Where a failed rating write is reported: the conversation's NON-BLOCKING notice (never its run error, which would hide an
   * open run banner such as `failover_off`). Receives the host's wording (`failureLabel`) or, without one, the bare reason.
   */
  onFailure?: (message: string) => void,
  /** The host's localized sentence for a failed write; omitted, the reason is reported as it is (no English is invented here). */
  failureLabel?: (reason: string) => string,
) {
  const [ratings, setRatings] = useState<Record<number, 1 | -1>>({});
  // The latest transcript, for a press that must not change identity as rows append.
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  // The thumbs as last rendered: what a press that did not land goes back to.
  const ratingsRef = useRef(ratings);
  ratingsRef.current = ratings;

  // The durable RATING fact lives in `llm_action_ratings`; this is only the UI state the message still carries.
  useEffect(() => {
    setRatings(ratingsFromMessages(messages));
  }, [messages]);

  const rateMessage = useCallback(async (msg: BrainMessage, rating: 1 | -1 | 0) => {
    // Optimistic: the thumb reacts immediately; a press that did not land goes back to what it was.
    const before: 1 | -1 | 0 = ratingsRef.current[msg.id] ?? 0;
    setRatings((prev) => withRating(prev, msg.id, rating));
    const revert = () => setRatings((prev) => withRating(prev, msg.id, before));
    // Derived from the transcript, not from the composer's current state: the model
    // is whatever the gateway actually resolved for THIS reply (after any failover),
    // and the tool is the one the turn executed.
    const context = ratedTurnContext(messagesRef.current, msg.id);
    // E5: a thumb on the chat's latest reply is the `rating` verdict on that turn's
    // deferred local-success label — resolved here, where the web Brain and Rovr run
    // their model stream (a no-op when nothing local is waiting). The VS Code host
    // resolves it on its own side from `localVerdict` (its stream lives there).
    const localVerdict = localRatingVerdict(messagesRef.current, msg.id, rating, typeof chatId === 'number' ? chatId : null);
    if (localVerdict) submitLocalTurnVerdict(localVerdict.chatId, localVerdict.passed);
    try {
      const filed = await persistence.setMessageFeedback(
        msg.id,
        rating === 1 ? 'up' : rating === -1 ? 'down' : null,
        { toolName: context.toolName, chatId, ...(localVerdict ? { localVerdict } : {}) },
      );
      // A host that could not file it (a Canvas reply with no model to rate against) says so with `{ ok: false }`: the thumb must not stay lit.
      if ((filed as { ok?: unknown } | null | undefined)?.ok === false) revert();
    } catch (error) {
      // The thumb goes back (the write did not land) and the failed write is REPORTED, on the non-blocking notice.
      revert();
      const reason = error instanceof Error ? error.message : String(error);
      onFailure?.(failureLabel ? failureLabel(reason) : reason);
    }
  }, [persistence, chatId, onFailure, failureLabel]);

  return { ratings, rateMessage };
}
