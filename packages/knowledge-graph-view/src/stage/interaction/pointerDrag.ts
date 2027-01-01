/**
 * The ONE drag of a grip, handle or overlay: the element holds the pointer, every move is reported, and the drag ends either put
 * down (`up`) or called off (`cancel`: the browser took the pointer, or Escape), in which case nothing may be written.
 */

export interface PointerDrag {
    move(e: PointerEvent): void;
    up(e: PointerEvent): void;
    cancel(): void;
}

export function dragPointer(el: HTMLElement, pointerId: number, drag: PointerDrag): void {
    el.setPointerCapture?.(pointerId);
    const mine = (run: (e: PointerEvent) => void) => (e: PointerEvent) => { if (e.pointerId === undefined || e.pointerId === pointerId) run(e); };
    const move = mine((e) => drag.move(e));
    const off = () => {
        el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', cancel);
        window.removeEventListener('keydown', key, true);
        if (el.hasPointerCapture?.(pointerId)) el.releasePointerCapture(pointerId);
    };
    const up = mine((e) => { off(); drag.up(e); });
    const cancel = mine(() => { off(); drag.cancel(); });
    const key = (e: KeyboardEvent) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        off();
        drag.cancel();
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key, true);
}
