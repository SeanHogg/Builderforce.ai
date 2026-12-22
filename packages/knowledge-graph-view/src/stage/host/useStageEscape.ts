import { useEffect, type RefObject } from 'react';

/**
 * Esc from anywhere over a shown stage box: not while typing, in a dialog, when the box is hidden, or when a pane already
 * took the key (`defaultPrevented`). `onEscape` returning `false` means the stage had nothing to undo: the key is left
 * unclaimed so the world shell's later steps (focus chat, the blueprint, the view) take it.
 */
export function useStageEscape(box: RefObject<HTMLElement | null>, onEscape: () => boolean | void): void {
    useEffect(() => {
        const el = box.current;
        if (!el) return undefined;
        const key = (e: KeyboardEvent) => {
            if (e.key !== 'Escape' || e.defaultPrevented) return;
            // A key dispatched on the document / window itself has no `closest` (the target is not an Element).
            if (e.target instanceof Element && e.target.closest('input, textarea, [contenteditable="true"], [role="dialog"]')) return;
            if (!el.isConnected || el.closest('[hidden], [aria-hidden="true"]')) return;
            if (onEscape() !== false) e.preventDefault();
        };
        window.addEventListener('keydown', key);
        return () => window.removeEventListener('keydown', key);
    }, [box, onEscape]);
}
