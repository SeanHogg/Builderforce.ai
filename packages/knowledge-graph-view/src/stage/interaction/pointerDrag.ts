/**
 * The ONE drag of a grip, handle or overlay: the element holds the pointer, every move is reported, and the drag ends either put
 * down (`up`) or called off (`cancel`: the browser took the pointer, or Escape), in which case nothing may be written.
 */

export interface PointerDrag {
    move(e: PointerEvent): void;
    up(e: PointerEvent): void;
    cancel(): void;
}

/** What tells the window that a pointer moved on or ended. */
const POINTER_ENDS = ['pointermove', 'pointerup', 'pointercancel'] as const;

export function dragPointer(el: HTMLElement, pointerId: number, drag: PointerDrag): void {
    el.setPointerCapture?.(pointerId);
    const mine = (run: (e: PointerEvent) => void) => (e: PointerEvent) => { if (e.pointerId === undefined || e.pointerId === pointerId) run(e); };
    const move = mine((e) => drag.move(e));
    const off = () => {
        el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', cancel);
        window.removeEventListener('keydown', key, true);
        for (const type of POINTER_ENDS) window.removeEventListener(type, orphaned, true);
        if (el.hasPointerCapture?.(pointerId)) el.releasePointerCapture(pointerId);
    };
    const up = mine((e) => { off(); drag.up(e); });
    const cancel = mine(() => { off(); drag.cancel(); });
    // A grip taken off the page mid-drag hears nothing more itself: the next pointer event anywhere calls the drag off.
    const orphaned = mine(() => { if (!el.isConnected) { off(); drag.cancel(); } });
    const key = (e: KeyboardEvent) => {
        if (e.key !== 'Escape') return;
        // Without its grip there is no drag to call off: the key belongs to whoever is next.
        if (el.isConnected) { e.preventDefault(); e.stopPropagation(); }
        off();
        drag.cancel();
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key, true);
    for (const type of POINTER_ENDS) window.addEventListener(type, orphaned, true);
}
