import { useEffect, type RefObject } from 'react';

/**
 * Closes a pop-up on a pointer down outside `ref` or on Esc, while it is open. One rule for every shell menu. `layers`: what opens
 * from inside it and stands elsewhere on the page (a selector); a press there is not outside, and Esc is that layer's first.
 */
export function useDismiss(ref: RefObject<HTMLElement | null>, open: boolean, close: () => void, layers?: string): void {
    useEffect(() => {
        if (!open) return undefined;
        const outside = (event: PointerEvent) => {
            if (ref.current?.contains(event.target as Node)) return;
            if (layers && event.target instanceof Element && event.target.closest(layers)) return;
            close();
        };
        const escape = (event: KeyboardEvent) => {
            if (event.key !== 'Escape' || event.defaultPrevented) return;
            if (layers && document.querySelector(layers)) return;
            // Esc closes the menu only: the shell and the stage must not also act on it.
            event.preventDefault();
            event.stopPropagation();
            close();
        };
        document.addEventListener('pointerdown', outside);
        window.addEventListener('keydown', escape, true);
        return () => { document.removeEventListener('pointerdown', outside); window.removeEventListener('keydown', escape, true); };
    }, [ref, open, close, layers]);
}
