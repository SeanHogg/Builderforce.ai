import { useCallback, useLayoutEffect, useMemo, useRef, type KeyboardEvent, type RefObject } from 'react';
import {
  IDLE_CURSOR,
  historyOwnsArrow,
  normalizeHistory,
  sameEntries,
  stepHistory,
  userPromptHistory,
  type HistoryCursor,
  type HistorySourceMessage,
} from './promptHistory';

export interface UsePromptHistoryOptions {
  /** What the person sent in this chat, oldest first (`useUserPromptHistory`). */
  entries: readonly string[];
  value: string;
  setValue: (next: string) => void;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  /** A popup that owns the arrow keys is open (the `/`, @ or # menus): history stands down. */
  blocked: boolean;
}

export interface PromptHistory {
  /** Offer a key to history; true when it was taken (the caller returns without handling it). */
  onKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => boolean;
  /** Back to the draft (a send, a chat switch). */
  reset: () => void;
}

/**
 * Shell-style history for a prompt box: Up recalls the person's earlier messages, Down walks back to the newest and then to
 * the draft they were typing. Up is taken only on an empty box, at caret index 0, or while browsing; Down only at the end
 * of the text, or while browsing - with no modifier and no IME composition - so a long wrapped or multi-line prompt keeps its arrows. Nothing is stored: the entries come in.
 */
export function usePromptHistory({ entries, value, setValue, textareaRef, blocked }: UsePromptHistoryOptions): PromptHistory {
  const list = useStableEntries(entries);
  const cursor = useRef<HistoryCursor>(IDLE_CURSOR);
  /** The text history last put in the box: any other text means the person edited it (or sent it). */
  const recalled = useRef<string | null>(null);
  const caretAtEnd = useRef(false);
  const live = useRef({ list, value, setValue, blocked });
  live.current = { list, value, setValue, blocked };

  const reset = useCallback(() => {
    cursor.current = IDLE_CURSOR;
    recalled.current = null;
    caretAtEnd.current = false;
  }, []);

  // A different chat (or a send, which adds an entry) is a different list: browsing starts over.
  const previous = useRef(list);
  useLayoutEffect(() => {
    if (previous.current !== list) { previous.current = list; reset(); }
  }, [list, reset]);

  // Editing a recalled entry turns it into the draft; so does a send that empties the box.
  useLayoutEffect(() => {
    if (cursor.current.index !== null && value !== recalled.current) reset();
  }, [value, reset]);

  // The caret goes to the end once the recalled text is in the box (React rewrites the value on commit).
  useLayoutEffect(() => {
    if (!caretAtEnd.current) return;
    caretAtEnd.current = false;
    const el = textareaRef.current;
    if (el) el.setSelectionRange(el.value.length, el.value.length);
  }, [value, textareaRef]);

  const onKeyDown = useCallback((e: KeyboardEvent<HTMLTextAreaElement>): boolean => {
    const state = live.current;
    if (state.blocked) return false;
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return false;
    if (e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return false;
    // 229: the key an IME is still composing with (some engines leave `isComposing` false on it).
    if (e.nativeEvent?.isComposing || e.keyCode === 229) return false;
    const el = textareaRef.current ?? e.currentTarget;
    const text = state.value;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    const direction = e.key === 'ArrowUp' ? 'up' : 'down';
    // The box no longer holds what history put there: the person edited it, so it is the draft again.
    if (cursor.current.index !== null && text !== recalled.current) reset();
    if (!historyOwnsArrow(direction, text, start, end, cursor.current.index !== null)) return false;
    const step = stepHistory(state.list, cursor.current, direction, text);
    if (!step) return false;
    e.preventDefault();
    cursor.current = step.cursor;
    recalled.current = step.cursor.index === null ? null : step.value;
    if (step.value !== text) {
      caretAtEnd.current = true;
      state.setValue(step.value);
    } else if (el) {
      el.setSelectionRange(el.value.length, el.value.length);
    }
    return true;
  }, [textareaRef, reset]);

  return useMemo(() => ({ onKeyDown, reset }), [onKeyDown, reset]);
}

/** The normalized list, keeping the SAME array while its content is unchanged (a host may pass a fresh array per render). */
function useStableEntries(entries: readonly string[]): readonly string[] {
  const kept = useRef<readonly string[]>([]);
  const next = normalizeHistory(entries);
  if (!sameEntries(kept.current, next)) kept.current = next;
  return kept.current;
}

/**
 * The chat's user messages as prompt history, with a stable identity while the texts do not change - so a streamed token
 * (which re-creates the message list) does not re-render the prompt area that receives it.
 */
export function useUserPromptHistory(messages: readonly HistorySourceMessage[]): readonly string[] {
  const kept = useRef<readonly string[]>([]);
  const next = useMemo(() => userPromptHistory(messages), [messages]);
  if (!sameEntries(kept.current, next)) kept.current = next;
  return kept.current;
}
