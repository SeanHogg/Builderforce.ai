import { useEffect, useRef, type RefObject } from 'react';

/** A field a person types into: while one has the keyboard, a box that loads does not take it. */
const TEXT_ENTRY = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

/**
 * Focus the box, caret at the end, when it loads with a `token` and each time the token is bumped.
 *
 * A bump is a request (a prompt was seeded) and always wins. Loading is not: the canvas's composer arrives after the
 * rest of the page, and taking the keyboard then put what a person was typing in the board's title into the prompt.
 * StrictMode runs the loading effect twice, so a run with the token already handled is still loading.
 */
export function useComposerFocus(textareaRef: RefObject<HTMLTextAreaElement | null>, token: number | undefined): void {
  /** The token of the last run; null before the first. A box that loaded without a token (`undefined`) and is then given one was bumped. */
  const handled = useRef<number | undefined | null>(null);
  useEffect(() => {
    const loading = handled.current === null || handled.current === token;
    handled.current = token;
    const el = textareaRef.current;
    if (token == null || !el) return;
    if (loading && document.activeElement?.matches(TEXT_ENTRY)) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [textareaRef, token]);
}
