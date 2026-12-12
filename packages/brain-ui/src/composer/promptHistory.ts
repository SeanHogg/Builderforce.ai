/**
 * Shell-style prompt history, as pure functions: no React, no DOM. `usePromptHistory` is the one hook that drives them,
 * so every prompt box recalls what the person sent the same way.
 *
 * The list is chronological (oldest first, newest last). A cursor is either idle (not browsing) or an index into the list
 * plus the draft the person was typing before they started browsing.
 */

import { isInjectedTurnMetadata } from '@seanhogg/builderforce-brain-embedded';

/** Most recent entries kept. */
export const PROMPT_HISTORY_CAP = 100;

/** Not browsing: the box holds the person's own text. */
export interface HistoryCursor {
  /** Index into the entries being shown, or null when not browsing. */
  index: number | null;
  /** What was in the box when browsing began; restored by stepping past the newest entry. */
  draft: string;
}

export const IDLE_CURSOR: HistoryCursor = { index: null, draft: '' };

/** A chat row as far as history is concerned. */
export interface HistorySourceMessage {
  role: string;
  content: string;
  metadata?: string | null;
}

/**
 * The texts the person sent in a chat, oldest first: user-role rows only, never a row the person did not write (an
 * injected Resume continuation), blank rows dropped, consecutive duplicates collapsed, the newest {@link PROMPT_HISTORY_CAP} kept.
 */
export function userPromptHistory(messages: readonly HistorySourceMessage[]): string[] {
  const texts: string[] = [];
  for (const m of messages) {
    if (m.role !== 'user' || typeof m.content !== 'string') continue;
    if (isInjectedTurnMetadata(m.metadata)) continue;
    texts.push(m.content);
  }
  return normalizeHistory(texts);
}

/** Drops empty entries, collapses consecutive duplicates and keeps the newest {@link PROMPT_HISTORY_CAP}. */
export function normalizeHistory(entries: readonly string[]): string[] {
  const out: string[] = [];
  for (const entry of entries) {
    if (!entry.trim()) continue;
    if (out.length > 0 && out[out.length - 1] === entry) continue;
    out.push(entry);
  }
  return out.length > PROMPT_HISTORY_CAP ? out.slice(out.length - PROMPT_HISTORY_CAP) : out;
}

/** Element-wise equality, so a re-derived list with the same content is not a different chat. */
export function sameEntries(a: readonly string[], b: readonly string[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return false;
  return true;
}

export type HistoryDirection = 'up' | 'down';

export interface HistoryStep {
  cursor: HistoryCursor;
  /** The text the box should now hold. */
  value: string;
}

/**
 * One arrow press. Returns null when the press is not history's to take (Up with nothing to recall, Down while not
 * browsing); otherwise the new cursor and the text for the box. Up at the oldest entry stays put; Down past the newest
 * restores the draft and goes idle.
 */
export function stepHistory(
  entries: readonly string[],
  cursor: HistoryCursor,
  direction: HistoryDirection,
  currentValue: string,
): HistoryStep | null {
  if (direction === 'up') {
    if (entries.length === 0) return null;
    if (cursor.index === null) {
      const index = entries.length - 1;
      return { cursor: { index, draft: currentValue }, value: entries[index]! };
    }
    const index = Math.max(0, Math.min(cursor.index, entries.length - 1) - 1);
    return { cursor: { index, draft: cursor.draft }, value: entries[index]! };
  }
  if (cursor.index === null) return null;
  if (cursor.index >= entries.length - 1) return { cursor: IDLE_CURSOR, value: cursor.draft };
  const index = cursor.index + 1;
  return { cursor: { index, draft: cursor.draft }, value: entries[index]! };
}

/**
 * Whether an arrow press belongs to history rather than to moving the caret. The caret is a collapsed selection, and:
 *  - Up recalls only when the box is empty, the caret is at index 0, or the person is already browsing;
 *  - Down acts only when the caret is at the end, or the person is already browsing.
 * Index 0 / the end (not "the first / last logical line") keeps Up and Down moving the caret inside a long wrapped line.
 */
export function historyOwnsArrow(
  direction: HistoryDirection,
  value: string,
  selectionStart: number,
  selectionEnd: number,
  browsing: boolean,
): boolean {
  if (selectionStart !== selectionEnd) return false;
  if (browsing) return true;
  if (direction === 'up') return value === '' || selectionStart === 0;
  return selectionEnd === value.length;
}
