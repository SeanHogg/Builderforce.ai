/**
 * The walker's default answer to "is this keystroke aimed at a field?" — an input, a
 * textarea or anything contenteditable. A host with a wider idea of a field (the
 * frontend also counts `select`) passes its own through `PlayerController`.
 */
export function defaultIsTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement;
}
