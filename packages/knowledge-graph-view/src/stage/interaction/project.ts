/**
 * The DOM parts' ONE per-frame hook: each rendered frame the stage hands the bus its projector, and the badges, the action
 * bar, the tooltip and the grips write their positions straight to the DOM from it (no React commit per frame), the way
 * the agent plates do.
 */

import { useLayoutEffect, useRef } from 'react';
import type { Projector } from '@builderforce/stage3d/kit';
import type { StageBus } from '../anchor/stageBus';

const xy = new Float64Array(2);

/** The screen point of a world point, or null when it is behind the camera or off the stage. */
export function screenOf(projector: Projector, p: readonly [number, number, number]): { x: number; y: number } | null {
    if (!projector.project(p[0], p[1], p[2], xy)) return null;
    const x = xy[0]!, y = xy[1]!;
    return x >= 0 && y >= 0 && x <= projector.width && y <= projector.height ? { x, y } : null;
}

/** Runs `fn` on every frame and once now (the latest `fn` each time; the subscription stays). */
export function useStageFrame(bus: StageBus, fn: (projector: Projector) => void): void {
    const latest = useRef(fn);
    latest.current = fn;
    useLayoutEffect(() => {
        const run = (projector: Projector) => latest.current(projector);
        if (bus.projector) run(bus.projector);
        return bus.onFrame(run);
    }, [bus]);
    // A re-render (a new roster, a new pick) places at once, not on the next frame.
    useLayoutEffect(() => { if (bus.projector) latest.current(bus.projector); });
}
