import { useState, useCallback, useEffect } from 'react';
import { readLocal, writeLocal } from './storage';

const SIDEBAR_COLLAPSED_KEY = 'builderforce-sidebar-collapsed';

/** Focus is somewhere text is typed: Ctrl+B there is the editor's (bold), not the rail's. */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT';
}

/** Ctrl/Cmd+B or a bare `[`, not typed into a field, no other modifier. */
export function isSidebarHotkey(event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'target'>): boolean {
  if (event.altKey || event.shiftKey) return false;
  const command = event.ctrlKey || event.metaKey;
  const chord = command && event.key.toLowerCase() === 'b';
  const bare = !command && event.key === '[';
  return (chord || bare) && !isEditableTarget(event.target);
}

/**
 * Shared sidebar collapse state for the app + public shells. The user's manual
 * preference persists to localStorage; pass `routeCollapsed` for routes that
 * force icon-only mode (IDE/project pages). Manual choice is never overwritten
 * except when a route forces collapse. Ctrl/Cmd+B or `[` toggles it from
 * anywhere that is not a text field.
 */
export function useSidebarCollapse(routeCollapsed = false): { collapsed: boolean; toggle: () => void } {
  // The narrow rail is the default; only a person who opened the menu keeps it open. `readLocal` is null
  // on the server and in Safari private mode alike, and both of those draw the default.
  const [userCollapsed, setUserCollapsed] = useState<boolean>(() => readLocal(SIDEBAR_COLLAPSED_KEY) !== '0');

  const collapsed = routeCollapsed || userCollapsed;

  // Persist when a route forces collapse (external system → useEffect; no setState).
  useEffect(() => {
    if (routeCollapsed) writeLocal(SIDEBAR_COLLAPSED_KEY, '1');
  }, [routeCollapsed]);

  const toggle = useCallback(() => {
    setUserCollapsed((prev) => {
      const next = !prev;
      writeLocal(SIDEBAR_COLLAPSED_KEY, next ? '1' : '0');
      return next;
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // A held key auto-repeats; one press is one toggle, or holding `[` flickers the rail.
      if (event.repeat || !isSidebarHotkey(event)) return;
      event.preventDefault();
      toggle();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [toggle]);

  return { collapsed, toggle };
}
