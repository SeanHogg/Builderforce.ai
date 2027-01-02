import { useCallback, useEffect, useRef, useState, type FocusEvent, type PointerEvent, type RefObject } from 'react';
import { useEscapeLayer } from '@/lib/escapeLayers';
import { focusLeft, mayPreview, useOneOpen, useOutsidePress } from './useOpenMenu';

/** A pointer passing over the rail opens nothing; one that rests does. */
const OPEN_MS = 160;
/** Long enough to cross the gap between the rail and the list. */
const CLOSE_MS = 260;

export interface TownFlyout {
  open: boolean;
  /** Closes the list; the keyboard, when it was in the list, is on the town again. */
  close(): void;
  /** The town was pressed: its list stays until it is put away, wherever the pointer goes. */
  show(): void;
  /** For a town that is pressed only to see its places. */
  toggle(): void;
  /** For the box that holds both the town and its list: leaving either for the other keeps the list open. */
  holder: {
    ref: RefObject<HTMLDivElement | null>;
    onPointerEnter(event: PointerEvent<HTMLElement>): void;
    onPointerLeave(): void;
    onPointerDown(): void;
    onFocus(event: FocusEvent<HTMLElement>): void;
    onBlur(event: FocusEvent<HTMLElement>): void;
  };
}

/**
 * When a town's places stand beside the narrow rail: while a mouse rests on the town or the keyboard is on it, and from a press of
 * the town until Escape, a press elsewhere, a place or another town's press. Where it stands is `TownList`'s. Not `enabled` (the
 * menu is wide, or the window a phone's), it shows nothing and remembers nothing.
 */
export function useTownFlyout(enabled: boolean): TownFlyout {
  const [asked, setAsked] = useState(false);
  if (!enabled && asked) setAsked(false);
  const open = enabled && asked;
  const holder = useRef<HTMLDivElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** The list was asked for by a press. */
  const stays = useRef(false);
  /** The keyboard is being handed back to the town, which must not open its list again. */
  const returning = useRef(false);
  /** A press that began in the list, on something that takes no focus, is not the keyboard leaving it. */
  const pressed = useRef(false);

  const keeps = useCallback(() => stays.current || !!holder.current?.querySelector('input:focus'), []);
  const hide = useCallback(() => { clearTimeout(timer.current); stays.current = false; setAsked(false); }, []);
  const show = useCallback(() => {
    // Where the page draws no rail, its list would not be drawn either: the town's key only flies there.
    if (!enabled || holder.current?.checkVisibility?.() === false) return;
    clearTimeout(timer.current);
    stays.current = true;
    setAsked(true);
  }, [enabled]);
  const close = useCallback(() => {
    const town = holder.current?.querySelector<HTMLElement>(':scope > .nav-item');
    const focused = document.activeElement;
    if (town && focused !== town && holder.current?.contains(focused)) {
      returning.current = true;
      town.focus({ preventScroll: true });
      returning.current = false;
    }
    hide();
  }, [hide]);
  /** The pointer rests here, or the keyboard came: the list shows, unless it would replace one that keeps its place. */
  const preview = () => { if (mayPreview(close)) setAsked(true); };
  useEffect(() => () => { clearTimeout(timer.current); stays.current = false; }, [enabled]);
  useEscapeLayer(open, close);
  // Each by `close`: a name being typed in the list is given to its session before the list goes.
  useOutsidePress(holder, open, close);
  useOneOpen(open, close, keeps);

  return {
    open,
    close,
    show,
    // A list that only the pointer opened is not put away by the press: the press makes it stay.
    toggle: () => { if (open && stays.current) close(); else show(); },
    holder: {
      ref: holder,
      onPointerEnter: (event) => {
        if (event.pointerType !== 'mouse') return;
        clearTimeout(timer.current);
        timer.current = setTimeout(preview, OPEN_MS);
      },
      onPointerLeave: () => {
        clearTimeout(timer.current);
        // A name being typed in the list keeps it: it closes when the keyboard leaves.
        if (!keeps()) timer.current = setTimeout(close, CLOSE_MS);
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
        preview();
      },
      onBlur: (event) => {
        // The focus going nowhere (the window is left) does not put away a list that was pressed for.
        if (pressed.current || (stays.current ? !focusLeft(event) : event.currentTarget.contains(event.relatedTarget))) return;
        hide();
      },
    },
  };
}
