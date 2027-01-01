import { useCallback, useEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type PointerEvent } from 'react';

/** A pointer passing over the rail opens nothing; one that rests does. */
const OPEN_MS = 160;
/** Long enough to cross the gap between the rail and the list. */
const CLOSE_MS = 260;

export interface TownFlyout {
  open: boolean;
  close(): void;
  /** For a town that is pressed to see its places. */
  toggle(): void;
  /** For the box that holds both the town and its list: leaving either for the other keeps the list open. */
  holder: {
    onPointerEnter(event: PointerEvent<HTMLElement>): void;
    onPointerLeave(event: PointerEvent<HTMLElement>): void;
    onPointerDown(): void;
    onFocus(event: FocusEvent<HTMLElement>): void;
    onBlur(event: FocusEvent<HTMLElement>): void;
    onKeyDown(event: KeyboardEvent<HTMLElement>): void;
  };
}

/**
 * When a town's places stand beside the narrow rail: while a mouse rests on the town or the keyboard is on it. A tap never opens
 * them (a tap flies), and nothing in the list is only there: the open menu lists the same places. Where it stands is `TownList`'s.
 */
export function useTownFlyout(enabled: boolean): TownFlyout {
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** The keyboard is being handed back to the town, which must not open its list again. */
  const returning = useRef(false);
  /** A press that began in the list, on something that takes no focus, is not the keyboard leaving it. */
  const pressed = useRef(false);

  const close = useCallback(() => { clearTimeout(timer.current); setOpen(false); }, []);
  const toggle = useCallback(() => { clearTimeout(timer.current); setOpen((shown) => !shown); }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  /** Closes the list; the keyboard, when it was in the list, is on the town again. */
  const closeFrom = (holder: HTMLElement) => {
    const town = holder.querySelector<HTMLElement>(':scope > .nav-item');
    const focused = document.activeElement;
    if (town && focused !== town && holder.contains(focused)) {
      returning.current = true;
      town.focus({ preventScroll: true });
      returning.current = false;
    }
    close();
  };

  return {
    open: enabled && open,
    close,
    toggle,
    holder: {
      onPointerEnter: (event) => {
        if (event.pointerType !== 'mouse') return;
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setOpen(true), OPEN_MS);
      },
      onPointerLeave: (event) => {
        const holder = event.currentTarget;
        // A name being typed in the list keeps it: it closes when the keyboard leaves.
        if (holder.querySelector('input:focus')) return;
        clearTimeout(timer.current);
        timer.current = setTimeout(() => closeFrom(holder), CLOSE_MS);
      },
      onPointerDown: () => {
        pressed.current = true;
        const release = () => {
          pressed.current = false;
          window.removeEventListener('pointerup', release);
          window.removeEventListener('pointercancel', release);
        };
        window.addEventListener('pointerup', release);
        window.addEventListener('pointercancel', release);
      },
      onFocus: (event) => {
        if (returning.current || !event.target.matches(':focus-visible')) return;
        clearTimeout(timer.current);
        setOpen(true);
      },
      onBlur: (event) => { if (!pressed.current && !event.currentTarget.contains(event.relatedTarget)) close(); },
      onKeyDown: (event) => {
        if (event.key !== 'Escape' || !open) return;
        event.stopPropagation();
        closeFrom(event.currentTarget);
      },
    },
  };
}
