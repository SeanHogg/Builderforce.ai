/**
 * A click on a session's ground enters it. What stands on the ground is asked first (an object, a mark, a link of the stage keep
 * their own click), and a drag is never a click.
 */

import { movedPastSlop, pressOf, type PressPoint } from '@builderforce/stage3d/kit';

export interface SessionClickPorts {
    /** Something else takes a click here, or the ground does now (walking, a tool in hand). */
    taken(clientX: number, clientY: number): boolean;
    /** The session whose ground is under a client point; null on open ground and in the one the person is in. */
    sessionAt(clientX: number, clientY: number): string | null;
    enter(id: string): void;
}

/** Binds to the stage's `box`; returns the unbind. `ports` is read at each click. */
export function bindSessionClicks(box: HTMLElement, canvas: HTMLElement, ports: () => SessionClickPorts): () => void {
    let press: (PressPoint & { dragged: boolean }) | null = null;
    const down = (e: PointerEvent) => { press = { ...pressOf(e), dragged: false }; };
    const move = (e: PointerEvent) => { if (press && movedPastSlop(press, e)) press.dragged = true; };
    const click = (e: MouseEvent) => {
        const from = press;
        press = null;
        if (!from || from.dragged || movedPastSlop(from, e) || e.target !== canvas || ports().taken(e.clientX, e.clientY)) return;
        const id = ports().sessionAt(e.clientX, e.clientY);
        if (id) ports().enter(id);
    };
    box.addEventListener('pointerdown', down);
    box.addEventListener('pointermove', move);
    box.addEventListener('click', click);
    return () => {
        box.removeEventListener('pointerdown', down);
        box.removeEventListener('pointermove', move);
        box.removeEventListener('click', click);
    };
}
