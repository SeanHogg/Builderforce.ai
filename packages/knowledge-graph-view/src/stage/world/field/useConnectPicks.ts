/**
 * A connection looking for its ends, wherever it was started (an object's connect handle, or the host's Connect tool): the next pick
 * is its, by badge, key or click, and from its first end a line follows the pointer until the other is picked.
 */

import { useEffect, type RefObject } from 'react';
import type { WorldEditing } from '../../../viewSpec/worldEditing';
import type { StageBus } from '../../anchor/stageBus';
import { holdGround } from '../../interaction/groundHold';
import { claimPicks, stagePickOf } from '../../interaction/stagePick';
import { stageBoxOf } from '../../interaction/stageBox';
import type { FieldObjects } from './fieldObjects';
import type { FieldPreview } from './fieldPreview';
import { worldCameraOf } from './worldCamera';

export interface ConnectWait {
    /** Null ⇒ the first object is still to be chosen. */
    from: string | null;
    /** Something was picked: an object, or anything else that stands on the stage. */
    pick(id: string): void;
}

/** What is waited for now; null ⇒ nothing, so picks select and open as ever. Keep `wait` between renders. */
export function useConnectPicks(bus: StageBus, canvas: HTMLElement, wait: ConnectWait | null, live: RefObject<{ editing: WorldEditing; objects: FieldObjects }>, preview: FieldPreview): void {
    useEffect(() => (wait ? claimPicks(bus, (t) => { wait.pick(t.key); return true; }) : undefined), [bus, wait]);
    // The ground between two objects is nobody's: a press that misses neither enters a session nor draws a box.
    const waiting = wait !== null;
    useEffect(() => (waiting ? holdGround(bus) : undefined), [bus, waiting]);

    const from = wait?.from ?? null;
    useEffect(() => {
        const box = stageBoxOf(canvas);
        if (!box || from === null) return undefined;
        const { groundAt } = worldCameraOf(bus);
        const follow = (e: MouseEvent) => {
            // A button held down turns the camera or drags a handle; the line waits for the pointer to be free.
            if (e.buttons) return;
            const { editing, objects } = live.current;
            const start = objects.get(from)?.at, to = start && groundAt(e.clientX, e.clientY);
            if (!start || !to) return;
            const over = stagePickOf(bus)?.objectAt(e.clientX, e.clientY);
            preview.set({ line: { from: start, to, allowed: !!over && objects.has(over.key) && editing.canConnect(from, over.key) } });
        };
        const rest = () => preview.set({ line: null });
        box.addEventListener('pointermove', follow);
        box.addEventListener('pointerleave', rest);
        return () => { box.removeEventListener('pointermove', follow); box.removeEventListener('pointerleave', rest); rest(); };
    }, [bus, canvas, from, live, preview]);
}
