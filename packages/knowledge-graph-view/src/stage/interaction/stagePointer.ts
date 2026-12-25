/**
 * The pointer over the stage's box, for the interaction layer: where it is (the tooltip follows it), the place object or agent
 * it is on (hovered, with the pointer cursor, M:4553), a click (it picks that object, as its badge does; on empty ground it lets
 * the pick go, M:4556), and the touch long press. A drag (an orbit or a pan) is never a click, even one that ends where it began.
 *
 * The cursor is set on the canvas, not on the box: the stage's own picker owns the box's (`StageInteraction`, its marks), and an
 * empty canvas cursor falls back to it.
 */

import { STAGE_LONG_PRESS, type StageLongPressDetail } from '@builderforce/stage3d/kit';
import type { Target } from './affordances';

/** A press that moves further than this (px) before it lifts was a drag, not a click. */
const CLICK_SLOP_PX = 5;

export interface StagePointerPorts {
    /** The place object or agent under a client point on the canvas. */
    objectAt(clientX: number, clientY: number): Target | null;
    /** What the stage's own picker has at a point of the box: a click on a mark is the stage's, and a link is not empty ground. */
    stageHit(x: number, y: number): 'mark' | 'link' | null;
    /** The target a long press at a point of the box picks. */
    pressAt(x: number, y: number): Target | null;
    /** Walking: nothing is picked or let go by a click. */
    walking(): boolean;
    onPoint(at: { x: number; y: number } | null): void;
    onHover(key: string | null): void;
    onPick(t: Target): void;
    onLetGo(): void;
}

/** Binds the pointer to the stage's `box`; returns the unbind. `ports` is read at each event, so it always sees the latest. */
export function bindStagePointer(box: HTMLElement, canvas: HTMLElement, ports: () => StagePointerPorts): () => void {
    let press: { x: number; y: number; dragged: boolean } | null = null;
    const hover = (t: Target | null) => {
        canvas.style.cursor = t && !ports().walking() ? 'pointer' : '';
        ports().onHover(t?.key ?? null);
    };
    const boxPoint = (e: MouseEvent) => { const r = box.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const track = (e: MouseEvent) => { if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > CLICK_SLOP_PX) press.dragged = true; };
    const move = (e: PointerEvent) => {
        track(e);
        ports().onPoint(boxPoint(e));
        // A badge or plate over the canvas hovers through its own handlers.
        hover(e.target === canvas ? ports().objectAt(e.clientX, e.clientY) : null);
    };
    const leave = () => { ports().onPoint(null); hover(null); };
    const down = (e: PointerEvent) => { press = { x: e.clientX, y: e.clientY, dragged: false }; };
    const click = (e: MouseEvent) => {
        track(e);
        const from = press;
        press = null;
        if (!from || from.dragged || e.target !== canvas || ports().walking()) return;
        const at = boxPoint(e), stage = ports().stageHit(at.x, at.y);
        if (stage === 'mark') return;
        const t = ports().objectAt(e.clientX, e.clientY);
        if (t) ports().onPick(t); else if (!stage) ports().onLetGo();
    };
    const longPress = (e: Event) => {
        // The finger lifting after a long press is not a click too: it would let go of what the press just picked.
        press = null;
        const { x, y } = (e as CustomEvent<StageLongPressDetail>).detail;
        const t = ports().pressAt(x, y);
        if (t) ports().onPick(t);
    };
    box.addEventListener('pointermove', move);
    box.addEventListener('pointerleave', leave);
    box.addEventListener('pointerdown', down);
    box.addEventListener('click', click);
    box.addEventListener(STAGE_LONG_PRESS, longPress);
    return () => {
        canvas.style.cursor = '';
        box.removeEventListener('pointermove', move);
        box.removeEventListener('pointerleave', leave);
        box.removeEventListener('pointerdown', down);
        box.removeEventListener('click', click);
        box.removeEventListener(STAGE_LONG_PRESS, longPress);
    };
}
