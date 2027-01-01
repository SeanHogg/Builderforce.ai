/*
 * No `'use client'`: a hook, imported only from inside the `CreationCanvas` client boundary.
 */
import { useEffect, type RefObject } from 'react';

/**
 * The keyboard for a menu that is drawn at the end of the page: it is taken to the menu's first control, and back to the button that
 * opened it when the menu goes and nothing else has taken it. The menu can take focus once it has been placed.
 */
export function useMenuFocus(open: boolean, layer: RefObject<HTMLElement | null>, opener: RefObject<HTMLElement | null>, first: string) {
  useEffect(() => {
    if (!open) return undefined;
    const frame = requestAnimationFrame(() => layer.current?.querySelector<HTMLElement>(first)?.focus());
    return () => {
      cancelAnimationFrame(frame);
      if (document.activeElement === document.body) opener.current?.focus();
    };
  }, [open, layer, opener, first]);
}
