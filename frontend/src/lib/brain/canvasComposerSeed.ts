// No `'use client'`: exports a hook and a registry, not a component (the `domainExtras.tsx` rule).

import { useEffect, useRef, useState } from 'react';
import { useBoardOnScreen } from '@/lib/canvas/BoardOnScreenContext';

/**
 * The prefill channel of the ONE canvas composer, for callers outside its tree.
 *
 * A panel row that asks the Brain something lives beside the canvas, so it cannot call
 * the composer's `setPrompt`. The board registers HOW it receives text — the same shape
 * as `DockedBrain.registerComposer` (`lib/brain/dockedBrain`), which the Studio workspace
 * has a provider for and the canvas does not — and `seedCanvasComposer` hands it text.
 * Only the board ON SCREEN registers: `CanvasStage` keeps other boards mounted and
 * `inert`, and text handed to one of those would land where nobody can see it.
 */

/** What the on-screen board does with text a neighbouring surface hands it. */
export type CanvasComposerSeed = (text: string) => void;

let receiver: CanvasComposerSeed | null = null;

/** The on-screen board registers how to receive text; returns the unregister. */
export function registerCanvasComposer(next: CanvasComposerSeed): () => void {
  receiver = next;
  return () => { if (receiver === next) receiver = null; };
}

/** Put `text` in the on-screen board's composer as a draft. False when no board is on screen. */
export function seedCanvasComposer(text: string): boolean {
  if (!receiver) return false;
  receiver(text);
  return true;
}

/**
 * What the box reads after `draft` is added: empty → the draft; already holding it →
 * unchanged; holding the person's own words → theirs, then the draft on a new line.
 */
export function mergeComposerDraft(current: string, draft: string): string {
  const text = draft.trim();
  if (!text) return current;
  if (!current.trim()) return text;
  return current.includes(text) ? current : `${current.replace(/\s+$/, '')}\n${text}`;
}

/** The panel being closed may be what kept the stage `inert`; focus is asked for once more after it lifts. */
const REFOCUS_DELAY_MS = 150;

/**
 * The board's end of the channel. Registers while this board is the one on screen and
 * returns the `focusToken` for the composer's `ChatInput` — bumping it is the composer's
 * own way of taking focus with the caret at the end, so nothing reaches into the DOM.
 *
 * `value` is the composer's current text (a draft merges into it, never overwrites the
 * person's words); `setValue` writes it; `reveal` brings the prompt back if it was closed.
 */
export function useCanvasComposerSeed({ value, setValue, reveal }: {
  value: string;
  setValue: (next: string) => void;
  reveal?: () => void;
}): number {
  const onScreen = useBoardOnScreen();
  const [focusToken, setFocusToken] = useState(0);
  const latest = useRef({ value, setValue, reveal });
  useEffect(() => { latest.current = { value, setValue, reveal }; });

  useEffect(() => {
    if (!onScreen) return undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unregister = registerCanvasComposer((text) => {
      const { value: current, setValue: write, reveal: show } = latest.current;
      write(mergeComposerDraft(current, text));
      show?.();
      setFocusToken((token) => token + 1);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setFocusToken((token) => token + 1), REFOCUS_DELAY_MS);
    });
    return () => { unregister(); if (timer) clearTimeout(timer); };
  }, [onScreen]);

  return focusToken;
}
