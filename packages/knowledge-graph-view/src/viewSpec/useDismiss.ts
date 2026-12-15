import { useEffect, type RefObject } from 'react';

/** Closes a pop-up on a pointer down outside `ref` or on Esc, while it is open. One rule for every shell menu. */
export function useDismiss(ref: RefObject<HTMLElement | null>, open: boolean, close: () => void): void {
    useEffect(() => {
        if (!open) return undefined;
        const outside = (event: PointerEvent) => { if (!ref.current?.contains(event.target as Node)) close(); };
        const escape = (event: KeyboardEvent) => {
            if (event.key !== 'Escape' || event.defaultPrevented) return;
            // Esc closes the menu only: the shell and the stage must not also act on it.
            event.preventDefault();
            event.stopPropagation();
            close();
        };
        document.addEventListener('pointerdown', outside);
        window.addEventListener('keydown', escape, true);
        return () => { document.removeEventListener('pointerdown', outside); window.removeEventListener('keydown', escape, true); };
    }, [ref, open, close]);
}
