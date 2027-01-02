/*
 * No `'use client'`: a hook, imported only from inside client boundaries.
 */
import { useEffect, useRef, type RefObject } from 'react';

const TABBABLE = 'a[href], button, input, select, textarea, summary, [tabindex]';

/** The controls Tab stops at in `layer`, in order. */
export function tabStops(layer: HTMLElement): HTMLElement[] {
  return [...layer.querySelectorAll<HTMLElement>(TABBABLE)]
    .filter((control) => control.tabIndex >= 0 && !control.matches(':disabled') && control.checkVisibility?.() !== false);
}

/** How many frames a menu is given to have something that takes the keyboard: about half a second. */
const TRIES = 30;

/**
 * The keyboard for a menu that is drawn at the end of the page: it is taken to the menu's first control, and back to the button that
 * opened it when the menu goes and nothing else has taken it. The menu can take focus once it has been placed. Tab out of either end
 * goes on from that button, as if the menu stood beside it, and says so (`onLeave`). A menu that swaps what it holds passes what it
 * shows (`view`): the keyboard is taken to the first control again. A popover that must not take focus (a hover card, suggestions
 * while typing) does not use this.
 */
export function useMenuFocus(open: boolean, layer: RefObject<HTMLElement | null>, opener: RefObject<HTMLElement | null>, first: string, onLeave?: () => void, view?: unknown) {
  const leave = useRef(onLeave);
  useEffect(() => { leave.current = onLeave; });
  useEffect(() => {
    if (!open) return undefined;
    let frame = 0;
    const take = (tries: number) => {
      layer.current?.querySelector<HTMLElement>(first)?.focus();
      const at = document.activeElement;
      if (tries === 0 || layer.current?.contains(at)) return;
      // Not taken yet: what the menu holds is still to be placed or to come. Once the person has gone elsewhere it is left there.
      frame = requestAnimationFrame(() => { if (document.activeElement === at) take(tries - 1); });
    };
    frame = requestAnimationFrame(() => take(TRIES));
    return () => cancelAnimationFrame(frame);
  }, [open, view, layer, first]);
  useEffect(() => {
    if (!open) return undefined;
    const button = opener.current;
    const onTab = (event: KeyboardEvent) => {
      const menu = layer.current;
      if (event.key !== 'Tab' || event.defaultPrevented || !button || !menu?.contains(document.activeElement)) return;
      const stops = tabStops(menu);
      if (document.activeElement !== (event.shiftKey ? stops[0] : stops.at(-1))) return;
      // Forward, the browser moves on from the button to what follows it; back, the button itself is what comes before the menu.
      if (event.shiftKey) event.preventDefault();
      button.focus();
      leave.current?.();
    };
    document.addEventListener('keydown', onTab);
    return () => {
      document.removeEventListener('keydown', onTab);
      if (document.activeElement === document.body) button?.focus();
    };
  }, [open, layer, opener]);
}
