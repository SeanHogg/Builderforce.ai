/**
 * The pointer gestures over the field's ground: the pen draws, a drag with Shift (or while several are being selected) pulls the
 * selecting box, and an object waiting for its spot is put down by a click. Bound in the capture phase on the stage's box, so a
 * gesture that is the field's never also turns the camera or picks; every other press goes on to the stage untouched. While an
 * object waits for its spot a drag still turns the camera: only the click is taken.
 */

import type { GroundPoint } from './ribbons';

/** A press that moves further than this (px) is a drag, not a click. */
const CLICK_SLOP_PX = 5;

export interface ClientBox { left: number; top: number; right: number; bottom: number }

export interface FieldGesturePorts {
    /** What a press on the canvas does now; null ⇒ it is the stage's. */
    gesture(shift: boolean): 'draw' | 'box' | 'place' | null;
    groundAt(clientX: number, clientY: number): GroundPoint | null;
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

interface Live { kind: 'draw' | 'box'; id: number; x: number; y: number; dragged: boolean; add: boolean; points: GroundPoint[] }

const boxOf = (live: Live, e: MouseEvent): ClientBox => ({
    left: Math.min(live.x, e.clientX), right: Math.max(live.x, e.clientX), top: Math.min(live.y, e.clientY), bottom: Math.max(live.y, e.clientY),
});

/** Binds to the stage's `box`; returns the unbind. `ports` is read at each event. */
export function bindFieldGestures(box: HTMLElement, canvas: HTMLElement, ports: () => FieldGesturePorts): () => void {
    let live: Live | null = null;
    let press: { x: number; y: number } | null = null;
    /** The click that ends a gesture of the field's own is not a click on the stage. */
    let swallow = false;

    const moved = (from: { x: number; y: number }, e: MouseEvent) => Math.hypot(e.clientX - from.x, e.clientY - from.y) > CLICK_SLOP_PX;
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
        if (!live || e.pointerId !== live.id) return;
        e.stopPropagation();
        live.dragged ||= moved(live, e);
        if (live.kind === 'box') { if (live.dragged) ports().onBox(boxOf(live, e)); return; }
        const at = ports().groundAt(e.clientX, e.clientY);
        if (at) { live.points.push(at); ports().onMark(live.points); }
    };
    const up = (e: PointerEvent) => {
        if (!live || e.pointerId !== live.id) return;
        e.stopPropagation();
        const done = live;
        end();
        if (done.kind === 'draw') ports().onMarkEnd(done.points);
        else if (done.dragged || moved(done, e)) ports().onBoxEnd(boxOf(done, e), done.add);
        else ports().onTap(e.clientX, e.clientY, done.add);
    };
    const down = (e: PointerEvent) => {
        // A second finger is a pinch: what the first one was doing is called off.
        if (live) { cancel(); return; }
        swallow = false;
        press = e.target === canvas && e.button === 0 ? { x: e.clientX, y: e.clientY } : null;
        const kind = press ? ports().gesture(e.shiftKey) : null;
        if (!kind || kind === 'place') return;
        e.stopPropagation();
        swallow = true;
        const at = kind === 'draw' ? ports().groundAt(e.clientX, e.clientY) : null;
        live = { kind, id: e.pointerId, x: e.clientX, y: e.clientY, dragged: false, add: e.shiftKey, points: at ? [at] : [] };
        window.addEventListener('pointermove', move, true); window.addEventListener('pointerup', up, true);
        window.addEventListener('pointercancel', cancel, true); window.addEventListener('keydown', key, true);
    };
    const hover = (e: PointerEvent) => {
        if (!live && ports().gesture(false) === 'place') ports().onPlaceMove(e.target === canvas ? ports().groundAt(e.clientX, e.clientY) : null);
    };
    const click = (e: MouseEvent) => {
        if (swallow) { swallow = false; e.stopPropagation(); return; }
        const from = press;
        press = null;
        if (!from || e.target !== canvas || moved(from, e) || ports().gesture(false) !== 'place') return;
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
