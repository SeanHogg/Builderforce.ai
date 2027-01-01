import { useCallback, useEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type PointerEvent } from 'react';

/** A pointer passing over the rail opens nothing; one that rests does. */
const OPEN_MS = 160;
/** Long enough to cross the gap between the rail and the list. */
const CLOSE_MS = 260;
const MARGIN = 8;

export interface TownFlyout {
  open: boolean;
  close(): void;
  /** For the box that holds both the town and its list: leaving either for the other keeps the list open. */
  holder: {
    onPointerEnter(event: PointerEvent<HTMLElement>): void;
    onPointerLeave(event: PointerEvent<HTMLElement>): void;
    onFocus(event: FocusEvent<HTMLElement>): void;
    onBlur(event: FocusEvent<HTMLElement>): void;
    onKeyDown(event: KeyboardEvent<HTMLElement>): void;
  };
  /** Stands the list beside its town, inside the window. */
  place(list: HTMLElement | null): void;
}

/**
 * A town's places beside the narrow rail: listed while a mouse rests on the town or the keyboard is on it. A tap never opens
 * it (a tap flies), and nothing in it is only there: the open menu lists the same places.
 */
export function useTownFlyout(enabled: boolean): TownFlyout {
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const after = useCallback((ms: number, next: boolean) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(next), ms);
  }, []);
  const close = useCallback(() => { clearTimeout(timer.current); setOpen(false); }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  const place = useCallback((list: HTMLElement | null) => {
    const town = list?.parentElement?.getBoundingClientRect();
    if (!list || !town) return;
    list.style.left = `${town.right + MARGIN}px`;
    list.style.top = `${Math.max(MARGIN, Math.min(window.innerHeight - list.offsetHeight - MARGIN, town.top))}px`;
  }, []);

  return {
    open: enabled && open,
    close,
    place,
    holder: {
      onPointerEnter: (event) => { if (event.pointerType === 'mouse') after(OPEN_MS, true); },
      // A name being typed in the list keeps it: it closes when the keyboard leaves.
      onPointerLeave: (event) => { if (!event.currentTarget.querySelector('input:focus')) after(CLOSE_MS, false); },
      onFocus: (event) => { if (event.target.matches(':focus-visible')) { clearTimeout(timer.current); setOpen(true); } },
      onBlur: (event) => { if (!event.currentTarget.contains(event.relatedTarget)) close(); },
      onKeyDown: (event) => { if (event.key === 'Escape' && open) { event.stopPropagation(); close(); } },
    },
  };
}
