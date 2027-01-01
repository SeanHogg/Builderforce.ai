/** Focus is somewhere text is typed: a key pressed there is text, never a shortcut of the shell's. */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT';
}

/** Controls that read letters and digits themselves (type-ahead, a game). */
const READS_KEYS = '[role="listbox"],[role="combobox"],[role="menu"],[role="application"]';
/** What owns the keyboard while it is there: a dialog over the page, and the World while a person walks or designs in it. */
const HOLDS_KEYS = '[aria-modal="true"],.aw-stage[data-mode]:not([data-mode="look"])';

/** A board kept behind another is hidden by `visibility` and keeps its box, so that is asked for by name. */
const shown = (element: Element): boolean => element.checkVisibility?.({ visibilityProperty: true }) ?? true;

/**
 * The unmodified key a shortcut of the shell's may take, in lower case; null when it is somebody else's: it is being typed, it was
 * already handled, it is held down, or a dialog, a list or a walk in the World is reading the keyboard.
 */
export function bareKey(event: KeyboardEvent): string | null {
  if (event.defaultPrevented || event.repeat || event.isComposing) return null;
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return null;
  const { target } = event;
  if (isEditableTarget(target) || (target instanceof Element && target.closest(READS_KEYS))) return null;
  if ([...document.querySelectorAll(HOLDS_KEYS)].some(shown)) return null;
  return event.key.toLowerCase();
}
