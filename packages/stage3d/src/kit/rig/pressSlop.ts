/**
 * How far a press may wander before it is a drag: the ONE rule of the camera, the stage's pick, the field's gestures and its grips,
 * so a press the camera leaves alone is always a tap to the others. A finger is never as still as a mouse or a pen.
 */

const TOUCH_SLOP_PX = 8;
const FINE_SLOP_PX = 4;

/** Where a press went down (client px), and with what. */
export interface PressPoint { x: number; y: number; type: string }

/** The travel (CSS px) at which a press with this pointer becomes a drag. */
export const pressSlop = (pointerType: string): number => (pointerType === 'touch' ? TOUCH_SLOP_PX : FINE_SLOP_PX);

export const pressOf = (e: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>): PressPoint => ({ x: e.clientX, y: e.clientY, type: e.pointerType });

/** Whether the pointer is now far enough from where it was pressed to be dragging. The press names the pointer: a `click` may not. */
export const movedPastSlop = (from: PressPoint, e: Pick<MouseEvent, 'clientX' | 'clientY'>): boolean =>
    Math.hypot(e.clientX - from.x, e.clientY - from.y) >= pressSlop(from.type);
