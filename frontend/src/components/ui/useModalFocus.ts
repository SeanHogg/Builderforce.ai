/*
 * No `'use client'`: a hook, imported only from inside client boundaries.
 */
import { useEffect, useState, type RefObject } from 'react';
import { tabStops } from './useMenuFocus';

const nowhere = (): boolean => !document.activeElement || document.activeElement === document.body;

/** Nothing modal was opened over it: every one of them is drawn at the end of the page. */
const isTopmost = (modal: HTMLElement): boolean => [...document.querySelectorAll('[aria-modal="true"]')].at(-1) === modal;

/**
 * The keyboard for a modal, for as long as the component that calls this is mounted: taken to the modal unless a control in it has
 * taken it already, kept inside it by Tab, and given back to what had it before. A layer opened over the modal (a panel, another
 * modal, a menu) has the keyboard to itself, and so has whatever takes it when the modal goes.
 */
export function useModalFocus(modal: RefObject<HTMLElement | null>): void {
  // Read while rendering: an `autoFocus` inside takes the focus before any effect runs.
  const [opener] = useState(() => (typeof document === 'undefined' ? null : document.activeElement));
  useEffect(() => {
    if (!modal.current?.contains(document.activeElement)) modal.current?.focus({ preventScroll: true });
    const onTab = (event: KeyboardEvent) => {
      const layer = modal.current;
      if (event.key !== 'Tab' || event.defaultPrevented || !layer) return;
      const at = document.activeElement;
      if (!(layer.contains(at) || (nowhere() && isTopmost(layer)))) return;
      const stops = tabStops(layer), from = event.shiftKey ? stops[0] : stops.at(-1);
      // Between its ends the browser moves on by itself. From the modal itself it does forward only.
      if (stops.length > 0 && at !== from && layer.contains(at) && !(at === layer && event.shiftKey)) return;
      event.preventDefault();
      (event.shiftKey ? stops.at(-1) : stops[0])?.focus();
    };
    document.addEventListener('keydown', onTab);
    return () => {
      document.removeEventListener('keydown', onTab);
      if (nowhere() && opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, [modal, opener]);
}
