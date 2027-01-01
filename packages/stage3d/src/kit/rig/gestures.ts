/**
 * The stage's gestures (PRD 43 B2), bound to the stage's box:
 *
 * - `fill` frames: the wheel zooms about the pointer; one finger or a mouse drag pans; a pinch zooms.
 * - `document` frames (sized to content, the page scrolls): the plain wheel is NOT captured — the page scrolls as
 *   before — and zoom comes from +/−/Fit or Ctrl/⌘ + wheel (a trackpad pinch); a mouse drag pans, one finger scrolls
 *   the page (`touch-action: pan-x pan-y`), a pinch zooms.
 * - On a `fill` frame Shift + wheel or a trackpad scroll pans instead ({@link wheelIntent}); in 3D it moves through the stack.
 * - Tilt is never a gesture: the depth control owns it, so it never collides with pinch or page scroll.
 *
 * A drag starts only past a few px (`pressSlop`: more for a finger than for a mouse), so a click still reaches the mark (proxy)
 * under it, and the click that ends a drag is swallowed. `onSettle` fires once the view stops moving (pointer up, or wheel
 * quiet), when screen labels re-place.
 * The wheel zooms at the rig's rate (a camera model's, the mockup's 0.0012 in the world).
 *
 * A touch held still for {@link LONG_PRESS_MS} dispatches {@link STAGE_LONG_PRESS} on the stage's box (the mockup's
 * "a long press selects what is under the finger and opens its action bar"); the touch's lift is then not a click.
 */

import type { CameraRig } from '../types';
import { movedPastSlop, pressOf, pressSlop, type PressPoint } from './pressSlop';
import { ORBIT_DEG_PER_PX, ORBIT_KEY_DEG, type RigController, type RigPointers } from './rig';

const WHEEL_SETTLE_MS = 150;
/** The touch long press: how long the finger rests, and how far (CSS px from where it went down) it may wander. */
export const LONG_PRESS_MS = 500;
export const LONG_PRESS_SLOP = pressSlop('touch');
/** The DOM event a long press dispatches on the stage's box; `detail` is the point in the box's CSS px. */
export const STAGE_LONG_PRESS = 'stage-longpress';
export interface StageLongPressDetail { x: number; y: number }
/** A stepped wheel (the Map's one-level-at-a-time zoom): the travel that makes one step, and the pause after it. */
export const WHEEL_STEP_PX = 80;
export const WHEEL_LOCK_MS = 550;

/**
 * Arrow keys orbit an orbit view — only while the CANVAS itself has focus (`e.target === canvas`), so they never
 * collide with the a11y proxies' roving arrows. Returns the unbind.
 */
export function bindOrbitKeys(canvas: HTMLElement, rig: RigController, onSettle: () => void): () => void {
    const STEP = ORBIT_KEY_DEG / ORBIT_DEG_PER_PX;
    const keydown = (e: KeyboardEvent) => {
        if (e.target !== canvas || !rig.orbiting || e.defaultPrevented) return;
        const d = ({ ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, -STEP], ArrowDown: [0, STEP] } as Record<string, [number, number]>)[e.key];
        if (!d) return;
        e.preventDefault();
        rig.orbitBy(d[0], d[1]);
        onSettle();
    };
    canvas.addEventListener('keydown', keydown);
    return () => canvas.removeEventListener('keydown', keydown);
}

/** What a wheel event does: the page scrolls, the view zooms (dollies in orbit), or the view slides (pans). */
export type WheelIntent = 'page' | 'zoom' | 'pan';

/**
 * A `document` frame leaves the plain wheel to the page (only Ctrl/⌘ + wheel — a trackpad pinch — zooms). A `fill`
 * frame: Ctrl/⌘ zooms; Shift + wheel, or a trackpad's two-finger scroll (pixel deltas with a sideways part or a
 * fractional step), pans — through a 3D stack, up and down; a plain mouse wheel zooms. Pure.
 */
export function wheelIntent(e: Pick<WheelEvent, 'ctrlKey' | 'metaKey' | 'shiftKey' | 'deltaMode' | 'deltaX' | 'deltaY'>, frame: CameraRig['frame']): WheelIntent {
    if (e.ctrlKey || e.metaKey) return 'zoom';
    if (frame !== 'fill') return 'page';
    if (e.shiftKey) return 'pan';
    const trackpad = e.deltaMode === 0 && (e.deltaX !== 0 || !Number.isInteger(e.deltaY));
    return trackpad ? 'pan' : 'zoom';
}

export const touchActionFor =(frame: CameraRig['frame']): string => (frame === 'fill' ? 'none' : 'pan-x pan-y');

/** The stepped wheel's handler, read at each event (null: the wheel zooms continuously); `dir` 1 goes a level in, -1 a level out. */
export type WheelStep = () => ((dir: 1 | -1) => void) | undefined;

