import { useState, useCallback, useEffect } from 'react';
import { bareKey, isEditableTarget } from './bareKey';
import { MENU_BARE_KEYS, MENU_CHORD_KEY } from './shellKeys';

export { isEditableTarget };

/** Ctrl/Cmd+B, or `M` or `[` alone; not typed into a field (Ctrl+B there is the editor's bold), no other modifier. */
export function isSidebarHotkey(event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'target'>): boolean {
  if (event.altKey || event.shiftKey) return false;
  const key = event.key.toLowerCase();
  const hit = event.ctrlKey || event.metaKey ? key === MENU_CHORD_KEY.toLowerCase() : MENU_BARE_KEYS.includes(key);
  return hit && !isEditableTarget(event.target);
}

/**
 * Whether the menu stands as its narrow rail, for the app + public shells. It always starts there, on the server and on every
 * load: opened, it lies over the work for one choice, so nothing remembers it (`useOpenMenu` closes it). Pass `routeCollapsed`
 * for routes that force icon-only mode (IDE/project pages). Ctrl/Cmd+B, `M` or `[` toggles it from anywhere that is not a text
 * field.
 */
export function useSidebarCollapse(routeCollapsed = false): { collapsed: boolean; toggle: () => void; collapse: () => void } {
  const [open, setOpen] = useState(false);
  // A route that forces the rail closes the menu: leaving that route does not bring it back.
  if (routeCollapsed && open) setOpen(false);

  const toggle = useCallback(() => setOpen((was) => !was), []);
  const collapse = useCallback(() => setOpen(false), []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // A held key auto-repeats; one press is one toggle, or holding `[` flickers the rail.
      if (event.repeat || event.defaultPrevented || !isSidebarHotkey(event)) return;
      // A key on its own may be somebody else's (the World's panel, a list, a dialog); the chord is always the menu's.
      if (!event.ctrlKey && !event.metaKey && bareKey(event) === null) return;
      event.preventDefault();
      toggle();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [toggle]);

  return { collapsed: routeCollapsed || !open, toggle, collapse };
}
