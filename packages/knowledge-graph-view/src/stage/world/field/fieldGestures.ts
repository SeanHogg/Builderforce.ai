/**
 * The pointer gestures over the field's ground: the pen draws, a drag with Shift (or while several are being selected) pulls the
 * selecting box, and an object waiting for its spot is put down by a click. Bound in the capture phase on the stage's box, so a
 * gesture that is the field's never also turns the camera or picks; every other press goes on to the stage untouched. While an
 * object waits for its spot a drag still turns the camera: only the click is taken. A second finger makes any of them a pinch, which
 * is the camera's: it is given the finger it never saw.
 */

import { movedPastSlop, pressOf, type PressPoint, type RigPointers } from '@builderforce/stage3d/kit';
import type { GroundPoint } from './ribbons';

export interface ClientBox { left: number; top: number; right: number; bottom: number }

export interface FieldGesturePorts {
    /**
     * What a press on the canvas does now, `e` while there is one; null ⇒ it is the stage's. `area`: a place for something a person
     * may also draw: the pointer shows it as `place` does, and a press is a mark of its own as `draw` is.
     */
    gesture(shift: boolean, e?: PointerEvent): 'draw' | 'box' | 'place' | 'area' | null;
    /** The pointers the stage's camera follows; null without a camera. */
    cameraPointers(): RigPointers | null;
    groundAt(clientX: number, clientY: number): GroundPoint | null;
    /** The pen was put down: the mark is drawn with what is in hand now. */
    onMarkStart(): void;
    onMark(points: readonly GroundPoint[]): void;
    onMarkEnd(points: readonly GroundPoint[]): void;
    onBox(box: ClientBox): void;
    /** `add`: Shift was held, so the box adds to the selection. */
    onBoxEnd(box: ClientBox, add: boolean): void;
    /** A press of the box gesture that did not move. */
    onTap(clientX: number, clientY: number, add: boolean): void;
    onPlaceMove(at: GroundPoint | null): void;
    onPlace(at: GroundPoint): void;
    onCancel(): void;
}

/** A gesture under way: where it was pressed, and the pointer's last event (where it is now). */
interface Live extends PressPoint { kind: 'draw' | 'box'; last: PointerEvent; dragged: boolean; add: boolean; points: GroundPoint[] }

const boxOf = (live: Live, e: MouseEvent): ClientBox => ({
    left: Math.min(live.x, e.clientX), right: Math.max(live.x, e.clientX), top: Math.min(live.y, e.clientY), bottom: Math.max(live.y, e.clientY),
});

/** Binds to the stage's `box`; returns the unbind. `ports` is read at each event. */
export function bindFieldGestures(box: HTMLElement, canvas: HTMLElement, ports: () => FieldGesturePorts): () => void {
    let live: Live | null = null;
    let press: PressPoint | null = null;
    /** The click that ends a gesture of the field's own is not a click on the stage. */
    let swallow = false;

    const end = () => {
        live = null;
        window.removeEventListener('pointermove', move, true); window.removeEventListener('pointerup', up, true);
        window.removeEventListener('pointercancel', cancel, true); window.removeEventListener('keydown', key, true);
    };
    const cancel = () => { end(); ports().onCancel(); };
    const key = (e: KeyboardEvent) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        cancel();
    };
    const move = (e: PointerEvent) => {
        if (!live || e.pointerId !== live.last.pointerId) return;
        e.stopPropagation();
        live.last = e;
        live.dragged ||= movedPastSlop(live, e);
        if (live.kind === 'box') { if (live.dragged) ports().onBox(boxOf(live, e)); return; }
        const at = ports().groundAt(e.clientX, e.clientY);
        if (at) { live.points.push(at); ports().onMark(live.points); }
    };
    const up = (e: PointerEvent) => {
        if (!live || e.pointerId !== live.last.pointerId) return;
        e.stopPropagation();
        const done = live;
        end();
        if (done.kind === 'draw') ports().onMarkEnd(done.points);
        else if (done.dragged || movedPastSlop(done, e)) ports().onBoxEnd(boxOf(done, e), done.add);
        else ports().onTap(e.clientX, e.clientY, done.add);
    };
    const down = (e: PointerEvent) => {
        const camera = ports().cameraPointers();
        // A second finger is a pinch: what the first one was doing is called off, and the camera takes that finger too.
        if (live) { const first = live.last; cancel(); camera?.adopt(first); return; }
        swallow = false;
        press = null;
        // A finger put down beside one the camera has joins its pinch.
        if (e.pointerType === 'touch' && camera?.size) return;
        press = e.target === canvas && e.button === 0 ? pressOf(e) : null;
        const use = press ? ports().gesture(e.shiftKey, e) : null, kind = use === 'area' ? 'draw' : use;
        if (!kind || kind === 'place') return;
        e.stopPropagation();
        swallow = true;
        if (kind === 'draw') ports().onMarkStart();
        const at = kind === 'draw' ? ports().groundAt(e.clientX, e.clientY) : null;
        live = { ...pressOf(e), kind, last: e, dragged: false, add: e.shiftKey, points: at ? [at] : [] };
        window.addEventListener('pointermove', move, true); window.addEventListener('pointerup', up, true);
        window.addEventListener('pointercancel', cancel, true); window.addEventListener('keydown', key, true);
    };
    const hover = (e: PointerEvent) => {
        const use = live ? null : ports().gesture(false);
        if (use === 'place' || use === 'area') ports().onPlaceMove(e.target === canvas ? ports().groundAt(e.clientX, e.clientY) : null);
    };
    const click = (e: MouseEvent) => {
        if (swallow) { swallow = false; e.stopPropagation(); return; }
        const from = press;
        press = null;
        if (!from || e.target !== canvas || movedPastSlop(from, e) || ports().gesture(false) !== 'place') return;
        const at = ports().groundAt(e.clientX, e.clientY);
        if (!at) return;
        e.stopPropagation();
        ports().onPlace(at);
    };
    box.addEventListener('pointerdown', down, true);
    box.addEventListener('pointermove', hover);
    box.addEventListener('click', click, true);
    return () => {
        end();
        box.removeEventListener('pointerdown', down, true);
        box.removeEventListener('pointermove', hover);
        box.removeEventListener('click', click, true);
    };
}
