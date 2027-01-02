import { useEffect, type FocusEvent, type RefObject } from 'react';
import { useEscapeLayer } from '@/lib/escapeLayers';

/** What the menu opened outside itself: a press there is still a press in the menu. */
const OPENED_BY_MENU = '[data-menu-layer],[aria-modal="true"]';
export const inMenuLayer = (target: EventTarget | null): boolean => target instanceof Element && target.closest(OPENED_BY_MENU) !== null;

/** The keyboard went from a menu to something that is neither in it nor opened by it. */
export const focusLeft = ({ currentTarget, relatedTarget }: FocusEvent<HTMLElement>): boolean =>
  relatedTarget !== null && !currentTarget.contains(relatedTarget) && !inMenuLayer(relatedTarget);

interface OpenMenu {
  close(): void;
  /** It was asked for, or is being typed in: only a press replaces it, not a pointer or a keyboard passing by. */
  keeps(): boolean;
}

/** The menu that stands beside the rail or over the bar: a town's list or the account's menu, one at a time. */
let shown: OpenMenu | null = null;

/** For what takes its place without a press elsewhere or a menu of its own: the whole World. */
export function putOpenMenuAway(): void {
  shown?.close();
}

/** Whether a menu that nobody pressed for may open now, where `close` is its own. */
export const mayPreview = (close: () => void): boolean => !shown || shown.close === close || !shown.keeps();

/** Opening puts away the one that was open, whichever way each was opened. `close` and `keeps` are the same on every render. */
export function useOneOpen(open: boolean, close: () => void, keeps: () => boolean): void {
  useEffect(() => {
    if (!open) return undefined;
    putOpenMenuAway();
    const mine = { close, keeps };
    shown = mine;
    return () => { if (shown === mine) shown = null; };
  }, [open, close, keeps]);
}

/** A press on anything that is neither in the menu nor opened by it, while it is open. */
export function useOutsidePress(menu: RefObject<HTMLElement | null>, open: boolean, collapse: () => void): void {
  useEffect(() => {
    if (!open) return undefined;
    const onPress = (event: PointerEvent) => {
      const { target } = event;
      if (!(target instanceof Element) || menu.current?.contains(target) || inMenuLayer(target)) return;
      collapse();
    };
    // In the capture phase: the World's ground keeps its own presses to itself.
    document.addEventListener('pointerdown', onPress, true);
    return () => document.removeEventListener('pointerdown', onPress, true);
  }, [menu, open, collapse]);
}

/** The open menu lies over the work, so a press on the work puts it away, and so does Escape. */
export function useOpenMenu(menu: RefObject<HTMLElement | null>, open: boolean, collapse: () => void): void {
  useEscapeLayer(open, () => {
    // The row the keyboard is on may go with the menu; the toggle stands in both widths.
    if (menu.current?.contains(document.activeElement)) menu.current.querySelector<HTMLElement>('.nav-collapse-toggle')?.focus();
    collapse();
  });
  useOutsidePress(menu, open, collapse);
}
