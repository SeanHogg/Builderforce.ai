import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react';

export interface PageSlot {
  /** Where the page stands while the World has no place for it: still loading, or not there. */
  base: RefObject<HTMLDivElement | null>;
  /** The page's own element: it is moved, never drawn again, so nothing under way in the page is lost. Null on the first render. */
  element: HTMLDivElement | null;
  /** Gets the World's place for the page, and null once that is gone. */
  place(at: HTMLDivElement | null): void;
}

/** Keeps an open page in one element, and stands it in the World's panel. */
export function usePageSlot(): PageSlot {
  const base = useRef<HTMLDivElement>(null);
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const own = document.createElement('div');
    own.className = 'place-page';
    base.current?.append(own);
    setElement(own);
    return () => own.remove();
  }, []);
  const place = useCallback((at: HTMLDivElement | null) => {
    const to = at ?? base.current;
    if (!element || !to || element.parentNode === to) return;
    const active = document.activeElement;
    const focused = active instanceof HTMLElement && element.contains(active) ? active : null;
    to.append(element);
    // An element that is moved loses the keyboard.
    focused?.focus({ preventScroll: true });
  }, [element]);
  return { base, element, place };
}
