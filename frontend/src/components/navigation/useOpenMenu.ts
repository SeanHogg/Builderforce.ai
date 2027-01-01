import { useEffect, type FocusEvent, type RefObject } from 'react';
import { useEscapeLayer } from '@/lib/escapeLayers';

/** What the menu opened outside itself: a press there is still a press in the menu. */
const OPENED_BY_MENU = '[data-menu-layer],[aria-modal="true"]';
export const inMenuLayer = (target: EventTarget | null): boolean => target instanceof Element && target.closest(OPENED_BY_MENU) !== null;

/** The keyboard went from a menu to something that is neither in it nor opened by it. */
export const focusLeft = ({ currentTarget, relatedTarget }: FocusEvent<HTMLElement>): boolean =>
  relatedTarget !== null && !currentTarget.contains(relatedTarget) && !inMenuLayer(relatedTarget);

/** The open menu lies over the work, so a press on the work puts it away, and so does Escape. */
export function useOpenMenu(menu: RefObject<HTMLElement | null>, open: boolean, collapse: () => void): void {
  useEscapeLayer(open, () => {
    // The row the keyboard is on may go with the menu; the toggle stands in both widths.
    if (menu.current?.contains(document.activeElement)) menu.current.querySelector<HTMLElement>('.nav-collapse-toggle')?.focus();
    collapse();
  });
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