export function bindGestures(el: HTMLElement, rig: RigController, frame: () => CameraRig['frame'], onSettle: () => void, step?: WheelStep): () => void {
    const pointers = new Map<number, PressPoint & { pan: boolean }>();
    /** Where the two fingers' midpoint was: two fingers also CARRY the view (pan) while they pinch. */
    let lastMid: [number, number] | null = null;
    let dragging = false, swallowClick = false, pinchDist = 0, wheelTimer: ReturnType<typeof setTimeout> | null = null;
    let travel = 0, lockUntil = 0;
    /** A touch that may become a long press: its timer and where it went down. */
    let press: { timer: ReturnType<typeof setTimeout>; from: PressPoint } | null = null;
    const local = (e: { clientX: number; clientY: number }): [number, number] => {
        const r = el.getBoundingClientRect();
        return [e.clientX - r.left, e.clientY - r.top];
    };
    const cancelPress = (): void => { if (press) { clearTimeout(press.timer); press = null; } };
    const startPress = (e: PointerEvent): void => {
        cancelPress();
        const [x, y] = local(e);
        press = {
            from: pressOf(e),
            timer: setTimeout(() => {
                press = null;
                swallowClick = true;
                el.dispatchEvent(new CustomEvent<StageLongPressDetail>(STAGE_LONG_PRESS, { detail: { x, y }, bubbles: true }));
            }, LONG_PRESS_MS),
        };
    };
    const spread = (): number => {
        const [a, b] = [...pointers.values()];
        return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    };

    const hold = (e: Parameters<RigPointers['adopt']>[0], pan: boolean): void => {
        pointers.set(e.pointerId, { ...pressOf(e), pan });
        if (pointers.size === 2) { pinchDist = spread(); lastMid = null; }
        dragging = false;
    };
    const held: RigPointers = {
        get size() { return pointers.size; },
        holdsOther: (id) => pointers.size > (pointers.has(id) ? 1 : 0),
        adopt: (e) => { cancelPress(); hold(e, false); },
    };
    rig.pointers = held;

    const down = (e: PointerEvent) => {
        // A finger's drag or pinch sends no click of its own: what it left to swallow is not this press's click.
        swallowClick = false;
        // A right or middle drag, or Shift + drag, PANS the ground; a plain drag pans a ground view and ORBITS an orbit one.
        hold(e, e.button === 2 || e.button === 1 || e.shiftKey);
        if (pointers.size === 1 && e.pointerType === 'touch') startPress(e); else cancelPress();
    };
    const move = (e: PointerEvent) => {
        const p = pointers.get(e.pointerId);
        if (!p) return;
        const dx = e.clientX - p.x, dy = e.clientY - p.y;
        if (press && movedPastSlop(press.from, e)) cancelPress();
        if (pointers.size >= 2) {
            p.x = e.clientX; p.y = e.clientY;
            const d = spread();
            if (pinchDist > 0 && d > 0) {
                let mx = 0, my = 0;
                for (const q of pointers.values()) { mx += q.x / pointers.size; my += q.y / pointers.size; }
                const [sx, sy] = local({ clientX: mx, clientY: my });
                rig.zoomBy(d / pinchDist, sx, sy);
                if (lastMid) rig.groundPanBy(mx - lastMid[0], my - lastMid[1]);
                lastMid = [mx, my];
            }
            pinchDist = d;
            dragging = true;
            return;
        }
        // One finger on a document frame scrolls the page; the browser owns it.
        if (p.type === 'touch' && frame() === 'document') return;
        if (!dragging && !movedPastSlop(p, e)) return;
        if (!dragging) { dragging = true; el.setPointerCapture?.(e.pointerId); }
        p.x = e.clientX; p.y = e.clientY;
        if (p.pan) rig.groundPanBy(dx, dy); else rig.panBy(dx, dy);
    };
    const up = (e: PointerEvent) => {
        pointers.delete(e.pointerId);
        cancelPress();
        if (pointers.size < 2) { pinchDist = 0; lastMid = null; }
        if (dragging && pointers.size === 0) { swallowClick = true; dragging = false; onSettle(); }
    };
    const click = (e: MouseEvent) => {
        if (!swallowClick) return;
        swallowClick = false;
        e.stopPropagation();
        e.preventDefault();
    };
    const wheel = (e: WheelEvent) => {
        // A document frame leaves the plain wheel to the page; Ctrl/⌘ + wheel (and a trackpad pinch, which the browser
        // sends as one) zooms it like a map, so the semantic zoom (B1a rule 9) reaches every band there too.
        const intent = wheelIntent(e, frame());
        if (intent === 'page') return;
        e.preventDefault();
        if (intent === 'pan') {
            // Shift + wheel: some systems turn the vertical wheel into deltaX; either way it is the slide's y.
            const dy = e.shiftKey && e.deltaY === 0 ? e.deltaX : e.deltaY, dx = e.shiftKey ? 0 : e.deltaX;
            rig.slideBy(-dx, -dy);
        } else if (step?.()) {
            // One level per gesture: the travel adds up to a step, then the wheel rests while the camera flies.
            const go = step();
            if (e.timeStamp >= lockUntil) {
                travel += e.deltaY;
                if (go && Math.abs(travel) > WHEEL_STEP_PX) { go(travel < 0 ? 1 : -1); travel = 0; lockUntil = e.timeStamp + WHEEL_LOCK_MS; }
            }
            return;
        } else {
            const [sx, sy] = local(e);
            rig.zoomBy(Math.exp(-e.deltaY * rig.wheelRate), sx, sy);
        }
        if (wheelTimer) clearTimeout(wheelTimer);
        wheelTimer = setTimeout(() => { wheelTimer = null; onSettle(); }, WHEEL_SETTLE_MS);
    };

    // The right button pans; the browser's menu would swallow it.
    const menu = (e: Event) => e.preventDefault();
    el.addEventListener('contextmenu', menu);
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('click', click, true);
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
        if (wheelTimer) clearTimeout(wheelTimer);
        cancelPress();
        if (rig.pointers === held) rig.pointers = null;
        el.removeEventListener('contextmenu', menu);
        el.removeEventListener('pointerdown', down);
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
        el.removeEventListener('click', click, true);
        el.removeEventListener('wheel', wheel);
    };
}
