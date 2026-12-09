/**
 * Whether a keystroke belongs to whoever is typing rather than to a shortcut — an input,
 * a textarea, a select or anything contenteditable. The ONE gate: the walker defaults to
 * it and the frontend's `lib/keyboardTarget.ts` is this function, so a shortcut that
 * stands down stands down everywhere.
 *
 * Lives in `dom/`, neutral to both halves (`pure`, `walk/controls`): DOM types only, no
 * React, no three.js, no physics.
 */
export function defaultIsTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return target instanceof HTMLInputElement
    || target instanceof HTMLTextAreaElement
    || target instanceof HTMLSelectElement;
}
